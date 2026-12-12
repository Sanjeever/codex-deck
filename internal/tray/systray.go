//go:build windows || linux

package tray

import (
	msg "codex-deck/internal/message"
	"github.com/energye/systray"
)

func configure(icon []byte, actions Actions) func(Menu) {
	systray.SetIcon(icon)
	systray.SetTitle("Codex Deck")
	systray.SetTooltip("Codex Deck")
	systray.SetOnClick(func(systray.IMenu) { go actions.Show() })
	current := systray.AddMenuItem(msg.NoCurrent.Text(), "")
	quota := systray.AddMenuItem(msg.UnknownQuota.Text(), "")
	updated := systray.AddMenuItem(msg.NeverChecked.Text(), "")
	status := systray.AddMenuItem("", "")
	for _, item := range []*systray.MenuItem{current, quota, updated, status} {
		item.Disable()
	}
	status.Hide()
	refresh := systray.AddMenuItem(msg.RefreshCurrent.Text(), "")
	refresh.Disable()
	refresh.Click(func() { go actions.Refresh() })
	switchMenu := systray.AddMenuItem(msg.SwitchAccount.Text(), "")
	switchMenu.Disable()
	show := systray.AddMenuItem(msg.ShowWindow.Text(), "")
	show.Click(func() { go actions.Show() })
	quit := systray.AddMenuItem(msg.Quit.Text(), "")
	quit.Click(func() { go actions.Quit() })
	accounts := map[string]*systray.MenuItem{}
	return func(menu Menu) {
		refresh.SetTitle(menu.RefreshLabel)
		switchMenu.SetTitle(menu.SwitchLabel)
		show.SetTitle(menu.ShowLabel)
		quit.SetTitle(menu.QuitLabel)
		current.SetTitle(menu.Current)
		quota.SetTitle(menu.Quota)
		updated.SetTitle(menu.Updated)
		status.SetTitle(menu.Status)
		if menu.Status == "" {
			status.Hide()
		} else {
			status.Show()
		}
		if menu.RefreshEnabled {
			refresh.Enable()
		} else {
			refresh.Disable()
		}
		for _, item := range accounts {
			item.Hide()
		}
		for _, account := range menu.Accounts {
			item := accounts[account.ID]
			if item == nil {
				item = switchMenu.AddSubMenuItemCheckbox(account.Title, "", account.Current)
				id := account.ID
				item.Click(func() { go actions.Switch(id) })
				accounts[id] = item
			}
			item.SetTitle(account.Title)
			if account.Current {
				item.Check()
			} else {
				item.Uncheck()
			}
			if account.Enabled {
				item.Enable()
			} else {
				item.Disable()
			}
			item.Show()
		}
		if len(menu.Accounts) > 0 {
			switchMenu.Enable()
		} else {
			switchMenu.Disable()
		}
	}
}
