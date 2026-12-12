# Development and releases

English · [简体中文](development.zh-CN.md)

Use these commands from the repository root. Configuration files define the exact tools and flags. See [Architecture and behavior](architecture.md) for design constraints.

## Toolchain and setup

| Concern | Source |
| --- | --- |
| Go version and modules | [go.mod](../go.mod), [go.sum](../go.sum) |
| Frontend dependencies and scripts | [Frontend package](../frontend/package.json), [lockfile](../frontend/pnpm-lock.yaml) |
| pnpm version, checks and platforms | [Root package](../package.json), [CI](../.github/workflows/ci.yml) |
| Release Node version, targets and system dependencies | [Release workflow](../.github/workflows/release.yml) |
| Desktop commands and Wails CLI | [Root package](../package.json), [Wails runner](../scripts/wails.mjs), [Wails configuration](../wails.json) |
| Version synchronization and embedding | [Version script](../scripts/version.mjs), [embedded assets](../assets.go) |

Install Go, Node.js, pnpm and the [Wails platform prerequisites](https://wails.io/docs/gettingstarted/installation/). Use the Node version from CI. macOS builds require Xcode Command Line Tools. Linux requires a C toolchain, GTK and matching WebKitGTK libraries. Windows needs WebView2 at runtime. Desktop commands install the Wails CLI matching the Go module into `.tools/`.

```sh
pnpm --dir frontend install --frozen-lockfile
pnpm wails:doctor
```

## Run and build

```sh
pnpm dev
pnpm build
```

Wails installs dependencies and builds the frontend. Find the desktop output in `build/bin`, including the complete app bundle on macOS. Running Vite separately leaves out the Go bindings.

On macOS a Wails post-build hook runs [darwin-icon.sh](../scripts/darwin-icon.sh). It generates standard and Retina ICNS layers from `build/appicon.png` using `sips` and `iconutil`, then renews the ad hoc signature with `codesign`. This avoids incorrect small Finder icons caused by missing standard layers in the built-in encoder. Revisit the hook when the upstream encoder supports those layers. CI performs any Developer ID signing and notarization afterwards.

Root development, build and Go check commands select WebKitGTK 4.1 on Linux. Pass `-tags webkit2_41` when invoking Go directly there.

Local builds have the development flag and cannot install updates. To exercise release behavior explicitly, build with

```sh
pnpm build -ldflags "-X main.releaseBuild=true"
```

This creates a local build. Release CI also embeds the commit ID for diagnosis.

## Verification and isolation

After installing frontend dependencies, select checks appropriate for the change.

```sh
pnpm fmt:check
pnpm lint
pnpm typecheck
pnpm test
pnpm verify
```

`pnpm fmt` writes changes with Oxfmt and gofmt. `pnpm verify` follows CI order for formatting, static analysis, script tests, frontend tests, the type-checked frontend build and Go tests. CI finishes with `pnpm build -s` to package the verified frontend.

The Go entry point embeds built frontend assets. On a clean checkout run `pnpm build:frontend` before running Go checks on the root package directly. Race checks require CGO and a C compiler. Platform build tags still apply.

Keep [frontend translations](../frontend/src/i18n/locales) in sync. Define Go message keys and both translations in [internal/message](../internal/message), which the frontend also imports. `pnpm test:scripts` compares translation keys and interpolation parameters. Go tests check message constant coverage.

Go tests use temporary directories, locally issued tokens and local HTTP servers. Frontend tests use stand-in Wails bindings. Normal desktop startup accesses real user and CLI state. Isolate both the user home directory and `CODEX_HOME` for account, CLI, restore, session and update tests. Never overwrite a user's real configuration. Use synthetic rollout JSONL without real credentials or WebDAV settings.

For focused session checks, run

```sh
go test ./internal/sessions
go test ./internal/app -run TestSessionBindingsIndependentOfAccounts
pnpm --dir frontend test src/sessions/SessionBrowser.test.tsx src/app/App.test.tsx src/app/useKeyboardShortcuts.test.tsx
```

Open Sessions from the title bar. Browser fixtures can exercise layout and races. Verify actual Wails file access separately. See [local sessions](usage.md#local-sessions) for protocol references and supported formats.

The [WebDAV integration test](../internal/deck/webdav_integration_test.go) modifies remote test files. Run it only with explicit authorization and a dedicated empty directory. The test defines the required environment variables. A skip because files already exist does not establish compatibility.

Report compilation, simulated tests and real checks separately. Mocks cannot verify live sign-in or credit redemption. Native builds cannot establish tray availability, notification permissions, system file dialogs or successful upgrades. For documentation-only changes, check links, content and the final diff.

## Versions and release tags

The app version comes from `frontend/package.json`. The bump command checks for nonempty notes before synchronizing the product version in `wails.json`. Missing or blank notes leave both version files untouched. Bump neither commits nor tags. The JSON storage schema has its own independent version.

Write `docs/releases/<version>.md` before bumping. Starting with 1.4.0, put English first, followed by a horizontal rule and Simplified Chinese in the same file. Cover visible changes since the last published tag and any actions required. Omit empty categories. Commit the notes and version files together.

Replace the example version below with the intended stable release. Create `docs/releases/1.0.1.md` first for this example.

```sh
pnpm bump 1.0.1
node scripts/version.mjs check v1.0.1
```

The check compares the tag, both version files and the notes. Run the isolated script tests with `node --test scripts/version.test.mjs`. Review the diff, commit the release and ensure it is on `main`. Create and push a tag only with explicit release authorization.

```sh
git tag -a v1.0.1 -m "Release v1.0.1"
git push origin main
git push origin v1.0.1
```

Tag the verified commit. Preserve published tags and assets. Deliver later changes in a new release. The bump tool accepts stable three-component numeric versions only.

Pushing the tag starts the release workflow. It validates versions and notes, then tests, builds and packages on the target systems. Once all targets succeed, the publish job checks out the tag, creates a draft with all assets and the exact notes file, then publishes it. The in-app updater reads the same GitHub Release body. The workflow defines the matrix, permissions, dependencies and filenames. When changing archives, check [updater selection and extraction](../internal/update).

### macOS signing and notarization

The release workflow reads GitHub secrets. Never put credentials in source control or logs.

| Secret | Purpose |
| --- | --- |
| `MACOS_CERTIFICATE` | Base64-encoded Developer ID p12 |
| `MACOS_CERTIFICATE_PASSWORD` | Certificate password and temporary keychain |
| `MACOS_SIGNING_IDENTITY` | Signing identity |
| `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_PASSWORD` | Notarization credentials |

With the certificate configured, CI signs, notarizes and staples the ticket. Otherwise it logs that it will ship without Developer ID signing and continues. Inspect the branch taken in the logs even when the step succeeds. Test install permissions, OS restrictions and restart on the target system.

## Evidence and references

The [v1.0.0 run](https://github.com/Sanjeever/codex-deck/actions/runs/38344875071) records tests, builds and publication for that tag. Check each subsequent Actions run and Release separately. Service behavior and desktop results apply to the tested version and environment. Consult the user guide for WebDAV observations and recheck the implementation and tests when provider behavior changes.

- [Wails documentation](https://wails.io/docs/introduction/)
- [HeroUI documentation](https://heroui.com/en/docs/react/getting-started)
- [Official Codex source](https://github.com/openai/codex) for authentication, file credentials, backend clients and reset credit protocols
