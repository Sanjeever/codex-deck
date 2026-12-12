package sessions

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"io"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	msg "codex-deck/internal/message"
)

// Protocol checked against openai/codex 9167a0b2d4a74d44a4d388057d304682e47313c6:
// rollout/src/recorder.rs, history/src/rollout_payload.rs, protocol/src/{models,items,protocol}.rs.
// Only plaintext JSONL is supported. References to inherited history are reported,
// never followed: their paths and retention semantics belong to Codex.
const maxLineBytes = 16 << 20
const textChunkRunes = 8192

type record struct {
	Timestamp string          `json:"timestamp"`
	Type      string          `json:"type"`
	Payload   json.RawMessage `json:"payload"`
}

type sourceRef struct {
	offset int64
	size   int
}
type indexedEvent struct {
	Event
	sources []sourceRef
}
type document struct {
	summary Summary
	events  []indexedEvent
	issues  []Issue
	turns   []Turn
	pending bool
	matches []Match
}

func walkRecords(ctx context.Context, f *os.File, decode func([]byte) (record, error), visit func(record, sourceRef, int) error, problem func(int, string)) (bool, error) {
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		return false, err
	}
	reader := bufio.NewReaderSize(f, 64<<10)
	var offset int64
	line := 0
	data := make([]byte, 0, 4096)
	for {
		if err := ctx.Err(); err != nil {
			return false, err
		}
		start := offset
		data = data[:0]
		tooLarge := false
		var err error
		for {
			var part []byte
			part, err = reader.ReadSlice('\n')
			offset += int64(len(part))
			if len(data)+len(part) > maxLineBytes {
				tooLarge = true
			}
			if !tooLarge {
				data = append(data, part...)
			}
			if !errors.Is(err, bufio.ErrBufferFull) {
				break
			}
			if err := ctx.Err(); err != nil {
				return false, err
			}
		}
		if len(data) == 0 && !tooLarge && errors.Is(err, io.EOF) {
			return false, nil
		}
		line++
		if err != nil && !errors.Is(err, io.EOF) {
			return false, err
		}
		if tooLarge {
			problem(line, msg.RecordSize.Text())
		} else if len(bytes.TrimSpace(data)) > 0 {
			var entry record
			var decodeErr error
			if decode != nil {
				entry, decodeErr = decode(data)
			} else {
				decodeErr = json.Unmarshal(data, &entry)
			}
			if decodeErr != nil {
				// An unfinished JSON value at EOF is a live writer's pending record.
				if errors.Is(err, io.EOF) && !bytes.HasSuffix(data, []byte{'\n'}) && strings.Contains(decodeErr.Error(), "unexpected end") {
					return true, nil
				}
				problem(line, msg.BrokenRecord.Text())
			} else if entry.Type == "" || (decode == nil && (len(entry.Payload) == 0 || bytes.Equal(entry.Payload, []byte("null")))) {
				problem(line, msg.MissingFields.Text())
			} else if visitErr := visit(entry, sourceRef{start, len(data)}, line); visitErr != nil {
				return false, visitErr
			}
		}
		if errors.Is(err, io.EOF) {
			return false, nil
		}
	}
}

type readMode int

const (
	indexEvents readMode = iota
	findAllMatches
	findListMatch
)

func readDocument(ctx context.Context, f *os.File, file string) (*document, error) {
	return readRollout(ctx, f, file, indexEvents, "")
}

func readMatches(ctx context.Context, f *os.File, file, search string) (*document, error) {
	return readRollout(ctx, f, file, findAllMatches, strings.TrimSpace(search))
}

type toolCall struct {
	index   int
	name    string
	sources int
	offset  int64
	turn    int
	text    string
}

type indexedMatch struct {
	Match
	offset int64
}

type messageIdentity struct {
	hash   [32]byte
	source string
}

type rolloutBuilder struct {
	issues       map[string]int
	d            *document
	file         string
	index        bool
	userItems    bool
	calls        map[string]toolCall
	turnIDs      map[string]int
	turn         int
	activeTurnID string
	model        string
	lastMessages map[string]messageIdentity
	search       string
	matches      map[int64]Match
}

