package sessions

import (
	"context"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

func TestInsightsCollectsResponsesAndKeepsIndexesSeparate(t *testing.T) {
	s, root := newFixtureService(t)
	file := filepath.Join(root, "sample.jsonl")
	data := meta("s", "/p") + row("turn_context", map[string]string{"model": "m"}) + user("title")
	data += response("function_call", map[string]any{"name": "check", "call_id": "a", "arguments": "private arguments"})
	data += row("event_msg", map[string]any{"type": "item_completed", "item": map[string]string{"type": "CommandExecution", "id": "a", "aggregated_output": "not for charts"}})
	usage := func(id string, n int) string {
		return row("token_usage_record", map[string]any{"response_id": id, "usage": map[string]int{"total_tokens": n}, "thread_token_usage": map[string]int{"total_tokens": 999}})
	}
	data += usage("x", 10) + usage("x", 10) + usage("y", 5)
	fixture(t, file, data)
	report, err := s.Insights(1)
	if err != nil || len(report.Sessions) != 1 || len(report.Sessions[0].Hours) != 1 {
		t.Fatal(err, report)
	}
	stats := report.Sessions[0]
	h := stats.Hours[0]
	if h.Tokens == nil || *h.Tokens != 15 || h.Model != "m" || h.Requests != 1 || len(h.Tools) != 1 || h.Tools["check"] != 1 {
		t.Fatal(h)
	}
	encoded, _ := json.Marshal(report)
	if strings.Contains(string(encoded), "private arguments") || strings.Contains(string(encoded), "not for charts") {
		t.Fatal(string(encoded))
	}
	id := stats.Session.ID
	before := s.files[id]
	if before.doc != nil {
		t.Fatal("insights indexed a full document")
	}
	page, err := s.Read(ReadQuery{ID: id})
	if err != nil || page.Session.ToolCount != 1 || s.files[id].stats != before.stats {
		t.Fatal(err, page)
	}
	fixture(t, file, data+row("turn_context", map[string]string{"model": "next"})+user("second"))
	updated, err := s.Insights(2)
	if err != nil || len(updated.Sessions[0].Hours) != 2 || updated.Sessions[0].Hours[1].Tokens != nil {
		t.Fatal(err, updated)
	}
	if err = s.CancelRequest("insights", 3); err != nil {
		t.Fatal(err)
	}
	if _, err = s.Insights(3); err != context.Canceled {
		t.Fatal(err)
	}
}
func TestInsightsParentIsExplicitAndIssuesRemainVisible(t *testing.T) {
	s, root := newFixtureService(t)
	parent := "019512ab-a225-7ed1-bbac-69d587618934"
	data := row("session_meta", map[string]any{"id": "agent", "source": map[string]any{"subagent": map[string]any{"thread_spawn": map[string]string{"parent_thread_id": parent}}}})
	fixture(t, filepath.Join(root, "agent.jsonl"), data+"bad\n")
	list, err := s.List(ListQuery{})
	if err != nil || len(list.Sessions) != 1 {
		t.Fatal(err)
	}
	report, err := s.Insights(1)
	if err != nil || len(report.Issues) != 1 || len(report.Sessions) != 1 || report.Sessions[0].Parent != parent {
		t.Fatal(report, err)
	}
}

func TestInsightsSeparatesLocalDatesAndLateResponses(t *testing.T) {
	s, root := newFixtureService(t)
	first := row("turn_context", map[string]string{"turn_id": "first", "model": "alpha"}) + response("message", map[string]any{"role": "user", "content": "question"})
	second := row("turn_context", map[string]string{"turn_id": "second", "model": "beta"}) + row("token_usage_record", map[string]any{"turn_id": "first", "usage": map[string]int{"total_tokens": 42}})
	fixture(t, filepath.Join(root, "dates.jsonl"), meta("s", "/p")+first+strings.ReplaceAll(second, "2026-10-13", "2026-10-14"))
	report, err := s.Insights(1)
	if err != nil || len(report.Sessions) != 1 || len(report.Sessions[0].Hours) != 2 {
		t.Fatal(report, err)
	}
	var requestDay, tokenDay string
	for _, h := range report.Sessions[0].Hours {
		if h.Model != "alpha" {
			t.Fatal(h)
		}
		if h.Requests == 1 {
			requestDay = h.Time[:10]
		}
		if h.Tokens != nil && *h.Tokens == 42 {
			tokenDay = h.Time[:10]
		}
	}
	if requestDay == "" || tokenDay == "" || requestDay == tokenDay {
		t.Fatal(report)
	}
}
