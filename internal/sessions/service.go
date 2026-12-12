package sessions

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/google/uuid"

	msg "codex-deck/internal/message"
)

const listPageSize = 40
const eventPageSize = 32
const matchPageSize = 100
const cachedDocuments = 8

type entry struct {
	stats    *SessionStats
	preview  bool
	path     string
	info     fs.FileInfo
	summary  Summary
	issues   []Issue
	doc      *document
	revision string
	used     uint64
}

type Service struct {
	ctx        context.Context
	root       string
	mu         sync.Mutex
	files      map[string]*entry
	clock      uint64
	requests   map[string]request
	listCache  *listSnapshot
	matchCache *matchSnapshot
}

func NewService(ctx context.Context, codexHome string) *Service {
	root, err := filepath.Abs(filepath.Join(codexHome, "sessions"))
	if err != nil {
		root = filepath.Join(codexHome, "sessions")
	}
	return &Service{ctx: ctx, root: root, files: map[string]*entry{}, requests: map[string]request{}}
}

// secureOpen rejects links and revalidates the opened identity. Callers can only
// use enumerated IDs; the bridge never accepts filenames from the frontend.
func (s *Service) secureOpen(path string) (*os.File, error) {
	rel, err := filepath.Rel(s.root, path)
	if err != nil || rel == "." || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) || filepath.IsAbs(rel) {
		return nil, msg.SessionPath.Err()
	}
	check := func() error {
		current := s.root
		for _, part := range append([]string{""}, strings.Split(rel, string(filepath.Separator))...) {
			current = filepath.Join(current, part)
			info, err := os.Lstat(current)
			if err != nil {
				return err
			}
			if info.Mode()&os.ModeSymlink != 0 {
				return msg.ReadLink.Err()
			}
		}
		resolvedRoot, err := filepath.EvalSymlinks(s.root)
		if err != nil {
			return err
		}
		resolved, err := filepath.EvalSymlinks(path)
		if err != nil {
			return err
		}
		inside, err := filepath.Rel(resolvedRoot, resolved)
		if err != nil || inside == ".." || strings.HasPrefix(inside, ".."+string(filepath.Separator)) || filepath.IsAbs(inside) {
			return msg.SessionLink.Err()
		}
		return nil
	}
	if err := check(); err != nil {
		return nil, err
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	info, err := f.Stat()
	if err == nil && !info.Mode().IsRegular() {
		err = msg.NotSessionFile.Err()
	}
	if err == nil {
		err = check()
	}
	if err == nil {
		var current fs.FileInfo
		current, err = os.Stat(path)
		if err == nil && !os.SameFile(info, current) {
			err = msg.SessionReplaced.Err()
		}
	}
	if err != nil {
		f.Close()
		return nil, err
	}
	return f, nil
}

func sameVersion(a, b fs.FileInfo) bool {
	return a != nil && b != nil && os.SameFile(a, b) && a.Size() == b.Size() && a.ModTime().Equal(b.ModTime())
}
func (s *Service) label(path string) string {
	rel, err := filepath.Rel(s.root, path)
	if err != nil {
		return msg.SessionDirectory.Text()
	}
	return rel
}

