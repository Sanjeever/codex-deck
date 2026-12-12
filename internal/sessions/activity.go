package sessions

import (
	"encoding/json"
	"sort"
	"strings"
	"time"
)

// 补丁内容仍按原始事件位置读取，索引只保存文件名和操作类型。
type Change struct {
	Path string `json:"path"`
	Type string `json:"type"`
	Move string `json:"move,omitempty"`
}

func changes(p map[string]json.RawMessage) []Change {
	var result []Change
	for path, value := range object(p["changes"]) {
		patch := object(value)
		result = append(result, Change{Path: path, Type: str(patch, "type"), Move: str(patch, "move_path")})
	}
	sort.Slice(result, func(i, j int) bool { return result[i].Path < result[j].Path })
	return result
}

func patchText(raw json.RawMessage) string {
	patch := object(raw)
	if str(patch, "type") == "update" {
		return str(patch, "unified_diff")
	}
	return str(patch, "content")
}

func changeText(p map[string]json.RawMessage) string {
	var b strings.Builder
	files := object(p["changes"])
	for _, c := range changes(p) {
		b.WriteString(c.Path + "\n" + patchText(files[c.Path]) + "\n")
	}
	return b.String() + str(p, "stdout") + str(p, "stderr")
}

func commandText(raw json.RawMessage) string {
	var args []string
	if json.Unmarshal(raw, &args) == nil {
		return strings.Join(args, " ")
	}
	return contentText(raw)
}
func recordedStatus(p map[string]json.RawMessage) string {
	if code := exitStatus(p["exit_code"]); code != "unknown" {
		return code
	}
	switch str(p, "status") {
	case "completed", "success":
		return "success"
	case "failed", "declined":
		return "error"
	}
	return "unknown"
}

// 仅投影可展示字段，排除图片数据、内部配置和推理内容。
func toolDescription(p map[string]json.RawMessage) string {
	var lines []string
	for _, k := range []string{"query", "action", "arguments", "prompt", "kind", "agent_path", "model", "receiver_thread_ids", "agents_states", "duration", "results", "result", "error"} {
		v := p[k]
		if len(v) == 0 || string(v) == "null" {
			continue
		}
		if k == "result" && (str(p, "type") == "ImageGeneration" || str(p, "kind") == "image_gen.generation" || str(p, "type") == "image_generation_call") {
			continue
		}
		if s := str(p, k); s != "" {
			lines = append(lines, s)
		} else {
			lines = append(lines, string(v))
		}
	}
	return strings.Join(lines, "\n")
}

func enrich(e *Event, p map[string]json.RawMessage) {
	if str(p, "type") == "item_completed" {
		p = object(p["item"])
	}
	e.Action = str(p, "type")
	e.Phase = str(p, "phase")
	switch e.Action {
	case "FileChange", "patch_apply_end":
		e.Changes = changes(p)
	case "CommandExecution":
		e.Name = excerpt(commandText(p["command"]), "", 120)
		_ = json.Unmarshal(p["exit_code"], &e.ExitCode)
	case "ImageView":
		e.Name = str(p, "path")
	}
	var duration struct{ Secs, Nanos int64 }
	if json.Unmarshal(p["duration"], &duration) == nil && len(object(p["duration"])["secs"]) > 0 {
		ms := (time.Duration(duration.Secs)*time.Second + time.Duration(duration.Nanos)).Milliseconds()
		e.DurationMS = &ms
	}
}

func (d *document) summarizeActivity() {
	for _, e := range d.events {
		if e.Status == "error" {
			d.summary.Failures++
		}
		compaction := e.Action == "ContextCompaction" || e.Action == "context_compaction" || e.Action == "compaction" || e.Action == "compacted"
		if compaction {
			d.summary.Compactions++
		}
		if e.Turn <= 0 || e.Turn > len(d.turns) {
			continue
		}
		t := &d.turns[e.Turn-1]
		t.Changes += len(e.Changes)
		if compaction {
			t.Compactions++
		}
		if e.Kind == "assistant" && e.Phase == "final_answer" {
			t.Final = true
		}
		if e.Status == "error" {
			t.Failed++
		}
	}
	for _, e := range d.events {
		if e.Turn > 0 && e.Turn <= len(d.turns) && inProcess(e.Event, d.turns[e.Turn-1]) {
			d.turns[e.Turn-1].Activities++
		}
	}
}

func inProcess(e Event, turn Turn) bool {
	if e.Kind == "assistant" {
		return turn.Final && e.Phase == "commentary"
	}
	return e.Kind != "user" && e.Action != "turn_aborted"
}