func newRolloutBuilder(file string, index, userItems bool, search string) *rolloutBuilder {
	return &rolloutBuilder{
		d:    &document{summary: Summary{Models: []string{}}, issues: []Issue{}, events: []indexedEvent{}, turns: []Turn{}},
		file: file, index: index, userItems: userItems,
		calls: map[string]toolCall{}, turnIDs: map[string]int{}, lastMessages: map[string]messageIdentity{},
		search: search, matches: map[int64]Match{},
	}
}

func (b *rolloutBuilder) issue(line int, message string) {
	if b.issues == nil {
		b.issues = make(map[string]int)
	}
	if i, ok := b.issues[message]; ok {
		b.d.issues[i].Count++
		return
	}
	b.issues[message] = len(b.d.issues)
	b.d.issues = append(b.d.issues, Issue{File: b.file, Line: line, Message: message, Count: 1})
}

// Keep both user-message interpretations only until the first canonical user
// event. This avoids a second file scan and keeps instruction items out of chat.
func readRollout(ctx context.Context, f *os.File, file string, mode readMode, search string) (*document, error) {
	index := mode == indexEvents
	matched := errors.New("list match found")
	canonical := newRolloutBuilder(file, index, false, search)
	fallback := newRolloutBuilder(file, index, true, search)
	pending, err := walkRecords(ctx, f, nil, func(r record, ref sourceRef, line int) error {
		p := object(r.Payload)
		if p == nil {
			canonical.issue(line, msg.PayloadObject.Text())
			if fallback != nil {
				fallback.issue(line, msg.PayloadObject.Text())
			}
			return nil
		}
		if r.Type == "event_msg" && (str(p, "type") == "user_message" || (str(p, "type") == "item_completed" && str(object(p["item"]), "type") == "UserMessage")) {
			fallback = nil
		}
		kind, name, text, callID, status, output := normalizePayload(r, p)
		canonical.consume(r, p, ref, line, kind, name, text, callID, status, output)
		if fallback != nil {
			fallback.consume(r, p, ref, line, kind, name, text, callID, status, output)
		}
		// 列表只需一个可定位的命中。等用户消息来源确定后再提前结束，
		// 避免把模型指令当作请求，或让回退记录改变命中位置。
		if mode == findListMatch && fallback == nil && canonical.d.summary.ID != "" && len(canonical.matches) > 0 {
			return matched
		}
		return nil
	}, func(line int, message string) {
		canonical.issue(line, message)
		if fallback != nil {
			fallback.issue(line, message)
		}
	})
	if err != nil && err != matched {
		return nil, err
	}
	b := canonical
	if fallback != nil && !canonical.d.summary.Subagent {
		b = fallback
	}
	b.d.pending = pending
	if pending {
		b.issue(0, msg.PartialRecord.Text())
	}
	if b.d.summary.ID == "" {
		return nil, msg.MissingSessionMeta.Err()
	}
	b.d.summary.TurnCount = len(b.d.turns)
	if index {
		b.d.summarizeActivity()
	}
	if !index {
		b.d.turns = nil
	}
	matches := make([]indexedMatch, 0, len(b.matches))
	for offset, match := range b.matches {
		matches = append(matches, indexedMatch{match, offset})
	}
	sort.Slice(matches, func(i, j int) bool { return matches[i].offset < matches[j].offset })
	b.d.matches = make([]Match, 0, len(matches))
	for _, match := range matches {
		b.d.matches = append(b.d.matches, match.Match)
	}
	return b.d, nil
}

func (b *rolloutBuilder) match(offset int64, turn int, name, text string) {
	if b.search == "" {
		return
	}
	if _, exists := b.matches[offset]; exists {
		return
	}
	index := strings.Index(strings.ToLower(text), strings.ToLower(b.search))
	if index < 0 && !strings.Contains(strings.ToLower(name), strings.ToLower(b.search)) {
		return
	}
	textOffset := 0
	if index >= 0 {
		textOffset = len([]rune(strings.ToLower(text)[:index]))
	}
	b.matches[offset] = Match{EventID: "line-" + strconv.FormatInt(offset, 10), Turn: turn, Snippet: excerpt(text, b.search, 180), TextOffset: textOffset}
}