func (s *Service) load(ctx context.Context, path string, needDocument, preview, insights bool) (*entry, *os.File, error) {
	if err := ctx.Err(); err != nil {
		return nil, nil, err
	}
	f, err := s.secureOpen(path)
	if err != nil {
		return nil, nil, err
	}
	info, err := f.Stat()
	if err != nil {
		f.Close()
		return nil, nil, err
	}
	id := fmt.Sprintf("%x", sha256.Sum256([]byte(s.label(path))))
	s.mu.Lock()
	e := s.files[id]
	s.mu.Unlock()
	if e == nil || !sameVersion(e.info, info) || (needDocument && e.doc == nil) || (e.preview && !preview) || (insights && e.stats == nil) {
		read := readListEntry
		if preview {
			read = readPreview
		}
		if needDocument {
			read = readDocument
		}
		var metrics *collector
		if insights {
			metrics = &collector{seen: map[string]bool{}, buckets: map[[2]string]int{}, stats: SessionStats{Hours: []Hour{}}}
			read = func(ctx context.Context, f *os.File, file string) (*document, error) {
				return catalogEntry(ctx, f, file, false, metrics)
			}
		}
		d, readErr := read(ctx, f, s.label(path))
		if readErr != nil {
			f.Close()
			return nil, nil, readErr
		}
		after, statErr := f.Stat()
		if statErr != nil {
			f.Close()
			return nil, nil, statErr
		}
		if !sameVersion(info, after) {
			f.Close()
			return nil, nil, msg.SessionRetry.Err()
		}
		if sessionID, err := uuid.Parse(d.summary.ID); err == nil {
			d.summary.CodexID = sessionID.String()
			d.summary.ResumeCommand = "codex resume " + sessionID.String()
		}
		d.summary.ID = id
		e = &entry{path: path, info: info, summary: d.summary, issues: d.issues, preview: preview}
		if metrics != nil {
			stats := metrics.stats
			stats.Session = d.summary
			e.stats = &stats
		}
		if needDocument {
			e.doc = d
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		f.Close()
		return nil, nil, err
	}
	previous := s.files[id]
	stats := e.stats
	if previous != nil && sameVersion(previous.info, info) && (!needDocument || previous.doc != nil) && (!previous.preview || preview) {
		e = previous
	}
	// Published entries are immutable; readers may still hold an evicted index.
	updated := *e
	if stats != nil {
		updated.stats = stats
	}
	s.clock++
	updated.used = s.clock
	if previous != nil && sameVersion(previous.info, info) {
		updated.revision = previous.revision
		if updated.stats == nil {
			updated.stats = previous.stats
		}
	} else {
		updated.revision = strconv.FormatUint(s.clock, 10)
	}
	e = &updated
	s.files[id] = e
	if !needDocument {
		return e, f, nil
	}
	count := 0
	oldestID := ""
	for candidateID, candidate := range s.files {
		if candidate.doc != nil {
			count++
			if candidateID != id && (oldestID == "" || candidate.used < s.files[oldestID].used) {
				oldestID = candidateID
			}
		}
	}
	if count > cachedDocuments && oldestID != "" {
		evicted := *s.files[oldestID]
		evicted.doc = nil
		s.files[oldestID] = &evicted
	}
	return e, f, nil
}

type listSnapshot struct {
	key    string
	rows   []Summary
	issues []Issue
}

type matchSnapshot struct {
	key     string
	matches []Match
}

type pageCursor struct {
	Key    string `json:"key"`
	Offset int    `json:"offset"`
}

func cursor(key string, offset int) string {
	data, _ := json.Marshal(pageCursor{key, offset})
	return base64.RawURLEncoding.EncodeToString(data)
}
func parseCursor(value, key string, length int) (int, error) {
	if value == "" {
		return 0, nil
	}
	data, err := base64.RawURLEncoding.DecodeString(value)
	var c pageCursor
	if err != nil || json.Unmarshal(data, &c) != nil || c.Key != key || c.Offset < 0 || c.Offset >= length {
		return 0, msg.PaginationExpired.Err()
	}
	return c.Offset, nil
}
func key(parts ...string) string {
	return fmt.Sprintf("%x", sha256.Sum256([]byte(strings.Join(parts, "\x00"))))
}

func localDate(value string) string {
	t, err := time.Parse(time.RFC3339Nano, value)
	if err != nil {
		return ""
	}
	return t.In(time.Local).Format("2006-01-02")
}
func newer(a, b string) bool {
	at, _ := time.Parse(time.RFC3339Nano, a)
	bt, _ := time.Parse(time.RFC3339Nano, b)
	return at.After(bt)
}

func (s *Service) List(query ListQuery) (ListPage, error) {
	ctx, done := s.beginRequest("list", query.RequestID)
	defer done()
	return s.list(ctx, query, nil)
}

func (s *Service) list(ctx context.Context, query ListQuery, report *Insights) (ListPage, error) {
	page := ListPage{Sessions: []Summary{}, Projects: []string{}, Dates: []string{}, Issues: []Issue{}, Source: s.root}
	if err := ctx.Err(); err != nil {
		return page, err
	}
	rootInfo, err := os.Lstat(s.root)
	if os.IsNotExist(err) {
		page.Missing = true
		s.mu.Lock()
		s.files = map[string]*entry{}
		s.listCache = nil
		s.matchCache = nil
		s.mu.Unlock()
		return page, nil
	}
	if err != nil {
		return page, msg.ReadDirectory.Err(err)
	}
	if rootInfo.Mode()&os.ModeSymlink != 0 || !rootInfo.IsDir() {
		return page, msg.SessionDirectoryType.Err()
	}
	seen := map[string]bool{}
	projects := map[string]bool{}
	dates := map[string]bool{}
	candidates := []*entry{}
	revisions := []string{}
	search := strings.TrimSpace(query.Search)
	type source struct {
		path  string
		info  fs.FileInfo
		entry *entry
		err   error
	}
	var files []source
	err = filepath.WalkDir(s.root, func(path string, d fs.DirEntry, walkErr error) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		if walkErr != nil {
			if path == s.root {
				return msg.ReadDirectory.Err(walkErr)
			}
			page.Issues = append(page.Issues, Issue{File: s.label(path), Message: msg.ReadFailed.Text() + walkErr.Error()})
			return nil
		}
		if d.Type()&os.ModeSymlink != 0 {
			page.Issues = append(page.Issues, Issue{File: s.label(path), Message: msg.ScanLink.Text()})
			return nil
		}
		if d.IsDir() {
			return nil
		}
		if strings.HasSuffix(d.Name(), ".jsonl.zst") {
			page.Issues = append(page.Issues, Issue{File: s.label(path), Message: msg.CompressedSession.Text()})
			return nil
		}
		if !strings.HasSuffix(d.Name(), ".jsonl") {
			return nil
		}
		info, statErr := d.Info()
		if statErr != nil {
			page.Issues = append(page.Issues, Issue{File: s.label(path), Message: statErr.Error()})
			return nil
		}
		id := fmt.Sprintf("%x", sha256.Sum256([]byte(s.label(path))))
		seen[id] = true
		s.mu.Lock()
		existing := s.files[id]
		s.mu.Unlock()
		if existing != nil && (existing.preview || !sameVersion(existing.info, info) || report != nil && existing.stats == nil) {
			existing = nil
		}
		files = append(files, source{path: path, info: info, entry: existing})
		return nil
	})
	if err != nil {
		return page, err
	}
	if query.Preview && len(files) > listPageSize && query.Cursor == "" && search == "" && query.Project == "" && query.Date == "" && query.Model == "" {
		sort.Slice(files, func(i, j int) bool { return files[i].info.ModTime().After(files[j].info.ModTime()) })
		files = files[:listPageSize]
		page.Partial = true
	}
	var next atomic.Int64
	var wg sync.WaitGroup
	for range min(len(files), 4, runtime.GOMAXPROCS(0)) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for ctx.Err() == nil {
				i := int(next.Add(1)) - 1
				if i >= len(files) {
					return
				}
				src := &files[i]
				if src.entry != nil {
					continue
				}
				var f *os.File
				src.entry, f, src.err = s.load(ctx, src.path, false, page.Partial, report != nil)
				if f != nil {
					f.Close()
				}
			}
		}()
	}
	wg.Wait()
	if err := ctx.Err(); err != nil {
		return page, err
	}
	page.Models = []string{}
	for _, src := range files {
		if src.err != nil {
			page.Issues = append(page.Issues, Issue{File: s.label(src.path), Message: src.err.Error()})
			continue
		}
		e := src.entry
		revisions = append(revisions, e.summary.ID+e.revision)
		if len(e.issues) > 0 {
			page.Issues = append(page.Issues, e.issues[0])
		}
		if report != nil {
			report.Sessions = append(report.Sessions, *e.stats)
			continue
		}
		for _, model := range e.summary.Models {
			if !contains(page.Models, model) {
				page.Models = append(page.Models, model)
			}
		}
		if query.Model != "" && !contains(e.summary.Models, query.Model) {
			continue
		}
		if query.Agents == "main" && e.summary.Subagent || query.Agents == "sub" && !e.summary.Subagent {
			continue
		}
		if e.summary.Project != "" {
			projects[e.summary.Project] = true
		}
		if date := localDate(e.summary.UpdatedAt); date != "" {
			dates[date] = true
		}
		if query.Project != "" && query.Project != e.summary.Project {
			continue
		}
		if query.Date != "" && query.Date != localDate(e.summary.UpdatedAt) {
			continue
		}
		candidates = append(candidates, e)
	}
	sort.Strings(page.Models)
	if err := ctx.Err(); err != nil {
		return page, err
	}
	s.mu.Lock()
	for id := range s.files {
		if !seen[id] {
			delete(s.files, id)
		}
	}
	s.mu.Unlock()
	if report != nil {
		return page, nil
	}
	for project := range projects {
		page.Projects = append(page.Projects, project)
	}
	sort.Strings(page.Projects)
	for date := range dates {
		page.Dates = append(page.Dates, date)
	}
	sort.Sort(sort.Reverse(sort.StringSlice(page.Dates)))
	sort.Strings(revisions)
	pageKey := key(query.Search, query.Scope, query.Model, query.Agents, strconv.FormatBool(page.Partial), query.Project, query.Date, strings.Join(revisions, ","))
	sort.Slice(candidates, func(i, j int) bool {
		a, b := candidates[i].summary, candidates[j].summary
		if a.UpdatedAt == b.UpdatedAt {
			return a.ID < b.ID
		}
		return newer(a.UpdatedAt, b.UpdatedAt)
	})
	if query.Scope == "content" && search != "" {
		start, err := parseCursor(query.Cursor, pageKey, len(candidates))
		if err != nil {
			return page, err
		}
		deadline := time.Now().Add(180 * time.Millisecond)
		for i := start; i < len(candidates); i++ {
			e := candidates[i]
			d, err := s.searchFile(ctx, e, search)
			if ctx.Err() != nil {
				return page, ctx.Err()
			}
			if err != nil {
				page.Issues = append(page.Issues, Issue{File: s.label(e.path), Message: err.Error()})
			} else if len(d.matches) > 0 {
				row, m := e.summary, d.matches[0]
				row.Snippet, row.MatchEventID, row.MatchTextOffset = m.Snippet, m.EventID, m.TextOffset
				page.Sessions = append(page.Sessions, row)
			}
			firstHit := query.Cursor == "" && len(page.Sessions) > 0
			if (firstHit || time.Now().After(deadline) || len(page.Sessions) == listPageSize) && i+1 < len(candidates) {
				page.NextCursor = cursor(pageKey, i+1)
				break
			}
		}
		return page, nil
	}
	s.mu.Lock()
	cached := s.listCache
	s.mu.Unlock()
	if cached == nil || cached.key != pageKey {
		cached = &listSnapshot{key: pageKey, rows: []Summary{}, issues: []Issue{}}
		for _, e := range candidates {
			if err := ctx.Err(); err != nil {
				return page, err
			}
			summary := e.summary
			if search != "" {
				metadata := summary.Title + "\n" + summary.Project + "\n" + summary.CodexID
				matched := strings.Contains(strings.ToLower(metadata), strings.ToLower(search))
				if matched {
					summary.Snippet = excerpt(metadata, search, 180)
				}
				if query.Scope == "metadata" {
					if matched {
						cached.rows = append(cached.rows, summary)
					}
					continue
				}
				d, searchErr := s.searchFile(ctx, e, search)
				if searchErr != nil {
					if err := ctx.Err(); err != nil {
						return page, err
					}
					cached.issues = append(cached.issues, Issue{File: s.label(e.path), Message: searchErr.Error()})
					continue
				}
				if len(d.matches) > 0 {
					matched = true
					match := d.matches[0]
					summary.Snippet = match.Snippet
					summary.MatchEventID = match.EventID
					summary.MatchTextOffset = match.TextOffset
				}
				if !matched {
					continue
				}
			}
			cached.rows = append(cached.rows, summary)
		}
		s.mu.Lock()
		if ctx.Err() == nil && len(cached.issues) == 0 {
			s.listCache = cached
		}
		s.mu.Unlock()
	}
	if err := ctx.Err(); err != nil {
		return page, err
	}
	page.Issues = append(page.Issues, cached.issues...)
	rows := cached.rows
	start, err := parseCursor(query.Cursor, pageKey, len(rows))
	if err != nil {
		return page, err
	}
	end := min(start+listPageSize, len(rows))
	page.Sessions = rows[start:end]
	if end < len(rows) {
		page.NextCursor = cursor(pageKey, end)
	}
	return page, nil
}

