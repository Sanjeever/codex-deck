package sessions

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"os"
	"time"

	msg "codex-deck/internal/message"
)

func isSubagent(source json.RawMessage) bool {
	return len(object(source)["subagent"]) > 0
}

func readPreview(ctx context.Context, f *os.File, file string) (*document, error) {
	return catalogEntry(ctx, f, file, true, nil)
}
func readListEntry(ctx context.Context, f *os.File, file string) (*document, error) {
	return catalogEntry(ctx, f, file, false, nil)
}

// 预览只取首个明确请求和文件尾部时间。完整目录扫描按记录时间校正，
// 工具关联、诊断、轮次统计留给详情，避免为列表建立事件索引。
func catalogEntry(ctx context.Context, f *os.File, file string, preview bool, metrics *collector) (*document, error) {
	d := &document{summary: Summary{Models: []string{}}}
	s := &d.summary
	var latest time.Time
	observe := func(value string) {
		if ts, err := time.Parse(time.RFC3339Nano, value); err == nil && ts.After(latest) {
			latest = ts
		}
	}
	var fallback string
	var canonical bool
	done := errors.New("preview complete")
	decode := func(data []byte) (record, error) {
		if metrics != nil {
			var header struct {
				Timestamp, Type string
				Payload         *metricPayload
			}
			if err := json.Unmarshal(data, &header); err != nil {
				return record{}, err
			}
			if header.Payload == nil {
				return record{}, nil
			}
			metrics.observe(header.Type, header.Timestamp, header.Payload)
			if canonical && s.ID != "" {
				observe(header.Timestamp)
				if m := header.Payload.Model; header.Type == "turn_context" && m != "" && !contains(s.Models, m) {
					s.Models = append(s.Models, m)
				}
				return record{Type: header.Type}, nil
			}
		}
		var row struct {
			Type, Timestamp string
			Payload         *struct {
				ID, Cwd, Timestamp, Model, Role, Message, Type string
				Content, Source                                json.RawMessage
				Item                                           *struct {
					Type    string
					Content json.RawMessage
				}
			}
		}
		if canonical && s.ID != "" {
			var header struct {
				Timestamp, Type string
				Payload         *struct{ Model string }
			}
			if err := json.Unmarshal(data, &header); err != nil {
				return record{}, err
			}
			if header.Payload == nil {
				return record{}, nil
			}
			observe(header.Timestamp)
			if m := header.Payload.Model; header.Type == "turn_context" && m != "" && !contains(s.Models, m) {
				s.Models = append(s.Models, m)
			}
			return record{Type: header.Type}, nil
		}
		if err := json.Unmarshal(data, &row); err != nil {
			return record{}, err
		}
		p := row.Payload
		if p == nil {
			return record{}, nil
		}
		observe(row.Timestamp)
		switch row.Type {
		case "session_meta":
			if s.ID == "" {
				s.ID = p.ID
				s.Project = p.Cwd
				s.CreatedAt = validTime(p.Timestamp)
				s.Subagent = isSubagent(p.Source)
				if metrics != nil {
					metrics.source(p.Source)
				}
			}
		case "turn_context":
			if p.Model != "" && !contains(s.Models, p.Model) {
				s.Models = append(s.Models, p.Model)
			}
		case "response_item":
			if p.Type == "message" && p.Role == "user" && fallback == "" {
				fallback = excerpt(contentText(p.Content), "", 120)
			}
		case "event_msg":
			if p.Type == "user_message" {
				s.Title = excerpt(p.Message, "", 120)
				canonical = true
			}
			if p.Type == "item_completed" && p.Item != nil && p.Item.Type == "UserMessage" {
				s.Title = excerpt(contentText(p.Item.Content), "", 120)
				canonical = true
			}
		}
		return record{Type: row.Type}, nil
	}
	pending, err := walkRecords(ctx, f, decode, func(_ record, ref sourceRef, _ int) error {
		if preview && s.ID != "" && (canonical || ref.offset > 1<<20) {
			return done
		}
		return nil
	}, func(line int, reason string) {
		if len(d.issues) == 0 {
			d.issues = append(d.issues, Issue{File: file, Line: line, Message: reason})
		}
	})
	if err == done {
		info, e := f.Stat()
		if e != nil {
			return nil, e
		}
		buf := make([]byte, 64<<10)
		n, e := f.ReadAt(buf, max(0, info.Size()-int64(len(buf))))
		if e != nil && e != io.EOF {
			return nil, e
		}
		for _, line := range bytes.Split(buf[:n], []byte{'\n'}) {
			var stamp struct{ Timestamp string }
			if json.Unmarshal(line, &stamp) == nil {
				observe(stamp.Timestamp)
			}
		}
	} else if err != nil {
		return nil, err
	} else if !canonical && !s.Subagent {
		s.Title = fallback
	}
	if s.ID == "" {
		return nil, msg.MissingSessionMeta.Err()
	}
	if pending {
		d.issues = append(d.issues, Issue{File: file, Message: msg.PartialRecord.Text()})
	}
	if !latest.IsZero() {
		s.UpdatedAt = latest.UTC().Format(time.RFC3339Nano)
	}
	return d, nil
}
