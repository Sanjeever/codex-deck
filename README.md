# Codex Deck

English · [简体中文](README.zh-CN.md)

Codex Deck is a desktop app for switching ChatGPT accounts in Codex CLI, tracking usage limits and reset credits, and reading local sessions. It uses Go, Wails, React and shadcn/ui.

![Accounts, remaining quota and the account menu](docs/screenshots/accounts.png)

## Features

- Sign in through your browser, renew a login or import and export a single account as `auth.json`.
- See which account the CLI uses. Add aliases, search, sort and switch file credentials.
- Track five-hour and weekly limits, reset times and cached usage. Get notified when quota runs low.
- Inspect reset credits, confirm redemption and retry the original request if the outcome is uncertain.
- Back up to WebDAV and restore a historical snapshot from a specific device.
- Hide identities, switch accounts from the tray and optionally start at login.
- Choose the language and appearance in **Settings → General**. Both follow the system by default.
- Check for releases and review the notes before installing an update.
- Configure and test HTTP and HTTPS proxies for Deck and the CLI.
- Filter local sessions by project, date, model or agent. Search full text, read by turn, inspect recorded changes and copy resume commands.
- Compare upcoming quota resets on a timeline. Explore a session with a turn map, file history and a waterfall with event replay.
- Explore local activity by date, project or model in **Insights**. Open related sessions and trace recorded subagent connections.

![Session list and a conversation grouped by turn](docs/screenshots/sessions.png)

## Install and use

Download the archive for your platform from [GitHub Releases](https://github.com/Sanjeever/codex-deck/releases), extract it and run the app. macOS archives contain an app bundle. Windows and Linux archives contain an executable. See [Development and releases](docs/development.md) for platform requirements.

Switch between **Accounts**, **Sessions** and **Insights** in the title bar. Add an account to check its quota. Sessions and [Insights](docs/usage.md#insights) use local records and work without signing in. Closing the window keeps Deck running in the tray. Choose **Quit** there to exit. If the tray is unavailable, Deck shows the error and closing the window quits the app.

**Configuration files, backups and exported credentials contain plaintext secrets.** Keep them private. See the [user guide](docs/usage.md) for storage locations and account operations.

This README describes the current source tree. Check the tag and release notes for the features in a particular download.

## Development

Follow the [setup instructions](docs/development.md), then run the desktop app from the repository root.

```sh
pnpm dev
```

To install frontend dependencies, build the app and run the full checks, use

```sh
pnpm --dir frontend install --frozen-lockfile
pnpm build
pnpm verify
```

See the development guide for Linux build tags, packaging, verification and releases. Vite alone runs without the Go backend.

## Project layout

| Path | Responsibility |
| --- | --- |
| `main.go`, `assets.go` | Entry point, embedded assets and build metadata |
| `internal/app` | Wails bindings, window lifecycle and desktop integration |
| `internal/message` | Locale selection and messages shared by Go and the frontend |
| `internal/deck` | Accounts, credentials, quota, persistence and WebDAV |
| `internal/sessions` | Read-only session parsing, search and pagination |
| `internal/autostart`, `internal/tray`, `internal/update`, `internal/network` | Login items, tray, updates and proxy routing |
| `frontend/src` | Application state, workspaces, dialogs, translations and bridge types |
| `build`, `scripts`, `.github/workflows` | Packaging assets, automation and releases |

## Documentation

- [User guide](docs/usage.md) covers setup, workflows and compatibility limits.
- [Architecture and behavior](docs/architecture.md) explains design decisions and subsystem boundaries.
- [Development and releases](docs/development.md) covers toolchains, builds, checks and publishing.
- [AGENTS.md](AGENTS.md) defines the repository conventions for coding agents.
