package app

import (
	"io/fs"
	"os"
	"runtime"
	"strconv"

	"codex-deck/internal/autostart"
	msg "codex-deck/internal/message"
	"codex-deck/internal/update"
	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
)

type BuildInfo struct {
	Version     string `json:"version"`
	Commit      string `json:"commit"`
	Development bool   `json:"development"`
}

func Run(assets fs.FS, icons fs.ReadFileFS, build BuildInfo) error {
	msg.SetLanguage("auto")
	if len(os.Args) > 1 && os.Args[1] == "--apply-update" {
		return update.Apply(os.Args[2:])
	}
	app := NewApp()
	app.build = build
	app.icons = icons
	for i := 1; i < len(os.Args); i++ {
		switch os.Args[i] {
		case "--update-cleanup":
			if i+2 >= len(os.Args) {
				return msg.CleanupArgs.Err()
			}
			stage := os.Args[i+1]
			pid, err := strconv.Atoi(os.Args[i+2])
			if err != nil {
				return err
			}
			i += 2
			go func() {
				if err := update.Cleanup(stage, pid); err != nil {
					app.desktopMu.Lock()
					app.updateFailure = err.Error()
					app.desktopMu.Unlock()
				}
			}()
		case "--update-error":
			if i+1 >= len(os.Args) {
				return msg.UpdateErrorArgs.Err()
			}
			app.desktopMu.Lock()
			app.updateFailure = os.Args[i+1]
			app.desktopMu.Unlock()
			i++
		}
	}
	app.startHidden = autostart.IsLaunch(os.Args[1:])
	return wails.Run(&options.App{
		Title: "Codex Deck", Width: 1120, Height: 720, MinWidth: 860, MinHeight: 500,
		Frameless:          runtime.GOOS != "darwin",
		Mac:                &mac.Options{TitleBar: mac.TitleBarHiddenInset()},
		StartHidden:        app.startHidden,
		ErrorFormatter:     msg.FormatError,
		AssetServer:        &assetserver.Options{Assets: assets},
		SingleInstanceLock: &options.SingleInstanceLock{UniqueId: "codex-deck", OnSecondInstanceLaunch: app.activate},
		OnStartup:          app.startup,
		OnDomReady:         app.domReady,
		OnBeforeClose:      app.beforeClose,
		OnShutdown:         app.shutdown,
		Bind:               []interface{}{app},
	})
}
