package main

import (
	"embed"
	"encoding/json"
	"runtime/debug"
	"strings"

	"codex-deck/internal/app"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed build/appicon.png build/tray.ico
var trayIcons embed.FS

//go:embed frontend/package.json
var packageInfo []byte

var buildCommit string
var releaseBuild string

func currentBuild() app.BuildInfo {
	var pkg struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(packageInfo, &pkg); err != nil {
		panic(err)
	}
	commit := buildCommit
	if commit == "" {
		if info, ok := debug.ReadBuildInfo(); ok {
			for _, setting := range info.Settings {
				if setting.Key == "vcs.revision" {
					commit = setting.Value
				}
			}
		}
	}
	return app.BuildInfo{Version: pkg.Version, Commit: strings.TrimSpace(commit), Development: releaseBuild != "true"}
}