func (b *rolloutBuilder) consume(r record, p map[string]json.RawMessage, ref sourceRef, line int, kind, name, text, callID, status string, output bool) {
	d := b.d
	timestamp := validTime(r.Timestamp)
	if r.Timestamp != "" && timestamp == "" {
		b.issue(line, msg.RecordTime.Text())
	}
	if newer(timestamp, d.summary.UpdatedAt) {
		d.summary.UpdatedAt = timestamp
	}
	switch r.Type {
	case "token_usage_record":
		var usage struct {
			Total *int64 `json:"total_tokens"`
		}
		var response struct {
			Input *int64 `json:"input_tokens"`
		}
		// 每轮取最后一次响应的输入量，不把线程累计量当作上下文。
		number := b.turn
		if id := str(p, "turn_id"); id != "" {
			number = b.turnIDs[id]
		}
		if b.index && number > 0 && number <= len(d.turns) && json.Unmarshal(p["usage"], &response) == nil && response.Input != nil && *response.Input >= 0 {
			d.turns[number-1].InputTokens = response.Input
		}
		if json.Unmarshal(p["thread_token_usage"], &usage) == nil && usage.Total != nil {
			d.summary.Tokens = usage.Total
		}
		return
	case "session_meta":
		if d.summary.ID == "" {
			d.summary.ID = str(p, "id")
			d.summary.Project = str(p, "cwd")
			d.summary.Subagent = isSubagent(p["source"])
			d.summary.CLI = str(p, "cli_version")
			d.summary.CreatedAt = validTime(str(p, "timestamp"))
			if len(p["history_base"]) > 0 && string(p["history_base"]) != "null" {
				b.issue(line, msg.Inherited.Text())
			}
		}
		return
	case "turn_context":
		b.model = str(p, "model")
		if model := str(p, "model"); model != "" && !contains(d.summary.Models, model) {
			d.summary.Models = append(d.summary.Models, model)
		}
		b.activeTurnID = str(p, "turn_id")
		return
	}
	if kind == "" {
		if r.Type == "event_msg" && (str(p, "type") == "task_started" || str(p, "type") == "turn_started") {
			b.activeTurnID = str(p, "turn_id")
		}
		return
	}
	if r.Type == "response_item" && str(p, "role") == "user" && !b.userItems {
		return
	}
	if (kind == "user" || kind == "assistant") && text == "" {
		b.issue(line, msg.NoMessageText.Text())
	}
	if r.Type == "event_msg" {
		if id := str(p, "turn_id"); id != "" {
			b.activeTurnID = id
		}
	}
	if r.Type == "event_msg" && str(p, "type") == "item_completed" && kind == "tool" && callID != "" {
		if _, exists := b.calls[callID]; exists {
			output = true
		}
	}
	if kind == "user" || kind == "assistant" {
		hash := sha256.Sum256([]byte(text))
		last := b.lastMessages[kind]
		if last.hash == hash && last.source != r.Type {
			return
		}
		b.lastMessages[kind] = messageIdentity{hash, r.Type}
	}
	if output && callID != "" {
		call, ok := b.calls[callID]
		if ok && call.sources >= 2 && r.Type == "response_item" {
			b.issue(line, msg.ExtraToolResult.Text())
		} else if ok {
			if call.sources < 2 && b.search != "" {
				delete(b.matches, call.offset)
				b.match(call.offset, call.turn, call.name, call.text+"\n\n"+text)
			}
			if b.index {
				e := &d.events[call.index]
				if str(p, "type") == "item_completed" || str(p, "type") == "patch_apply_end" || str(p, "type") == "exec_command_end" {
					enrich(&e.Event, p)
					e.CompletedAt = timestamp
					if len(e.Changes) > 0 && call.sources >= 2 {
						e.sources[1] = ref
					}
				}
				if status == "unknown" {
					status = shellResultStatus(call.name, text)
				}
				if call.sources < 2 {
					e.sources = append(e.sources, ref)
				}
				if status != "unknown" {
					e.Status = status
				}
			}
			call.sources = 2
			call.text = ""
			b.calls[callID] = call
			return
		}
		if !ok {
			b.issue(line, msg.UnpairedResult.Text())
		}
	}
	if kind == "user" {
		if number, ok := b.turnIDs[b.activeTurnID]; b.activeTurnID != "" && ok {
			b.turn = number
		} else {
			b.turn = len(d.turns) + 1
			if b.activeTurnID != "" {
				b.turnIDs[b.activeTurnID] = b.turn
			}
		}
		if d.summary.Title == "" {
			d.summary.Title = excerpt(text, "", 120)
		}
		b.lastMessages["assistant"] = messageIdentity{}
	}
	id := "line-" + strconv.FormatInt(ref.offset, 10)
	if b.turn > 0 && (len(d.turns) == 0 || d.turns[len(d.turns)-1].Number != b.turn) {
		turn := Turn{Number: b.turn, EventID: id}
		if b.index && kind == "user" {
			turn.Preview = excerpt(text, "", 72)
			turn.Model = b.model
		}
		d.turns = append(d.turns, turn)
	}
	if kind == "tool" && !output {
		d.summary.ToolCount++
		if callID != "" {
			call := toolCall{index: len(d.events), name: name, sources: 1, offset: ref.offset, turn: b.turn}
			if b.search != "" {
				call.text = text
			}
			b.calls[callID] = call
		}
	}
	if kind == "unknown" {
		b.issue(line, msg.UnknownEvent.Text()+name)
	}
	b.match(ref.offset, b.turn, name, text)
	if b.index {
		event := Event{ID: id, Turn: b.turn, Kind: kind, Time: timestamp, Name: name, Status: status}
		enrich(&event, p)
		if str(p, "type") == "item_completed" || str(p, "type") == "exec_command_end" {
			event.CompletedAt = timestamp
		}
		if r.Type == "compacted" {
			event.Action = r.Type
		}
		d.events = append(d.events, indexedEvent{Event: event, sources: []sourceRef{ref}})
	}
}

