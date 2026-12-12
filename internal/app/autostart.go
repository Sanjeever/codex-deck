package app

import (
	"codex-deck/internal/autostart"

	msg "codex-deck/internal/message"
)

func (a *App) GetAutoStart() (bool, error) {
	a.autoStartMu.Lock()
	defer a.autoStartMu.Unlock()
	m, err := autostart.New()
	if err != nil {
		return false, err
	}
	enabled, err := m.Enabled()
	if err != nil {
		return false, msg.ReadStartup.Err(err)
	}
	return enabled, nil
}

func (a *App) SetAutoStart(enabled bool) (bool, error) {
	a.autoStartMu.Lock()
	defer a.autoStartMu.Unlock()
	m, err := autostart.New()
	if err != nil {
		return false, err
	}
	if err := m.Set(enabled); err != nil {
		return false, msg.SaveStartup.Err(err)
	}
	return m.Enabled()
}
