package app

import (
	"context"
	systemruntime "runtime"

	"codex-deck/internal/autostart"
	"codex-deck/internal/deck"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/runtime"

	msg "codex-deck/internal/message"
)

func (a *App) activate(data options.SecondInstanceData) {
	if autostart.IsLaunch(data.Args) {
		return
	}
	<-a.ready
	a.showWindow()
}

func (a *App) showWindow() {
	if systemruntime.GOOS == "darwin" {
		runtime.WindowUnminimise(a.ctx)
		runtime.Show(a.ctx)
	} else {
		runtime.WindowShow(a.ctx)
	}
}

func (a *App) quit() {
	a.desktopMu.Lock()
	a.quitting = true
	a.desktopMu.Unlock()
	runtime.Quit(a.ctx)
}

func (a *App) domReady(ctx context.Context) {
	s, err := a.backend()
	if a.startHidden {
		if prepareErr := prepareHiddenWindow(ctx); prepareErr != nil {
			runtime.Show(ctx)
			if s != nil {
				s.SetDesktopError(msg.HiddenStartup.Err(prepareErr))
			}
		}
	}
	if err != nil {
		if a.startHidden {
			a.showWindow()
		}
		return
	}
	stop, trayErr := a.startTray()
	a.desktopMu.Lock()
	a.stopTray, a.trayReady = stop, trayErr == nil
	a.desktopMu.Unlock()
	if trayErr != nil {
		s.SetDesktopError(msg.TrayUnavailable.Err(trayErr))
		if a.startHidden {
			a.showWindow()
		}
	}
	s.StartAutomatic()
	a.startUpdateChecks()
	if s.GetState().Preferences.LowQuotaNotify {
		if err := a.initialiseNotifications(); err != nil {
			s.SetDesktopError(err)
		}
	}
	window := s.WindowState()
	if window == nil {
		return
	}
	screens, err := runtime.ScreenGetAll(ctx)
	if err != nil {
		s.SetDesktopError(msg.RestoreWindow.Err(err))
		return
	}
	width, height, x, y := window.Width, window.Height, window.X, window.Y
	for _, screen := range screens {
		if !screen.IsCurrent {
			continue
		}
		width = min(width, screen.Size.Width)
		height = min(height, screen.Size.Height)
		x = max(0, min(x, screen.Size.Width-width))
		y = max(0, min(y, screen.Size.Height-height))
		break
	}
	runtime.WindowSetSize(ctx, width, height)
	runtime.WindowSetPosition(ctx, x, y)
}

func (a *App) beforeClose(ctx context.Context) bool {
	a.desktopMu.Lock()
	installing := a.updateInstalling
	a.desktopMu.Unlock()
	if installing {
		return false
	}
	s, err := a.backend()
	if err != nil {
		return false
	}
	if runtime.WindowIsNormal(ctx) {
		width, height := runtime.WindowGetSize(ctx)
		x, y := runtime.WindowGetPosition(ctx)
		if err := s.SaveWindow(deck.WindowState{Width: width, Height: height, X: x, Y: y}); err != nil {
			s.SetDesktopError(msg.SaveWindow.Err(err))
			a.desktopMu.Lock()
			a.quitting = false
			a.desktopMu.Unlock()
			return true
		}
	}
	a.desktopMu.Lock()
	hide := a.trayReady && !a.quitting
	a.desktopMu.Unlock()
	if hide {
		runtime.Hide(ctx)
	}
	return hide
}

func (a *App) initialiseNotifications() error {
	a.notificationMu.Lock()
	defer a.notificationMu.Unlock()
	if a.notificationsReady {
		return nil
	}
	if !runtime.IsNotificationAvailable(a.ctx) {
		return msg.NotificationUnavailable.Err()
	}
	if err := runtime.InitializeNotifications(a.ctx); err != nil {
		return msg.InitNotifications.Err(err)
	}
	a.notificationsReady = true
	return nil
}
func (a *App) notifyLowQuota(body string) error {
	if err := a.initialiseNotifications(); err != nil {
		return err
	}
	return runtime.SendNotification(a.ctx, runtime.NotificationOptions{ID: "codex-deck-low-quota", Title: "Codex Deck", Body: body})
}