func object(raw json.RawMessage) map[string]json.RawMessage {
	var p map[string]json.RawMessage
	_ = json.Unmarshal(raw, &p)
	return p
}
func str(p map[string]json.RawMessage, key string) string {
	var s string
	_ = json.Unmarshal(p[key], &s)
	return s
}
func contains(values []string, value string) bool {
	for _, v := range values {
		if v == value {
			return true
		}
	}
	return false
}
func validTime(s string) string {
	t, err := time.Parse(time.RFC3339Nano, s)
	if err != nil {
		return ""
	}
	return t.UTC().Format(time.RFC3339Nano)
}

func contentText(raw json.RawMessage) string {
	var text string
	if json.Unmarshal(raw, &text) == nil {
		return text
	}
	var items []map[string]json.RawMessage
	if json.Unmarshal(raw, &items) != nil {
		return string(raw)
	}
	parts := []string{}
	for _, item := range items {
		if text := str(item, "text"); text != "" {
			parts = append(parts, text)
		} else {
			parts = append(parts, msg.NonText.Text()+str(item, "type")+"]")
		}
	}
	return strings.Join(parts, "\n")
}

// normalize extracts only persisted text. Encrypted reasoning and model-only
// instructions are never presented as a user request or invisible reasoning.
func normalize(r record) (kind, name, text, callID, status string, output bool) {
	return normalizePayload(r, object(r.Payload))
}

