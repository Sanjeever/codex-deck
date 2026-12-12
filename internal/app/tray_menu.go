package app

import (
	"fmt"
	"regexp"
	"strings"
	"time"

	"codex-deck/internal/deck"
	"codex-deck/internal/tray"

	msg "codex-deck/internal/message"
)

var trayEmail = regexp.MustCompile(`[\w.+-]+@[\w.-]+`)

func trayMenu(state deck.State, now time.Time, paused bool, busy, message string) tray.Menu {
	private := func(text string) string {
		if !state.Preferences.Privacy {
			return text
		}
		text = trayEmail.ReplaceAllString(text, "••••@••••")
		for _, account := range state.Accounts {
			if account.Email != "" {
				text = strings.ReplaceAll(text, account.Email, "••••@••••")
			}
			if account.AccountID != "" {
				text = strings.ReplaceAll(text, account.AccountID, "••••••••")
			}
		}
		return text
	}
	threshold := state.Preferences.LowQuotaThreshold
	if threshold == 0 {
		threshold = 10
	}
	quota := func(label string, window *deck.Window) string {
		if window == nil {
			return label + msg.UnknownSuffix.Text()
		}
		text := fmt.Sprintf("%s %.1f%%", label, window.RemainingPercent)
		if window.RemainingPercent <= float64(threshold) {
			text += msg.Low.Text()
		}
		return text
	}
	usage := func(value *deck.Usage) string {
		if value == nil {
			return msg.UnknownQuota.Text()
		}
		text := quota("5H", value.FiveHour) + " · " + quota("Weekly", value.Weekly)
		stale := now.Sub(value.QueriedAt) >= 5*time.Minute
		for _, window := range []*deck.Window{value.FiveHour, value.Weekly} {
			if window != nil && window.ResetAt != nil && !window.ResetAt.After(now) && value.QueriedAt.Before(*window.ResetAt) {
				stale = true
			}
		}
		if stale {
			text = msg.Stale.Text() + text
		}
		return text
	}
	menu := tray.Menu{
		RefreshLabel: msg.RefreshCurrent.Text(), SwitchLabel: msg.SwitchAccount.Text(),
		ShowLabel: msg.ShowWindow.Text(), QuitLabel: msg.Quit.Text(),
		Current: msg.NoCurrent.Text(), Quota: usage(nil), Updated: msg.NeverChecked.Text(), Accounts: []tray.Account{},
	}
	for _, account := range state.Accounts {
		name := account.Alias
		if name == "" {
			if state.Preferences.Privacy {
				name = msg.Account.Text() + account.ID[:min(8, len(account.ID))]
			} else if account.Email != "" {
				name = account.Email
			} else {
				name = account.AccountID
			}
		}
		name = private(name)
		title := name + " · " + usage(account.Usage)
		if account.AuthError != "" {
			title = name + msg.ReloginSuffix.Text()
		}
		menu.Accounts = append(menu.Accounts, tray.Account{ID: account.ID, Title: title, Current: account.Current, Enabled: !paused && busy == "" && !account.Current && account.AuthError == ""})
		if account.Current {
			menu.Current = msg.Current.Text() + name
			menu.Quota = usage(account.Usage)
			menu.RefreshEnabled = !paused && busy == "" && account.AuthError == ""
			if account.Usage != nil {
				menu.Updated = msg.UpdatedAt.Text() + account.Usage.QueriedAt.Local().Format("01-02 15:04:05")
			}
			if account.AuthError != "" {
				menu.Status = msg.SignInAgain.Text()
			} else if account.UsageError != "" {
				menu.Status = msg.UsageFailed.Text() + private(account.UsageError)
			}
		}
	}
	if state.CLIError != "" {
		menu.Status = msg.CLISyncPrefix.Text() + private(state.CLIError)
		menu.RefreshEnabled = false
	}
	if message != "" {
		menu.Status = private(msg.LocalizeSaved(message, msg.RestartCLI, msg.RestartDaemon, msg.ConfirmInWindow))
	}
	if busy != "" {
		menu.Status = busy
	} else if paused {
		menu.Status = msg.WindowBusy.Text()
	}
	return menu
}
