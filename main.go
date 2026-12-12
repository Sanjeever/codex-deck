package main

import (
	"log"

	"codex-deck/internal/app"
)

func main() {
	if err := app.Run(assets, trayIcons, currentBuild()); err != nil {
		log.Fatal(err)
	}
}