func normalizePayload(r record, p map[string]json.RawMessage) (kind, name, text, callID, status string, output bool) {
	typ := str(p, "type")
	status = "unknown"
	switch r.Type {
	case "world_state", "token_usage_record", "inter_agent_communication_metadata":
		return
	}
	if r.Type == "compacted" {
		return "notice", msg.Compaction.Text(), str(p, "message"), "", "", false
	}
	if r.Type == "response_item" {
		switch typ {
		case "additional_tools", "configuration_update":
			return
		case "agent_message":
			return "notice", "agent_message", contentText(p["content"]), "", "", false
		case "web_search_call", "image_generation_call", "tool_search_call":
			return "tool", typ, toolDescription(p), str(p, "call_id"), recordedStatus(p), false
		case "tool_search_output":
			return "tool", typ, string(p["tools"]), str(p, "call_id"), recordedStatus(p), true
		case "message":
			role := str(p, "role")
			if role != "user" && role != "assistant" {
				return
			}
			return role, "", contentText(p["content"]), "", "", false
		case "reasoning":
			text = contentText(p["summary"])
			if text == "" {
				return
			}
			return "notice", msg.ReasoningSummary.Text(), text, "", "", false
		case "function_call", "custom_tool_call", "local_shell_call":
			text = str(p, "arguments")
			if typ == "custom_tool_call" {
				text = str(p, "input")
			}
			if typ == "local_shell_call" {
				text = string(p["action"])
			}
			return "tool", str(p, "name"), text, str(p, "call_id"), status, false
		case "function_call_output", "custom_tool_call_output":
			text = contentText(p["output"])
			return "tool", str(p, "name"), text, str(p, "call_id"), resultStatus(text), true
		case "compaction", "context_compaction":
			return "notice", msg.Compaction.Text(), msg.CompactionMarker.Text(), "", "", false
		}
	}
	if r.Type == "event_msg" {
		switch typ {
		case "thread_settings_applied":
			return
		case "thread_rolled_back", "thread_goal_updated", "sub_agent_activity":
			return "notice", typ, string(r.Payload), "", "", false
		case "web_search_end", "image_generation_end":
			return "tool", typ, toolDescription(p), str(p, "call_id"), recordedStatus(p), false
		case "user_message":
			return "user", "", str(p, "message"), "", "", false
		case "agent_message":
			return "assistant", "", str(p, "message"), "", "", false
		case "agent_reasoning":
			return "notice", msg.ReasoningSummary.Text(), str(p, "text"), "", "", false
		case "agent_reasoning_raw_content", "token_count", "task_started", "task_complete", "turn_started", "turn_complete", "context_compacted":
			return
		case "turn_aborted":
			return "notice", msg.TurnInterrupted.Text(), str(p, "reason"), "", "error", false
		case "error", "warning":
			return "notice", typ, str(p, "message"), "", "error", false
		case "exec_command_end":
			return "tool", msg.CommandResult.Text(), str(p, "aggregated_output"), str(p, "call_id"), exitStatus(p["exit_code"]), true
		case "patch_apply_end":
			var success *bool
			_ = json.Unmarshal(p["success"], &success)
			if success != nil {
				if *success {
					status = "success"
				} else {
					status = "error"
				}
			}
			return "tool", "apply_patch", changeText(p), str(p, "call_id"), status, true
		case "mcp_tool_call_end":
			result := object(p["result"])
			return "tool", msg.MCPResult.Text(), string(p["result"]), str(p, "call_id"), resultStatus(string(result["Ok"])), true
		case "item_completed":
			item := object(p["item"])
			name = str(item, "type")
			callID = str(item, "id")
			switch name {
			case "Reasoning":
				var summaries []string
				if json.Unmarshal(item["summary_text"], &summaries) != nil || len(summaries) == 0 {
					return
				}
				return "notice", msg.ReasoningSummary.Text(), strings.Join(summaries, "\n"), "", "", false
			case "ContextCompaction":
				return "notice", msg.Compaction.Text(), msg.CompactionMarker.Text(), "", "", false
			case "FileChange":
				return "tool", "apply_patch", changeText(item), callID, recordedStatus(item), false
			case "ImageView":
				return "tool", "ImageView", str(item, "path"), callID, recordedStatus(item), false
			case "McpToolCall", "DynamicToolCall", "CollabAgentToolCall":
				return "tool", strings.TrimPrefix(str(item, "server")+"."+str(item, "tool"), "."), toolDescription(item), callID, recordedStatus(item), false
			case "Extension":
				switch str(item, "kind") {
				case "web.search", "image_gen.generation", "clock.sleep":
					return "tool", str(item, "kind"), toolDescription(item), callID, recordedStatus(item), false
				default:
					return "unknown", "Extension/" + str(item, "kind"), "", "", "unknown", false
				}
			case "ImageGeneration", "WebSearch", "SubAgentActivity", "EnteredReviewMode", "ExitedReviewMode":
				return "notice", name, toolDescription(item), "", recordedStatus(item), false
			case "UserMessage":
				return "user", "", contentText(item["content"]), "", "", false
			case "AgentMessage":
				return "assistant", "", contentText(item["content"]), "", "", false
			case "CommandExecution":
				return "tool", msg.Command.Text(), commandText(item["command"]) + "\n\n" + str(item, "aggregated_output"), callID, recordedStatus(item), false
			case "FunctionCallOutput":
				return "tool", str(item, "name"), contentText(item["output"]), callID, resultStatus(contentText(item["output"])), true
			case "Plan":
				return "notice", msg.Plan.Text(), string(p["item"]), "", "", false
			}
			return "unknown", "item_completed/" + name, "", "", "unknown", false
		}
	}
	return "unknown", strings.TrimSuffix(r.Type+"/"+typ, "/"), "", "", "unknown", false
}