func (s *Service) session(ctx context.Context, id string, needDocument bool) (*entry, *os.File, error) {
	s.mu.Lock()
	e := s.files[id]
	s.mu.Unlock()
	if e == nil {
		return nil, nil, msg.SessionMissing.Err()
	}
	return s.load(ctx, e.path, needDocument, false, false)
}
func filtered(event Event, filter string) bool {
	switch filter {
	case "chat":
		return event.Kind == "user" || event.Kind == "assistant"
	case "error":
		return event.Status == "error"
	case "changes":
		return len(event.Changes) > 0
	default:
		return true
	}
}

func (s *Service) Read(query ReadQuery) (ReadPage, error) {
	ctx, done := s.beginRequest("detail", query.RequestID)
	defer done()
	page := ReadPage{Events: []Event{}, Turns: []Turn{}, Issues: []Issue{}}
	if query.Filter != "" && query.Filter != "all" && query.Filter != "chat" && query.Filter != "error" && query.Filter != "changes" && query.Filter != "process" && query.Filter != "trace" {
		return page, msg.UnknownFilter.Err()
	}
	e, f, err := s.session(ctx, query.ID, true)
	if err != nil {
		return page, err
	}
	defer f.Close()
	page.Session = e.summary
	page.Revision = e.revision
	page.Turns = e.doc.turns
	page.Issues = e.issues
	indices := []int{}
	for i, event := range e.doc.events {
		if query.Turn > 0 && event.Turn != query.Turn {
			continue
		}
		if query.Filter == "process" {
			if event.Turn > 0 && event.Turn <= len(page.Turns) && inProcess(event.Event, page.Turns[event.Turn-1]) {
				indices = append(indices, i)
			}
			continue
		}
		if query.Filter == "chat" && query.Lazy {
			if event.Turn > 0 && event.Turn <= len(page.Turns) && page.Turns[event.Turn-1].Final && event.Phase == "commentary" {
				continue
			}
			if event.Action == "turn_aborted" {
				indices = append(indices, i)
				continue
			}
		}
		if filtered(event.Event, query.Filter) {
			indices = append(indices, i)
		}
	}
	pageKey := key(query.ID, e.revision, query.Filter, strconv.Itoa(query.Turn), strconv.FormatBool(query.Lazy))
	start, err := parseCursor(query.Cursor, pageKey, len(indices))
	if err != nil {
		return page, err
	}
	if query.EventID != "" {
		found := false
		for i, index := range indices {
			if e.doc.events[index].ID == query.EventID {
				start = i
				found = true
				break
			}
		}
		if !found {
			return page, msg.EventUnavailable.Err()
		}
	}
	end := min(start+eventPageSize, len(indices))
	if query.Filter == "trace" {
		end = min(start+128, len(indices))
	}
	for _, index := range indices[start:end] {
		if err := ctx.Err(); err != nil {
			return page, err
		}
		event := e.doc.events[index]
		if query.Filter == "trace" || (query.Lazy && event.Kind != "user" && event.Kind != "assistant" && event.ID != query.EventID && event.Action != "turn_aborted") {
			event.Deferred = true
			page.Events = append(page.Events, event.Event)
			continue
		}
		text, err := eventText(f, event)
		if err != nil {
			return page, err
		}
		event.Text, event.TextCursor = chunk(text, 0)
		page.Events = append(page.Events, event.Event)
	}
	if end < len(indices) {
		page.NextCursor = cursor(pageKey, end)
	}
	return page, s.unchanged(e, f)
}

