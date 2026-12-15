# User guide

English · [简体中文](usage.zh-CN.md)

This guide covers the current source tree. Check the corresponding release tag for a packaged build. Code defines the configuration fields and defaults. [Architecture and behavior](architecture.md) explains the design constraints.

## Data and credentials

Deck saves account tokens, cached results, settings and UI state in **`~/.codex-deck.json`**. This plaintext file contains secrets. If Deck cannot load it, the app reports the error and leaves the file intact.

Deck uses `CODEX_HOME` or, if unset, `~/.codex`. Switching accounts writes `auth.json` in that directory. The CLI setting for file credentials is

```toml
cli_auth_credentials_store = "file"
```

If you use another credential store, Deck asks before changing the setting. Restart the CLI after switching. If the shared daemon is running, run `codex app-server daemon restart` as prompted. Restarting the CLI alone leaves the daemon's credentials in memory. Deck leaves the system credential store untouched. See [CLI integration](../internal/deck/cli.go), [data types](../internal/deck/models.go) and [validation](../internal/deck/storage.go) before attempting manual recovery.

## Network proxies

**Settings → Network** has separate controls for Deck and Codex CLI.

### Codex Deck proxy

- **Use environment variables** uses `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY` from the process environment at launch. See [Go's environment rules](https://pkg.go.dev/net/http#ProxyFromEnvironment). Deck does not read OS proxy settings or PAC files.
- **No proxy** connects directly.
- **Custom proxy** accepts an HTTP or HTTPS URL such as `http://127.0.0.1:7897`. Enter the optional username and password separately. SOCKS is unsupported. Deck masks the password and reports connection failures without switching to a direct connection.

**Test connection** tries the draft settings against the GitHub API over HTTPS without account tokens. It leaves the configuration unchanged. Editing the draft clears the result. You may save a valid configuration even if the test fails. Failed tests and saves retain your input and show the cause.

After **Save changes**, new Go requests use the saved route for authentication, usage, reset credits, WebDAV, update checks and downloads. Existing requests finish on their original route. Browser authorization uses your browser's own settings. System settings stay unchanged.

Deck stores proxy credentials in plaintext in the local state file. The network settings stay on this device. Changing them does not trigger a backup and restoring a snapshot preserves them.

### Codex CLI proxy

Opening **Network** first reads `.env` under the active CLI directory, normally `~/.codex/.env`. Each HTTP or HTTPS entry appears separately, including duplicates and variations in case. Credentials in URLs are masked. Launch variables, `ALL_PROXY` and `NO_PROXY` may affect CLI connections even with no entries in this file.

Edit **CLI proxy URL** or choose **Use Deck proxy URL** to copy the custom URL including authentication into the draft. **Save changes** sets both protocols, retains existing key casing, updates duplicates and adds missing keys in lowercase. Deck creates the file if necessary. **Remove proxy** takes effect on save and removes only HTTP and HTTPS proxy entries. Other variables and comments remain intact. Restart Codex CLI yourself to load the changes.

Deck settings, the CLI file and start-at-login registration are saved separately. If one step fails, the dialog identifies what succeeded and keeps the remaining changes for retry. If another program edits the proxy entries, Deck refuses to overwrite them. Choose **Undo CLI changes**, then **Reload**. Unrelated edits are preserved. The CLI proxy lives exclusively in `.env` and stays outside Deck backups.

**Test CLI proxy** connects to the GitHub API using the draft URL without saving it, sending account tokens or changing Deck's route. A successful test establishes reachability to that endpoint only. You can save a valid URL after a failed test.

## Local sessions

![Session list and conversation details](screenshots/sessions.png)

Choose **Sessions** in the title bar. Deck reads `$CODEX_HOME/sessions` or `~/.codex/sessions`. Open the information icon beside the session title to check the directory. An empty directory also shows its path. Drag the divider or use the panel button to hide the list. Opening the workspace for the first time, searching, filtering or refreshing reads the files. Deck keeps the list, details and scroll position when you switch workspaces. Use the refresh icon to see new files. Existing content remains visible during reads. Changing the query or leaving the workspace cancels obsolete requests. Browsing sessions preserves account search, settings drafts and background scheduling and makes no account service requests.

### Browse and search

Large directories first show a preview from recently modified files. The completed list uses the latest recorded time and groups sessions by local date. Main sessions are shown by default. Filter by project, date, model or session type to include subagents. Projects with identical names include a parent directory. Hover for the full path or open the information icon beside the title for the path, recorded models, turns and tool counts. Missing requests and dates have distinct labels. Missing models are omitted.

Typing searches titles, project paths and session IDs. Press Enter or choose **Search full text** to scan readable requests, replies and tool content. Results arrive in batches. Select an excerpt to open its event in **Activity**. Esc clears the search. **Load more sessions** and **Load more events** fetch subsequent pages. Changes to the files invalidate older page cursors.

**Conversation** pairs requests with final answers. Expand a turn’s activity to see progress and tools. Unfinished turns keep their progress visible.

**Changes** groups recorded changes by file across loaded pages. Filter by turn, expand a patch or jump back to its conversation. The patch comes from the session log. Deck never opens the referenced file.

Select **File history by turn** in **Changes** to compare files across turns. Select a cell to view its patches or a column heading to open the corresponding turn. The matrix includes loaded changes, with up to 24 turn columns at a time.

Open **Turn map** beside **Turn** to navigate the entire turn index. Bar height represents activity count. Hover for a preview, failure counts, changes and compaction markers. Select a bar to open the turn or its first loaded search match. When available, the line shows input tokens from the last recorded response with input data in each turn. This is not a context window percentage.

**Waterfall** plots recorded events on a shared time axis. A bar uses a recorded completion time and duration. A point marks a timestamp. Select a row to read its content or open it in **Activity**. Filter by turn or use the slider, play, pause and speed controls. Replay steps through loaded events at a fixed pace, skipping idle time. Use **Load more events** to extend the range.

**Activity** shows the timeline. Choose **Errors** to isolate failures. Consecutive tool calls in one turn collapse into groups with a visible failure count. Expand a group to see names and statuses, then a call to see arguments and linked output. Expanding all tools leaves reasoning summaries, compaction records and unknown events collapsed. Unrecognized tool results have unknown status.

Use the magnifying glass to find text in the whole session. The arrows can jump to unloaded events or a matching section of long output. A `+` after the count indicates more matches. The **Turn** menu also reaches unloaded events. Use **Previous section** and **Next section** to page through long text. At narrow widths, use the back button to return to the list.

From list search, press ↓ to enter the list. Move with ↑ or ↓ and press Enter to load a session. Moving focus alone never loads details. In the find field, Enter and Shift+Enter move between matches without losing focus. Esc closes find and returns focus to its button.

### Copy and resume

Use the copy icon on a request, reply or expanded tool output. For long entries, **Copy excerpt** copies the visible section and **Copy full text** reads from the beginning. Deck waits for every section to succeed before replacing the clipboard.

**Copy turn** reads all requests and replies in that turn. Choose **Copy conversation** in the session menu to copy all readable conversation in the file as Markdown. Both include read issues and respect privacy mode, regardless of filters, pagination or visible excerpts. Switching sessions, leaving the workspace, a read failure or a changed file cancels the copy without leaving partial results.

**Continue → Copy resume command** copies `codex resume <SESSION_ID>` when `session_meta.id` holds a valid Codex UUID. Run it yourself in a terminal with the same `CODEX_HOME`. The CLI handles the working directory. See the [Codex resume command](https://learn.chatgpt.com/docs/developer-commands?surface=cli#codex-resume).

If you reach a usage limit, choose **Continue → Switch and resume** and select another account using cached quota. The current account and accounts requiring sign-in are unavailable. Deck asks before enabling file storage. It checks the session ID, working directory and file before switching. After switching, choose **Copy command to continue** and run it in the indicated shell. The command uses the original directory, session ID and active `CODEX_HOME`. If Deck detects the shared daemon, the command restarts it and resumes only on success. Use Bash or Zsh on macOS/Linux and PowerShell on Windows. The PowerShell command sets the session source as that terminal's `CODEX_HOME`. If copying fails, retry it. The account switch remains in effect.

The CLI may filter sessions by creator even with `codex resume --all`. Deck lists sessions across accounts and resumes by ID. In Codex CLI 0.169.0, enabling `cli_resume_account_check` rejects a different creator. Other versions may differ. Deck preserves ownership and cannot guarantee cross-account resume. See [list filtering](https://github.com/openai/codex/blob/rust-v0.169.0/codex-rs/thread-store/src/local_history_account.rs) and [resume checks](https://github.com/openai/codex/blob/rust-v0.169.0/codex-rs/app-server/src/request_processors/thread_resume_account.rs).

### File support and limits

Deck reads plaintext rollout JSONL in `sessions`, based on [Codex rollout storage](https://github.com/openai/codex/tree/9167a0b2d4a74d44a4d388057d304682e47313c6/codex-rs/rollout) and [protocol types](https://github.com/openai/codex/tree/9167a0b2d4a74d44a4d388057d304682e47313c6/codex-rs/protocol/src) at commit `9167a0b`. Supported records include metadata, turn context, messages, tool calls and results, command status, file changes, image paths, web searches, agent activity and compaction. Session information shows the latest recorded cumulative token count when available. Repeated unknown types share a read issue with a count. Only persisted reasoning summaries are shown. The view covers one file. It does not merge archives, compressed `.jsonl.zst` files, inherited history or linked files. Compressed files and inherited references produce notices.

Missing directories, empty directories, no matches and failed reads have separate states. Retry without losing filters. Partial failures leave readable sessions available and list affected files and positions under **Read issues**. An unfinished last line prompts a refresh and preserves prior content. Malformed complete lines are reported as corrupt. Oversized records are flagged and excluded from display and search. See [reader limits](../internal/sessions/reader.go).

Sessions are read-only. Deck never edits or deletes records, executes recorded actions, interprets `history.jsonl` as a trace or launches Codex. Session and search caches remain in memory and outside WebDAV. Privacy mode masks known identities, but arbitrary source code and secrets may still appear. Formatted messages support Markdown and code copying. Links, HTML and external images are inactive. Highlights, long fragments and tool output use plain text.

## Insights

![Usage trends and related sessions](screenshots/insights.png)

Open **Insights** to scan local session files. The default view shows user requests in main sessions over the last 30 days. Choose a project, model, session source or date range. Switch to **Response tokens** or **Operations**, or choose a year for the activity calendar. Use refresh to pick up new records.

The charts resize to fit one screen. Use the arrows beside each heading to page through projects, models, tools and related sessions independently. The number of rows per page adjusts to the window height.

The **Tools** chart defaults to **By operation** and counts recorded completions such as running commands or editing files. Choose **By tool name** to see **Tool calls** made by the model. If one `exec` call runs three commands, the first view counts three command executions and the second counts one `exec` call. Each view uses its own records. Neither infers missing events from the other.

Select a day, weekday and hour, project, model or tool to explore related sessions. Selecting an operation or tool filters the trend and related sessions to that entry. Switching groups clears the entry selection and keeps the selected day or hour. A request-count range narrows the session list. Search titles and projects in the list and select a result to open it in **Sessions**. The date beside each result is its latest matching day.

Charts use local event times. A session spanning midnight can appear on both days. The token chart sums recorded per-response totals. Older files with cumulative totals alone have no token series. Missing records, incomplete files and unsupported formats can leave gaps. Counts describe local files across accounts and do not measure cost or remaining quota.

Open **Agent tree** beside the project filter to search across recorded families, independently of the chart filters. Deck connects a child to a unique parent when the record supplies its ID. Select a node to open its session.

## Add, sync and switch accounts

![Account list and actions](screenshots/accounts.png)

**Add account** starts a cancellable browser sign-in. Signing in again requires the original user and workspace. A mismatch leaves the record unchanged. API key accounts and FedRAMP workspaces are unsupported.

Deck checks local CLI credentials at startup, on explicit refresh and when the authentication file changes. A new user/workspace pair is added automatically. Existing accounts retain aliases and caches. Different CLI credentials replace stored ones only when both refresh times are known and the CLI's is newer. Identical tokens keep the later known time. The same rules apply before queries and exports. Signing out of the CLI clears **Current** while keeping the account in Deck. Synchronization leaves the CLI untouched.

Browser sign-in updates an existing record directly. After login, import or restore, CLI credentials with equal or missing timestamps cannot overwrite the result. Deck writes refreshed tokens back to the CLI only when the credentials used matched and stayed unchanged during refresh. Otherwise the new tokens stay in Deck until you choose **Switch**.

Search by alias, email or workspace. **Low quota** includes accounts with a fresh window at or below the threshold, excluding expired, unknown and sign-in-required accounts. **Sign in again** lists accounts needing attention. The current account comes first in the standard list. Sort by name, five-hour, weekly or combined quota. Combined sorting uses the lower available percentage. Unknown and stale values follow fresh results. Deck saves the sort order. Filters last for the current run. In privacy mode, accounts without aliases have stable labels, and name search and sorting use visible names. Switch away from the current account before deleting it. The table scrolls under a fixed header.

Choose **Reset timeline** next to the account filter. Switch between **5H** and **Weekly** to order accounts by their next scheduled reset. Drag the slider to highlight resets due by a specific time. Stale, unknown, pending and sign-in-required entries have no marker. Deck confirms resets with the server. Select the timeline icon again to return to the saved list order.

### Import and export auth.json

Choose **Import from auth.json** beside **Add account**. A new identity is added directly. For different credentials on an existing identity, confirm the update to retain the record ID, alias and cache. Identical credentials need no confirmation or backup. A demonstrably older import is rejected. Equal or missing timestamps allow confirmation. Deck checks again when saving. Cancellation, parsing errors and failed saves leave accounts unchanged. Import stores credentials locally without validating them against the service.

Choose **Export auth.json** from a row menu and confirm before choosing the location. The default filename is `auth.json`. The export includes only authentication fields. Deck syncs the current CLI account first without an extra token refresh. Sign in again before exporting an account marked invalid.

**Keep the plaintext file private.** Refresh or revocation may invalidate it. Overwriting the CLI authentication file requires separate confirmation and a CLI restart, including the shared daemon if running. Export cannot change the credential store mode or overwrite Deck's own configuration.

## Quota, refresh and reset credits

The table shows five-hour and weekly quota left. Low values use warning colors and accessible labels. Hover over relative query and reset times for local timestamps. When a reset is due, Deck waits for confirmation. Failed queries retain cached values. Unknown and stale states are distinct. Permanent authentication failures pause automatic queries for that account until sign-in. Network errors leave sign-in status intact.

Expand row or page errors for details and copying. Retry usage or credit queries for that account, or sign in again. The backup error opens **Settings → Backup**. Background errors stay near their source. Successful edits, imports and backups update the view directly. Switching accounts retains the restart reminder. Credit redemption displays the server result. Privacy mode also masks known identities in displayed and copied errors.

The [Go scheduler](../internal/deck/automatic.go) normally checks every five minutes or earlier at a reset. It continues when the window is hidden, minimized or unfocused. Account operations and dialogs pause automatic queries. The refresh icon on Accounts requests an immediate check. Coming online wakes the scheduler. Session browsing, search and refresh leave scheduling active.

Automatic checks avoid immediately reimporting a CLI account removed by deletion or restore in the same run. A new CLI identity can still be detected. Explicit refresh or restart reimports the actual current account.

Check reset credit counts, status and expiry in the account menu. Confirm both the account and the redemption. If the outcome is uncertain, **retry the original request**. Starting a different request risks consuming another credit. The server determines the result and remaining quota.

## WebDAV backup and restore

Under **Settings → Backup**, enter the WebDAV directory URL, username and password, then choose **Save changes**. Deck creates a `codex-deck/` subdirectory even if the URL already ends in that name. Each backup is a separate JSON file named with the UTC time to milliseconds, a hostname and a short random suffix, for example `codex-deck_20261015T083012.123Z_Studio_a1b2c3d4.json`. The file includes the original hostname and backup time.

**Snapshots contain plaintext credentials** and portable app state. Network settings, language and appearance stay local. Manage retention on your WebDAV server. Deck never prunes history or enforces a count limit. Server quotas still apply.

**Back up now** and **Restore backup** use saved settings. Save network and WebDAV changes first. Save or explicitly discard other edits before restoring. Changes to accounts, credentials and portable settings trigger automatic backups. Refreshing usage alone does not. Deck combines queued changes into the latest snapshot. Failures leave local edits intact and allow manual retry. Configuring a destination with existing backups still creates a new file.

Choose **Restore backup** to see the newest files first, with local backup time, source device, remote modification time and size. **Show more** adds 25 entries. **Refresh list** reads the remote directory again. Selecting a file downloads it and previews account differences. Use **Back to list** to change your selection. The original `codex-deck.json` remains available as a legacy backup with an unknown device.

Check the source, times, added accounts and removed accounts before confirming. If the current CLI account would disappear, the preview warns that refreshing or restarting will import it again. Deck downloads the file again and rejects changed, missing or unreadable content. Cancellation and failure leave local data unchanged.

Restoring **replaces** the accounts and settings managed by the backup. Local language, appearance, proxy settings, CLI files and start-at-login registration remain unchanged. Deck does not upload the restored state automatically. The usual CLI synchronization rules apply. Choose the snapshot carefully across devices. The latest upload may have older data or expired credentials. There is no account merge.

At the Jianguoyun root `https://dav.jianguoyun.com/dav/`, Deck also looks in `codex-deck/` for the legacy file. Elsewhere it looks directly in the configured directory for that file. New snapshots use conditional creation and distinct names without relying on ETags. The server must support directory listing. See [backup files](../internal/deck/backup_files.go) and [WebDAV](../internal/deck/webdav.go).

## Desktop settings

Drag blank space in the title bar to move the window. macOS retains its native controls and honors the system double-click action. Windows and Linux place window controls on the right. Double-click blank space to maximize or restore.

The eye toggles privacy, the circular arrows refresh the active workspace and the gear opens settings. Hover for a hint. The session information icon shows metadata, the magnifying glass opens find and overlapping squares copy a message.

**General**, **Network**, **Backup** and **About** share **Save changes**. A dot marks tabs with edits. Switching tabs and receiving updates preserve drafts. Closing, pressing Esc or clicking outside requires confirmation before discarding changes. Validation selects the affected tab. Failed local writes keep the previous configuration. If a later step such as start-at-login registration fails, the dialog identifies saved changes and retries only pending work.

**General → Appearance** offers **System**, **Light** and **Dark**. Saving applies the theme on this device.

**General → Language** defaults to **System default**. Deck follows the system preference order for English and Simplified Chinese and uses English if neither matches. Choose **English** or **简体中文** to override it. Saving updates the interface, tray and future notifications immediately on this device. Conversations, server text and release notes remain in their original language.

### Tray and startup

Launching Deck opens the window and adds a tray or menu bar item. Closing the window keeps background tasks running. Use **Show window** to reopen it or **Quit** to exit. On macOS you can also quit from the application menu or press ⌘+Q. Launching a second instance activates the first. If tray setup fails, the window displays the error and closing it exits.

The tray shows the actual CLI account, remaining quota and query time. Unknown, stale and low values have distinct labels. View all accounts, refresh the current one or switch accounts. Actions that require a new sign-in are disabled. File credentials allow direct switching. Other storage modes open the window for confirmation. Restart the CLI after switching and run `codex app-server daemon restart` if prompted.

Go handles tray operations while the window is hidden. Dialogs and foreground account operations disable tray actions. Tray work blocks conflicting window controls, cancels automatic usage requests and waits for token exchanges to be saved. Failures retain cached values and surface in the tray and window. The next tray operation clears the previous result. Freshness labels update every minute without extra usage queries. Privacy mode applies to tray identities and errors.

Linux requires a StatusNotifier/AppIndicator host. Some GNOME environments need an extension. Desktop and notification support depends on the host.

**Start at login** is off by default. Opening settings reads the current user's actual registration. When enabled, Deck starts hidden at login with background refresh and notifications active. Manual launches still show the window. OS restrictions take precedence and restoring a snapshot leaves registration alone. After moving the app, save once with the option off and again with it on to update the path. See [platform registration](../internal/autostart).

**Low quota notifications** are off by default. Saving the option for the first time requests permission. Choose 5%, 10% (default) or 20% for the threshold. The table and low-quota filter use the threshold even when notifications are off. Successful queries for the current CLI account can trigger one notification per quota window. Notifications never cause extra queries, switches or redemptions. See [notification rules](../internal/deck/notifications.go).

Privacy mode masks email and workspace IDs in messages, previews and accessible names. It leaves credentials and backups intact. Transient feedback does not queue while hidden. Persistent issues remain available for action.

### Shortcuts

| Shortcut | Action |
| --- | --- |
| `⌘/Ctrl + R` | Refresh the active workspace |
| `⌘/Ctrl + ,` | Open settings |
| `⌘/Ctrl + N` | Add an account through the browser in Accounts |
| `⌘/Ctrl + F` | Search the active workspace |
| `⌘/Ctrl + K` | Search the list in Sessions |

Dialogs and busy operations suspend these shortcuts. Typing in a field cannot trigger account creation.

## App updates

In **Settings → About**, inspect the version, open the GitHub repository via **Project URL**, copy the build commit, check manually or change automatic checks. Save to apply the preference. Manual checks and installation use the saved proxy. Save network changes first and resolve other drafts before confirming installation. Release builds periodically check for stable releases from this project. Development builds skip automatic checks and cannot install updates. See [scheduling](../internal/app/app.go) and [build flags](../assets.go).

An update marks the settings gear without opening a dialog or bringing a hidden window forward. Open settings, select the new version under **About** and review the notes. The dialog renders headings, lists and links from the target GitHub Release, with scrolling for long notes and a message for missing notes.

Confirm to download. You can cancel during download. A helper replaces and restarts the application after exit. The installation directory must be writable. Download failures leave Deck running. If replacement fails, the helper tries to restore the previous app. Inspect errors in settings or download manually from the release page.

Signatures, permissions and runtime libraries affect real upgrades. macOS may block unsigned packages. See [Development and releases](development.md) for verification limits.