func exitStatus(raw json.RawMessage) string {
	var code *int
	if json.Unmarshal(raw, &code) != nil || code == nil {
		return "unknown"
	}
	if *code == 0 {
		return "success"
	}
	return "error"
}
func resultStatus(text string) string {
	// Shell tools persist a JSON wrapper with metadata.exit_code; generic tool
	// output strings have no reliable success flag and remain unknown.
	p := object(json.RawMessage(text))
	if metadata := object(p["metadata"]); metadata != nil {
		return exitStatus(metadata["exit_code"])
	}
	var failed *bool
	_ = json.Unmarshal(p["isError"], &failed)
	if failed != nil {
		if *failed {
			return "error"
		}
		return "success"
	}
	return "unknown"
}

func shellResultStatus(name, text string) string {
	if name != "exec_command" && name != "write_stdin" {
		return "unknown"
	}
	// This is Codex's response_header in core/src/tools/context.rs, not a
	// heuristic over command stdout. Never inspect anything after Output:.
	header, _, found := strings.Cut(text, "\nOutput:\n")
	if !found || !strings.Contains(header, "Wall time: ") {
		return "unknown"
	}
	for _, line := range strings.Split(header, "\n") {
		if value, ok := strings.CutPrefix(line, "Process exited with code "); ok {
			code, err := strconv.Atoi(value)
			if err != nil {
				return "unknown"
			}
			if code == 0 {
				return "success"
			}
			return "error"
		}
	}
	return "unknown"
}

func eventText(f *os.File, e indexedEvent) (string, error) {
	return readEventText(f, e, "")
}
func readEventText(f *os.File, e indexedEvent, path string) (string, error) {
	parts := make([]string, 0, len(e.sources))
	for _, ref := range e.sources {
		data := make([]byte, ref.size)
		if _, err := f.ReadAt(data, ref.offset); err != nil {
			return "", err
		}
		var r record
		if err := json.Unmarshal(data, &r); err != nil {
			return "", msg.RecordChanged.Err()
		}
		if path != "" {
			p := object(r.Payload)
			if str(p, "type") == "item_completed" {
				p = object(p["item"])
			}
			if raw := object(p["changes"])[path]; raw != nil {
				return patchText(raw), nil
			}
			continue
		}
		_, _, text, _, _, _ := normalize(r)
		parts = append(parts, text)
	}
	if path != "" {
		return "", msg.EventMissing.Err()
	}
	return strings.Join(parts, "\n\n"), nil
}

func excerpt(text, search string, limit int) string {
	runes := []rune(text)
	start := 0
	if search != "" {
		lower := strings.ToLower(text)
		if index := strings.Index(lower, strings.ToLower(search)); index >= 0 {
			start = len([]rune(lower[:index])) - 40
			if start < 0 {
				start = 0
			}
		}
	}
	end := start + limit
	if end > len(runes) {
		end = len(runes)
	}
	value := string(runes[start:end])
	if start > 0 {
		value = "…" + value
	}
	if end < len(runes) {
		value += "…"
	}
	return value
}
