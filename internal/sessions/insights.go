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
	Time       string         `json:"time"`
	Model      string         `json:"model,omitempty"`
	Requests   int            `json:"requests,omitempty"`
	Tokens     *int64         `json:"tokens,omitempty"`
	Operations map[string]int `json:"operations,omitempty"`
	Tools      map[string]int `json:"tools,omitempty"`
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
	Item *struct{ Type, ID, Kind string }
}

// 同一次操作可能同时有旧版结束事件和 item_completed，统一类型后按 ID 去重。
func (p *metricPayload) operation() (kind, id string) {
	switch p.Type {
	case "exec_command_end":
		return "CommandExecution", p.CallID
	case "patch_apply_end":
		return "FileChange", p.CallID
	case "mcp_tool_call_end":
		return "McpToolCall", p.CallID
	case "web_search_end":
		return "WebSearch", p.CallID
	case "image_generation_end":
		return "ImageGeneration", p.CallID
	case "item_completed":
		if item := p.Item; item != nil {
			switch item.Type {
			case "CommandExecution", "FileChange", "ImageView", "WebSearch", "ImageGeneration", "McpToolCall", "DynamicToolCall", "CollabAgentToolCall":
				return item.Type, item.ID
			case "Extension":
				switch item.Kind {
				case "web.search":
					return "WebSearch", item.ID
				case "image_gen.generation":
					return "ImageGeneration", item.ID
				case "clock.sleep":
					return "Sleep", item.ID
				}
				return "Extension", item.ID
			}
		}
	}
	return "", ""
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
			c.record(event.time, event.model, true, nil, "", "")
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
	var tool, operation string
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
			tool = p.Name
			if tool == "" && p.Type == "local_shell_call" {
				tool = p.Type
			}
			if tool == "" || c.duplicate("call", p.CallID) {
				return
			}
		}
	case "event_msg":
		request = p.Type == "user_message"
		if p.Type == "item_completed" && p.Item != nil && p.Item.Type == "UserMessage" {
			request = !c.duplicate("request", p.Item.ID)
		} else if !request {
			var id string
			operation, id = p.operation()
			if operation == "" || c.duplicate("operation", id) {
				return
			}
		}
	}
	if tool == "" && operation == "" && !request && total == nil {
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
	c.record(stamp, model, request, total, tool, operation)
}
func (c *collector) record(stamp, model string, request bool, total *int64, tool, operation string) {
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
	if operation != "" {
		if bucket.Operations == nil {
			bucket.Operations = map[string]int{}
		}
		bucket.Operations[operation]++
	}
	if tool != "" {
		if bucket.Tools == nil {
			bucket.Tools = map[string]int{}
		}
		bucket.Tools[tool]++
	}
}
