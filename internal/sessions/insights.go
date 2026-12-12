package sessions

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

type Insights struct {
	Sessions []SessionStats `json:"sessions"`
	Issues   []Issue        `json:"issues"`
	Missing  bool           `json:"missing"`
}

type SessionStats struct {
	Session Summary `json:"session"`
	Parent  string  `json:"parent,omitempty"`
	Hours   []Hour  `json:"hours"`
	Undated int     `json:"undated,omitempty"`
}

type Hour struct {
	Time     string         `json:"time"`
	Model    string         `json:"model,omitempty"`
	Requests int            `json:"requests,omitempty"`
	Tokens   *int64         `json:"tokens,omitempty"`
	Tools    map[string]int `json:"tools,omitempty"`
}

func (s *Service) Insights(requestID uint64) (Insights, error) {
	ctx, done := s.beginRequest("insights", requestID)
	defer done()
	report := Insights{Sessions: []SessionStats{}}
	page, err := s.list(ctx, ListQuery{}, &report)
	report.Issues = page.Issues
	report.Missing = page.Missing
	return report, err
}

// 仅保留按小时和模型分组的计数。调用参数、命令输出和补丁无需解码。
type metricPayload struct {
	Type, Model, Name, Role string
	TurnID                  string `json:"turn_id"`
	CallID                  string `json:"call_id"`
	ResponseID              string `json:"response_id"`
	Usage                   *struct {
		Total *int64 `json:"total_tokens"`
	} `json:"usage"`
	Item *struct{ Type, ID, Kind, Tool string }
}

type collector struct {
	stats     SessionStats
	model     string
	models    map[string]string
	fallback  []requestStamp
	canonical bool
	buckets   map[[2]string]int
	seen      map[string]bool
}

type requestStamp struct{ time, model string }

func (c *collector) finish(session Summary) *SessionStats {
	if !c.canonical && !session.Subagent {
		for _, event := range c.fallback {
			c.record(event.time, event.model, true, nil, "")
		}
	}
	stats := c.stats
	stats.Session = session
	return &stats
}

func (c *collector) source(raw json.RawMessage) {
	spawn := object(object(object(raw)["subagent"])["thread_spawn"])
	if id, err := uuid.Parse(str(spawn, "parent_thread_id")); err == nil {
		c.stats.Parent = id.String()
	}
}
func (c *collector) duplicate(kind, id string) bool {
	if id == "" {
		return false
	}
	key := kind + ":" + id
	if c.seen[key] {
		return true
	}
	c.seen[key] = true
	return false
}
func (c *collector) observe(typ, stamp string, p *metricPayload) {
	var tool string
	var total *int64
	request := false
	switch typ {
	case "turn_context":
		c.model = p.Model
		if p.TurnID != "" {
			c.models[p.TurnID] = p.Model
		}
		return
	case "token_usage_record":
		if p.Usage == nil || p.Usage.Total == nil || *p.Usage.Total < 0 || c.duplicate("response", p.ResponseID) {
			return
		}
		total = p.Usage.Total
	case "response_item":
		switch p.Type {
		case "message":
			if !c.canonical && p.Role == "user" {
				c.fallback = append(c.fallback, requestStamp{stamp, c.model})
			}
		case "function_call", "custom_tool_call", "local_shell_call":
			if c.duplicate("call", p.CallID) {
				return
			}
			tool = p.Name
			if tool == "" {
				tool = p.Type
			}
		}
	case "event_msg":
		request = p.Type == "user_message"
		if (p.Type == "web_search_end" || p.Type == "image_generation_end") && !c.duplicate("call", p.CallID) {
			tool = p.Type
		}
		if p.Type == "item_completed" && p.Item != nil {
			item := p.Item
			switch item.Type {
			case "UserMessage":
				request = !c.duplicate("request", item.ID)
			case "CommandExecution", "FileChange", "ImageView", "WebSearch", "ImageGeneration", "McpToolCall", "DynamicToolCall", "CollabAgentToolCall", "Extension":
				if c.duplicate("call", item.ID) {
					return
				}
				tool = item.Type
				if item.Tool != "" {
					tool = item.Tool
				} else if item.Kind != "" {
					tool = item.Kind
				}
			}
		}
	}
	if tool == "" && !request && total == nil {
		return
	}
	if request {
		c.canonical = true
		c.fallback = nil
	}
	model := c.model
	if p.TurnID != "" {
		model = c.models[p.TurnID]
	}
	c.record(stamp, model, request, total, tool)
}
func (c *collector) record(stamp, model string, request bool, total *int64, tool string) {
	ts, err := time.Parse(time.RFC3339Nano, stamp)
	if err != nil {
		c.stats.Undated++
		return
	}
	hour := ts.Local().Format("2006-01-02T15:00:00Z07:00")
	key := [2]string{hour, model}
	index, exists := c.buckets[key]
	if !exists {
		index = len(c.stats.Hours)
		c.buckets[key] = index
		c.stats.Hours = append(c.stats.Hours, Hour{Time: hour, Model: model})
	}
	bucket := &c.stats.Hours[index]
	if request {
		bucket.Requests++
	}
	if total != nil {
		if bucket.Tokens == nil {
			bucket.Tokens = new(int64)
		}
		*bucket.Tokens += *total
	}
	if tool != "" {
		if bucket.Tools == nil {
			bucket.Tools = map[string]int{}
		}
		bucket.Tools[tool]++
	}
}