func chunk(text string, offset int) (string, int) {
	runes := []rune(text)
	end := min(offset+textChunkRunes, len(runes))
	if end < len(runes) {
		return string(runes[offset:end]), end
	}
	return string(runes[offset:end]), 0
}
func (s *Service) unchanged(e *entry, f *os.File) error {
	info, err := f.Stat()
	if err != nil {
		return err
	}
	if !sameVersion(e.info, info) {
		return msg.SessionChanged.Err()
	}
	return nil
}

func (s *Service) Find(query MatchQuery) (MatchPage, error) {
	ctx, done := s.beginRequest("find", query.RequestID)
	defer done()
	page := MatchPage{Matches: []Match{}, Issues: []Issue{}}
	e, f, err := s.session(ctx, query.ID, false)
	if err != nil {
		return page, err
	}
	defer f.Close()
	page.Issues = e.issues
	search := strings.TrimSpace(query.Search)
	if search == "" {
		return page, nil
	}
	pageKey := key(query.ID, e.revision, search)
	s.mu.Lock()
	cached := s.matchCache
	s.mu.Unlock()
	if cached == nil || cached.key != pageKey {
		d, readErr := readMatches(ctx, f, s.label(e.path), search)
		if readErr != nil {
			return page, readErr
		}
		if err := s.unchanged(e, f); err != nil {
			return page, err
		}
		cached = &matchSnapshot{key: pageKey, matches: d.matches}
		s.mu.Lock()
		if ctx.Err() == nil {
			s.matchCache = cached
		}
		s.mu.Unlock()
	}
	if err := ctx.Err(); err != nil {
		return page, err
	}
	start, err := parseCursor(query.Cursor, pageKey, len(cached.matches))
	if err != nil {
		return page, err
	}
	end := min(start+matchPageSize, len(cached.matches))
	page.Matches = cached.matches[start:end]
	if end < len(cached.matches) {
		page.NextCursor = cursor(pageKey, end)
	}
	return page, s.unchanged(e, f)
}

func (s *Service) ReadText(query TextQuery) (TextPage, error) {
	ctx := s.ctx
	e, f, err := s.session(ctx, query.ID, true)
	if err != nil {
		return TextPage{}, err
	}
	defer f.Close()
	if e.revision != query.Revision {
		return TextPage{}, msg.SessionExpand.Err()
	}
	for _, event := range e.doc.events {
		if event.ID == query.EventID {
			text, err := readEventText(f, event, query.ChangePath)
			if err != nil {
				return TextPage{}, err
			}
			if query.Offset < 0 || query.Offset > len([]rune(text)) {
				return TextPage{}, msg.InvalidOffset.Err()
			}
			value, next := chunk(text, query.Offset)
			return TextPage{Text: value, NextOffset: next}, s.unchanged(e, f)
		}
	}
	return TextPage{}, msg.EventMissing.Err()
}

func (s *Service) searchFile(ctx context.Context, e *entry, search string) (*document, error) {
	f, err := s.secureOpen(e.path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	if err := s.unchanged(e, f); err != nil {
		return nil, err
	}
	d, err := readRollout(ctx, f, s.label(e.path), findListMatch, search)
	if err != nil {
		return nil, err
	}
	return d, s.unchanged(e, f)
}
