package sessions

import (
	"path/filepath"
	"strings"
	"testing"
)

func TestActivityProjectionAndLazyChanges(t *testing.T) {
	s, root := newFixtureService(t)
	item := func(item map[string]any) string {
		return row("event_msg", map[string]any{"type": "item_completed", "item": item})
	}
	data := meta("s", "/p") + user("request") +
		response("message", map[string]any{"role": "assistant", "phase": "commentary", "content": "progress"}) +
		item(map[string]any{"type": "Reasoning", "summary_text": []string{}, "raw_content": []string{"secret"}}) +
		item(map[string]any{"type": "FileChange", "id": "file", "status": "completed", "changes": map[string]any{"a.go": map[string]string{"type": "update", "unified_diff": "+line"}, "b.go": map[string]string{"type": "add", "content": "new"}}}) +
		item(map[string]any{"type": "ImageView", "path": "view.png"}) +
		item(map[string]any{"type": "Extension", "kind": "web.search", "query": "term"}) +
		item(map[string]any{"type": "McpToolCall", "status": "failed", "server": "srv", "tool": "call"}) +
		row("token_usage_record", map[string]any{"thread_token_usage": map[string]int{"total_tokens": 11}}) +
		row("token_usage_record", map[string]any{"thread_token_usage": map[string]int{"total_tokens": 14}}) +
		row("world_state", map[string]any{"state": "secret"}) +
		row("event_msg", map[string]any{"type": "thread_settings_applied"}) +
		response("additional_tools", map[string]any{}) +
		item(map[string]any{"type": "AgentMessage", "phase": "final_answer", "content": "answer"}) +
		user("next") + item(map[string]any{"type": "AgentMessage", "phase": "commentary", "content": "interrupted"}) + row("event_msg", map[string]any{"type": "turn_aborted", "reason": "cancelled"})
	fixture(t, filepath.Join(root, "a.jsonl"), data)
	list, err := s.List(ListQuery{})
	if err != nil {
		t.Fatal(err)
	}
	q := ReadQuery{ID: list.Sessions[0].ID, Lazy: true, Filter: "chat"}
	d, err := s.Read(q)
	if err != nil || len(d.Issues) != 0 || len(d.Events) != 5 || d.Events[1].Text != "answer" || d.Events[3].Text != "interrupted" || d.Session.Tokens == nil || *d.Session.Tokens != 14 || d.Session.Failures != 2 {
		t.Fatalf("chat: %+v %v", d, err)
	}
	if d.Turns[1].Activities != 0 || d.Turns[0].Activities != 5 || d.Turns[0].Changes != 2 || d.Turns[0].Preview != "request" {
		t.Fatalf("unexpected activity counts: %+v", d.Turns)
	}
	process, err := s.Read(ReadQuery{ID: q.ID, Filter: "process", Turn: 1, Lazy: true})
	if err != nil || len(process.Events) != d.Turns[0].Activities || process.Events[0].Text != "progress" {
		t.Fatalf("turn activity: %+v %v", process, err)
	}
	q.Filter = "changes"
	d, err = s.Read(q)
	if err != nil || len(d.Events) != 1 || !d.Events[0].Deferred || len(d.Events[0].Changes) != 2 || d.Events[0].Text != "" {
		t.Fatalf("changes: %+v %v", d, err)
	}
	text, err := s.ReadText(TextQuery{ID: q.ID, Revision: d.Revision, EventID: d.Events[0].ID, ChangePath: "a.go"})
	if err != nil || text.Text != "+line" {
		t.Fatalf("patch: %+v %v", text, err)
	}
	match, err := s.Find(MatchQuery{ID: q.ID, Search: "secret"})
	if err != nil || len(match.Matches) != 0 {
		t.Fatal("internal content indexed")
	}
}

func TestUnknownItemsReportTheirSubtypeOnce(t *testing.T) {
	d, _ := parseFixture(t, meta("s", "/p")+strings.Repeat(row("event_msg", map[string]any{"type": "item_completed", "item": map[string]string{"type": "Future"}}), 15))
	if len(d.issues) != 1 || d.issues[0].Count != 15 || !strings.Contains(d.issues[0].Message, "Future") || len(d.events) != 15 {
		t.Fatal(d.issues)
	}
}

func TestTurnInputUsesLastRecordedResponse(t *testing.T) {
	data := meta("s", "/p") + row("turn_context", map[string]string{"turn_id": "a", "model": "m"}) + user("first")
	for _, input := range []int{15, 7} {
		data += row("token_usage_record", map[string]any{"turn_id": "a", "usage": map[string]int{"input_tokens": input}, "thread_token_usage": map[string]int{"total_tokens": 100}})
	}
	data += row("turn_context", map[string]string{"turn_id": "b"}) + user("second") + row("token_usage_record", map[string]any{"thread_token_usage": map[string]int{"total_tokens": 120}})
	d, _ := parseFixture(t, data)
	if len(d.turns) != 2 || d.turns[0].Model != "m" || d.turns[0].InputTokens == nil || *d.turns[0].InputTokens != 7 || d.turns[1].InputTokens != nil {
		t.Fatal(d.turns)
	}
}

func TestTraceRetainsCompletionAndDefersContent(t *testing.T) {
	s, root := newFixtureService(t)
	fixture(t, filepath.Join(root, "trace.jsonl"), meta("s", "/p")+user("request")+row("event_msg", map[string]any{"type": "item_completed", "item": map[string]any{"type": "CommandExecution", "command": "check", "aggregated_output": "body", "duration": map[string]int{"secs": 1, "nanos": 250000000}}}))
	list, err := s.List(ListQuery{})
	if err != nil {
		t.Fatal(err)
	}
	page, err := s.Read(ReadQuery{ID: list.Sessions[0].ID, Filter: "trace"})
	if err != nil || len(page.Events) != 2 {
		t.Fatal(err, page)
	}
	e := page.Events[1]
	if !page.Events[0].Deferred || !e.Deferred || e.Text != "" || e.CompletedAt == "" || e.DurationMS == nil || *e.DurationMS != 1250 {
		t.Fatal(page.Events)
	}
}
