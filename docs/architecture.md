# Architecture and behavior

English · [简体中文](architecture.zh-CN.md)

This document records design decisions, enduring constraints and behavior at subsystem boundaries. Code and tests define fields, defaults and implementation details. When the implementation diverges, investigate and resolve the conflict before revising the design.

## Responsibilities and trust boundaries

Go owns credentials, HTTP requests, persistence and operating system integration. React receives display data and invokes user actions through Wails. Background refresh and notifications must keep working when the window is hidden or the WebView is inactive.

Deck maintains its own account state and exchanges standard CLI credential files. Depending on another manager's storage or invoking `codex`, `app-server` or `curl` to make requests would couple account operations to external processes and obscure network behavior. The update helper is strictly for installation.

Verify authentication and backend protocols against the [official Codex source](https://github.com/openai/codex). Internal endpoints can change. Expose incompatibilities instead of returning synthetic success.

## State and storage

A single plaintext JSON file keeps accounts, caches, UI preferences and notification deduplication together for inspection, migration and complete restore. Use lowercase English `snake_case` keys. The design excludes system credential storage, a database, encryption, extra local backup files and persistent logs. WebDAV snapshots are user-configured history. See the [user guide](usage.md) for locations.

CLI files, login items, explicit credential exports and temporary installation files have separate owners. Startup settings must reflect the actual device registration. Restoring account data cannot manufacture a login item.

Network settings, language and appearance live in the state file but stay out of WebDAV snapshots. Restore retains local values because proxy hosts, ports, credentials and display preferences vary across devices.

The CLI proxy lives exclusively in the active CLI directory's `.env`. Read it on demand. Never load its variables into the Deck process or expose unrelated entries to the frontend. Before writing, check for conflicting proxy edits and modify only HTTP/HTTPS entries in the latest file, preserving comments and unrelated variables. Save and report CLI file changes separately from Deck settings. Backups exclude the file.

Sessions come from the same CLI root's `sessions` directory. They are read-only and independent of the selected account. Keep sessions, full-text results and pagination in memory, outside persistent state, broadcasts and snapshots. Accept only IDs enumerated by the backend. Reject links and paths escaping the directory. Never follow referenced files, execute content or start the CLI.

**Switch and resume** rereads the selected session and validates the resume ID and working directory before using the normal switch flow. The copied command pins the source `CODEX_HOME` and recorded directory. If a shared daemon is detected, the command restarts it and proceeds only on success. Escape for the host shell and let the user execute it. Preserve creator, scope flags and the Codex database. Whether a listed session can resume across accounts depends on the CLI version and configuration.

Serialize writes, replace the destination through a temporary file and clean up temporary files. A failed write cannot commit partial state. Report damaged files without rebuilding them or substituting data. Network failures leave successful local writes intact.

## Accounts and CLI integration

- Deduplicate by stable user and workspace identity. Email alone is insufficient. Reject a mismatched identity when signing in again.
- Use authorization code flow with PKCE and close the callback listener on cancellation. Keep tokens in Go. Send only necessary display data and confirmation IDs to React.
- Adding and importing save to Deck. Confirm deletion and recheck the current CLI identity at commit time. Never delete that account. Deleting another local record leaves authorization and CLI credentials intact and does not switch accounts.
- Derive the current account from actual CLI authentication files. Switching uses file credentials. Require explicit consent to change storage mode and preserve unrelated settings. Resolve paths from the CLI environment. After switching, probe only the shared daemon control socket and prompt for a restart. Deck never manages CLI processes.
- Synchronization reads the CLI without writing it. Adopt different credentials only when both refresh timestamps are valid and the CLI time is strictly newer. Equal or missing times do not establish ordering. Preserve intentional login, import and restore results. For matching tokens keep the later known time and retain any invalid-authentication state. Startup, file watching, queries and exports follow the same rule.
- Write refreshed tokens back only when the credentials used matched the CLI's. Recheck tokens and refresh time before writing. A matching account ID alone is insufficient. If the file changed, preserve it and report that the refreshed credentials were saved in Deck.
- Validate imported identity and required tokens locally. Skip identical credentials without writing or triggering backup. Confirm replacements, preserve record ID, alias and valid caches, reject demonstrably older imports and recheck at commit time. Equal or missing timestamps permit confirmation. Parsing metadata cannot establish server acceptance.
- Export only CLI authentication fields. Require additional confirmation to overwrite the active CLI file and reject Deck's own state file as a destination.
- Persist permanent authentication failures and suspend automatic requests for that account until new credentials or sign-in clear the condition. Treat transient network errors separately.

## Background requests and concurrency

Authentication, usage, reset credits, WebDAV and updates share Go proxy routing. The default route honors environment variables. Direct mode ignores them. Custom mode uses the chosen HTTP/HTTPS proxy. Never read OS proxy settings or PAC files, or silently bypass a failed proxy. The external browser controls its own network.

Validate and persist changes before applying them to new requests. Existing transports must finish in-flight operations, especially token exchanges. Connection tests use the draft route and a token-free HTTPS request without changing the saved route.

The scheduler tracks cache age and reset deadlines even while hidden. Query the server to confirm resets rather than filling the cache locally. Watch the CLI directory for atomic authentication-file replacement and sync locally without requesting usage.

Account operations and dialogs suspend new automatic queries and cancel interruptible usage reads. Complete and persist token exchanges already sent to avoid losing rotated credentials. Never hold the account state lock while waiting on the network. Background pushes preserve dialogs and drafts.

An independent session service enumerates, parses, searches and reads details without account locks, refreshes or scheduler pauses. On entry, preview recent files by modification time, then complete the catalog using recorded timestamps and models. Filter metadata before scanning content. A full-text request returns a confirmed match early and continues by cursor, checking the time budget between files. Avoid persistent watchers and idle scans. Cache summaries, detail indexes and results separately. Invalidate on file identity, size or modification time changes. List searches leave detail indexes intact. Find within a session reuses its match list across pages. Keep file I/O outside the shared cache lock. Cancel obsolete list, detail and find requests independently and cancel everything on shutdown.

Page events and long text into the WebView while searching all readable records. Distinguish unfinished tails from malformed lines. Surface unknown events, size limits and partial failures. See [supported formats](usage.md#file-support-and-limits).

Respect account removal after deletion and restore. Record the actual CLI identity at restore time so pending watcher events cannot immediately reimport a removed account. Explicit refresh, restart and later identity changes follow the user guide.

Identify quota windows by duration and display remaining percentages. Preserve valid caches and timestamps on failure. Distinguish missing values from stale data. Unknown values cannot sort as full quota. One account's failure must not prevent other queries.

Confirm the account and redemption, persist the request ID and reuse it after uncertain outcomes to avoid consuming another credit. Preserve distinct server results and query usage again after redemption.

## WebDAV and restore

Append independent plaintext snapshots in `codex-deck/` below the configured directory. Deck applies no encryption, compression, count limit or pruning. Filenames combine UTC milliseconds, a filename-safe hostname and a short random suffix. Record the backup time and original hostname inside. Each upload identifies its own device, regardless of any previous restore. History prevents devices overwriting each other and permits rollback. A newer upload may contain older data. There is no automatic merge or device synchronization.

Changes to accounts, credentials or portable settings trigger automatic backups. Device-only edits, cache refreshes and backup status changes do not. Serialize uploads and coalesce queued snapshots without blocking edits. Failure preserves local state without automatic retries. Even initial configuration with existing history creates a new snapshot. The UI never overwrites history.

Send `If-None-Match: *` on creation without requiring an ETag. Use the WebDAV library to list metadata newest first. Download credentials only on selection. Accept only IDs from the current listing. Preserve legacy files at their original location and mark absent hostnames as unknown.

Validate the chosen file and preview source, backup time, server modification time and account differences. On confirmation, reread it and compare the raw contents. Reject changes, deletion or read failure. Cancellation or failure leaves local state untouched. Success replaces the managed state, retaining local network, language and appearance settings. Do not merge accounts, write the CLI or re-upload automatically. Earlier uploads, queries and pending confirmations must never overwrite restored state. Historical credentials may have expired.

## Desktop and presentation

The title bar contains workspace navigation. Keep native window controls on macOS and frameless windows on Windows and Linux. Exclude navigation, tools and window controls from drag regions. Route close actions through the desktop lifecycle to preserve tray behavior.

Go resolves system and device language before starting the tray and provides both preference and effective locale to React. Apply changes after a successful write so the window, tray and notifications agree. Application errors can cross Wails as message keys and display parameters. Go and React share bilingual messages. Treat user data and external responses as literal text.

Use one main window with **Accounts**, **Sessions** and **Insights** in the title bar and settings in a dialog. Accounts uses a table with an optional reset timeline. Sessions uses a resizable, collapsible list beside the details, switching between them at narrow widths. Preserve the account controller, subscriptions and drafts across workspace changes. Route search and refresh to the active workspace. Enable add-account shortcuts in Accounts alone.

Insights uses the same read-only enumeration and file identity checks as the session catalog. On demand, [the collector](../internal/sessions/insights.go) groups records by local hour and model without building a full event index for each session. It has an independent cancellation scope. Keep aggregates in memory and out of account state and backups. Use recorded response usage for trends, never sum cumulative thread totals. Connect agents by explicit parent IDs with unique targets. Keep each file's history separate.

One model tool call can trigger several operations. Count calls by tool name and completion events by operation type. Deduplicate each group independently by nonempty ID within each file, counting legacy and current completions with the same ID once. Trends, distributions and related sessions use the selected group. Never add the two groups together.

The waterfall pages through event metadata and loads selected content on demand. Draw intervals from recorded completion times and durations. Missing duration leaves a point. Replay advances the selection and never runs a command or applies a patch.

Use local shadcn/ui components, Radix, Tailwind and bundled Geist fonts. Default to the system appearance and support light and dark overrides. Use neutral surfaces, small radii and brief transitions that respect reduced motion. Avoid decorative backgrounds, marketing copy, unnecessary animation, welcome panels, statistics cards and permanent instructions. Keep labels, progress, errors, empty states and confirmations short. Plans come from authentication or the service and cannot be edited manually.

General, Network, Backup and About share one draft and one save action. Write network, WebDAV and settings preferences together, preserving accounts, privacy and sorting. Apply routes and schedule backups only after success. Handle login items independently and identify partial saves. Neither tab switches nor state pushes replace drafts. Resolve unsaved changes before leaving or opening another confirmation flow.

Privacy affects presentation, including email, workspaces, messages, restore and import/export previews and accessible labels. Routine successes update the view directly. Keep necessary feedback for copying, CLI restarts and redemption outcomes. Show background errors in place without duplicate popups. Show save and connection errors near the action. Never queue transient messages while hidden or erase failed input.

Conversation groups progress under each turn when a final answer exists. Keep progress visible for unfinished turns. Read activity, tool output and recorded patches on demand. Resolve patch paths as keys in the event, never as paths to open. Content matches open Activity. Collapsing content cannot narrow search or hide unknown records and read issues permanently. Mask known identities in titles, projects, snippets, bodies, output and errors before highlighting. Render Markdown without raw HTML, working links or remote resources. Use plain text for partial messages, highlights and tool output. Arbitrary secrets may still appear.

Copy reads all necessary pages and fragments independently, includes read issues and applies current privacy rules before writing. Reject obsolete results. Resume commands use a valid recorded Codex UUID, never the internal file identifier. Derive success and failure only from explicit tool statuses. Preserve unknowns and missing models, dates or turns. Token counts cannot establish quota or cost.

The Go tray uses the account service and works without WebView events. Tray and window operations are mutually exclusive. Pause automatic requests before tray work and respect the window pause state afterwards. Recheck the CLI identity and store at commit time. Bring the window forward to confirm storage changes. Update stale labels locally without queries. Apply privacy rules to menu items and errors. Tray operations and their results live only for the current run.

A single instance prevents concurrent writes. Closing saves window state and hides the window. Explicit quit ends background work. If the tray is unavailable, show the window and error and allow close to exit. Start at login is per user and starts hidden. Manual launches request a visible window.

Table warnings, the low-quota filter and notifications use the same inclusive threshold. Notifications default to off. Check only successful queries for the actual current account and persist deduplication per window. Exclude identity from notifications and never trigger extra queries, account switches or redemption.

## Releases and updates

Keep application version, OS product version, tag and assets consistent. Publish the complete release after every target finishes so clients can find a compatible asset. See [Development and releases](development.md).

Commit `docs/releases/<version>.md` with the version files. Both bump and release checks require nonempty notes. Publish the file verbatim as the GitHub Release body and read it through the existing update API.

Automatic checks run independently of account refresh. Mark settings without interrupting the user. Show target notes by default in the update dialog. Render Markdown and ignore raw HTML. Missing notes do not prevent installation. Require user confirmation and a matching asset from a stable release of this repository. Development builds cannot replace themselves. Downloads are cancellable and failure leaves the app running.

The helper waits for the previous process to exit before replacing and restarting the app. Preserve account data, CLI credentials and the startup path. Attempt rollback on replacement failure and surface errors. Verify actual restart and recovery on the target OS. Spawning a child alone cannot prove startup, signing, installation permissions or runtime compatibility.
