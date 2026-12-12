package app

import (
	"codex-deck/internal/sessions"

	msg "codex-deck/internal/message"
)

// Session bindings wait for initialization but do not depend on account loading,
// authentication, automatic-refresh pausing, or deck:state broadcasts.
func (a *App) sessionReader() (*sessions.Service, error) {
	<-a.ready
	if a.sessions == nil {
		return nil, msg.SessionService.Err()
	}
	return a.sessions, nil
}

func (a *App) ListSessions(query sessions.ListQuery) (sessions.ListPage, error) {
	s, err := a.sessionReader()
	if err != nil {
		return sessions.ListPage{}, err
	}
	return s.List(query)
}
func (a *App) SessionInsights(requestID uint64) (sessions.Insights, error) {
	s, err := a.sessionReader()
	if err != nil {
		return sessions.Insights{}, err
	}
	return s.Insights(requestID)
}
func (a *App) ReadSession(query sessions.ReadQuery) (sessions.ReadPage, error) {
	s, err := a.sessionReader()
	if err != nil {
		return sessions.ReadPage{}, err
	}
	return s.Read(query)
}
func (a *App) FindSessionMatches(query sessions.MatchQuery) (sessions.MatchPage, error) {
	s, err := a.sessionReader()
	if err != nil {
		return sessions.MatchPage{}, err
	}
	return s.Find(query)
}
func (a *App) CancelSessionRequest(scope string, requestID uint64) error {
	s, err := a.sessionReader()
	if err != nil {
		return err
	}
	return s.CancelRequest(scope, requestID)
}
func (a *App) ReadSessionText(query sessions.TextQuery) (sessions.TextPage, error) {
	s, err := a.sessionReader()
	if err != nil {
		return sessions.TextPage{}, err
	}
	return s.ReadText(query)
}

func (a *App) PrepareSessionResume(id string) (sessions.ResumePlan, error) {
	s, err := a.sessionReader()
	if err != nil {
		return sessions.ResumePlan{}, err
	}
	return s.PrepareResume(id)
}
