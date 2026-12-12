package tray

import (
	"fmt"
	"os"
	"slices"

	"github.com/energye/systray"
	"github.com/godbus/dbus/v5"

	msg "codex-deck/internal/message"
)

func Start(icon []byte, actions Actions) (*Controller, error) {
	conn, err := dbus.ConnectSessionBus()
	if err != nil {
		return nil, msg.DesktopConnection.Err(err)
	}
	defer conn.Close()
	watcher := conn.Object("org.kde.StatusNotifierWatcher", "/StatusNotifierWatcher")
	value, err := watcher.GetProperty("org.kde.StatusNotifierWatcher.IsStatusNotifierHostRegistered")
	if err != nil {
		return nil, msg.UnsupportedTray.Err(err)
	}
	var available bool
	if err := value.Store(&available); err != nil {
		return nil, err
	}
	if !available {
		return nil, msg.MissingTrayHost.Err()
	}
	// 提前设置图标和菜单，避免注册时导出空内容。
	update := configure(icon, actions)
	start, stop := systray.RunWithExternalLoop(nil, nil)
	start()
	name := fmt.Sprintf("org.kde.StatusNotifierItem-%d-1", os.Getpid())
	var owner string
	err = conn.BusObject().Call("org.freedesktop.DBus.GetNameOwner", 0, name).Store(&owner)
	if err == nil {
		value, err = watcher.GetProperty("org.kde.StatusNotifierWatcher.RegisteredStatusNotifierItems")
	}
	var items []string
	if err == nil {
		err = value.Store(&items)
	}
	if err == nil && !slices.Contains(items, owner+"/StatusNotifierItem") {
		err = msg.TrayIcon.Err()
	}
	if err != nil {
		stop()
		return nil, msg.RegisterTray.Err(err)
	}
	return &Controller{Update: update, Stop: stop}, nil
}
