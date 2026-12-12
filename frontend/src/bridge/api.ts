import { t } from '../i18n';
import type { Language, Locale } from '../i18n';
export interface Preferences {
  privacy: boolean;
  sort: string;
  low_quota_notify: boolean;
  low_quota_threshold: number;
  disable_update_check?: boolean;
}
export interface BuildInfo {
  version: string;
  commit: string;
  development: boolean;
}
export interface UpdateState {
  phase: string;
  error: string;
  version: string;
  notes: string;
  url: string;
  checked_at: string | null;
  downloaded: number;
  total: number;
}
export interface Settings {
  webdav_url: string;
  webdav_username: string;
  webdav_password: string;
}
export interface NetworkConfig {
  mode: 'environment' | 'direct' | 'custom';
  url: string;
  username: string;
  password: string;
}
export interface CLIProxyVariable {
  key: string;
  value: string;
}
export interface CLIProxyState {
  path: string;
  variables: CLIProxyVariable[];
}
export interface CLIProxyChange {
  url: string;
  remove: boolean;
  expected: CLIProxyVariable[];
}
export interface Configuration {
  theme: 'auto' | 'light' | 'dark';
  language: Language;
  network: NetworkConfig;
  settings: Settings;
  preferences: {
    low_quota_notify: boolean;
    low_quota_threshold: number;
    disable_update_check: boolean;
  };
}
export interface ConfigurationSaveResult {
  configuration: Configuration | null;
  section: string;
  error: string;
}
export interface QuotaWindow {
  remaining_percent: number;
  reset_at: string | null;
}
export interface Usage {
  plan: string;
  five_hour: QuotaWindow | null;
  weekly: QuotaWindow | null;
  reset_credits: number | null;
  queried_at: string;
}
export interface Credit {
  id: string;
  reset_type: string;
  status: string;
  granted_at: string;
  expires_at: string | null;
  title: string | null;
  description: string | null;
}
export interface Credits {
  available_count: number;
  credits: Credit[] | null;
  queried_at: string;
}
export interface Account {
  id: string;
  account_id: string;
  email: string;
  alias: string;
  plan: string;
  current: boolean;
  auth_error: string;
  usage: Usage | null;
  credits: Credits | null;
  usage_error: string;
  credits_error: string;
  pending_reset: ResetRequest | null;
}
export interface State {
  theme: Configuration['theme'];
  language: Language;
  locale: Locale;
  network: NetworkConfig;
  build_info: BuildInfo;
  update: UpdateState;
  desktop_error: string;
  preferences: Preferences;
  accounts: Account[];
  settings: Settings;
  cli_store: string;
  cli_error: string;
  backup: { at: string | null; error: string; busy: boolean };
  next_refresh_at: string | null;
  auto_refreshing: boolean;
  tray_busy?: string;
}
export interface SwitchResult {
  cli_daemon_running: boolean;
}
export interface BackupFile {
  id: string;
  name: string;
  hostname: string;
  created_at: string | null;
  modified_at: string | null;
  size: number;
  legacy: boolean;
}
export interface RestorePreview {
  id: string;
  file: BackupFile;
  accounts: number;
  webdav_url: string;
  modified_at: string | null;
  added: PreviewAccount[];
  removed: PreviewAccount[];
  removes_current: boolean;
}
export interface PreviewAccount {
  email: string;
  alias: string;
  account_id: string;
}
export interface AuthImportPreview extends PreviewAccount {
  id: string;
  existing: boolean;
  unchanged: boolean;
}
export interface ResetRequest {
  id: string;
  credit_id: string;
  started: boolean;
  result: ConsumeResult | null;
}
export interface ConsumeResult {
  code: string;
  windows_reset: number;
  refresh_error: string;
}
interface Backend {
  TitlebarDoubleClick(): Promise<void>;
  PrepareSessionResume(id: string): Promise<SessionResumePlan>;
  ListSessions(query: SessionListQuery): Promise<SessionListPage>;
  SessionInsights(requestID: number): Promise<SessionInsights>;
  CancelSessionRequest(
    scope: 'list' | 'detail' | 'find' | 'insights',
    requestID: number,
  ): Promise<void>;
  ReadSession(query: SessionReadQuery): Promise<SessionReadPage>;
  FindSessionMatches(query: {
    id: string;
    search: string;
    cursor: string;
    request_id?: number;
  }): Promise<SessionMatchPage>;
  ReadSessionText(query: {
    change_path?: string;
    id: string;
    event_id: string;
    revision: string;
    offset: number;
  }): Promise<SessionTextPage>;
  SaveConfiguration(config: Configuration): Promise<ConfigurationSaveResult>;
  SaveNetwork(config: NetworkConfig): Promise<NetworkConfig>;
  TestNetwork(config: NetworkConfig): Promise<void>;
  GetCLIProxy(): Promise<CLIProxyState>;
  SaveCLIProxy(change: CLIProxyChange): Promise<CLIProxyState>;
  TestCLIProxy(address: string): Promise<void>;
  ImportAuth(): Promise<AuthImportPreview | null>;
  ConfirmAuthImport(id: string): Promise<void>;
  CancelAuthImport(): Promise<void>;
  ExportAuth(id: string): Promise<boolean>;
  CheckUpdate(): Promise<void>;
  InstallUpdate(): Promise<void>;
  CancelUpdate(): Promise<void>;
  GetAutoStart(): Promise<boolean>;
  SetAutoStart(enabled: boolean): Promise<boolean>;
  GetState(): Promise<State>;
  RefreshAll(): Promise<State>;
  SetAutomaticPaused(paused: boolean): Promise<void>;
  WakeAutomatic(): Promise<void>;
  RefreshAccount(id: string): Promise<void>;
  RefreshCredits(id: string): Promise<void>;
  Rename(id: string, alias: string): Promise<void>;
  Delete(id: string): Promise<void>;
  Switch(id: string, enableFile: boolean): Promise<SwitchResult>;
  BeginLogin(target: string): Promise<{ id: string }>;
  WaitLogin(id: string): Promise<void>;
  CancelLogin(id: string): Promise<void>;
  SaveSettings(settings: Settings): Promise<void>;
  SavePreferences(preferences: Preferences): Promise<void>;
  Backup(): Promise<void>;
  ListBackups(): Promise<BackupFile[]>;
  PrepareRestore(filename: string): Promise<RestorePreview>;
  CancelRestore(): Promise<void>;
  Restore(id: string): Promise<void>;
  PrepareConsume(id: string, creditID: string): Promise<ResetRequest>;
  Consume(id: string, requestID: string): Promise<ConsumeResult>;
}
declare global {
  interface Window {
    runtime?: {
      Environment(): Promise<{ platform: string }>;
      WindowMinimise(): void;
      WindowToggleMaximise(): void;
      WindowIsMaximised(): Promise<boolean>;
      WindowIsFullscreen(): Promise<boolean>;
      Quit(): void;
      EventsOnMultiple<T = State>(
        event: string,
        callback: (value: T) => void,
        count: number,
      ): () => void;
      BrowserOpenURL(url: string): void;
    };
    go: { app: { App: Backend } };
  }
}
export function backend(): Backend {
  if (!window.go?.app?.App) throw new Error(t('common:startWithWails'));
  return window.go.app.App;
}

export interface SessionIssue {
  count?: number;
  file: string;
  line?: number;
  message: string;
}
export interface SessionHour {
  time: string;
  model?: string;
  requests?: number;
  tokens?: number;
  operations?: Record<string, number>;
  tools?: Record<string, number>;
}
export interface SessionStats {
  session: SessionSummary;
  parent?: string;
  hours: SessionHour[];
  undated?: number;
}
export interface SessionInsights {
  sessions: SessionStats[];
  issues: SessionIssue[];
  missing: boolean;
}
export interface SessionResumePlan {
  command: string;
  restart_command: string;
  shell: string;
}
export interface SessionSummary {
  codex_id?: string;
  subagent?: boolean;
  cli?: string;
  tokens?: number;
  failures?: number;
  compactions?: number;
  id: string;
  resume_command?: string;
  title: string;
  project: string;
  created_at?: string;
  updated_at?: string;
  models: string[];
  turn_count: number;
  tool_count: number;
  snippet?: string;
  match_event_id?: string;
  match_text_offset?: number;
}
export interface SessionEvent {
  deferred?: boolean;
  changes?: { path: string; type: string; move?: string }[];
  action?: string;
  phase?: string;
  exit_code?: number;
  duration_ms?: number;
  completed_at?: string;
  id: string;
  turn: number;
  kind: string;
  time?: string;
  name?: string;
  status?: string;
  text: string;
  text_cursor: number;
}
export interface SessionTurn {
  preview?: string;
  changes?: number;
  compactions?: number;
  input_tokens?: number;
  model?: string;
  activities?: number;
  failed?: number;
  final?: boolean;
  number: number;
  event_id: string;
}
export interface SessionListQuery {
  preview?: boolean;
  agents?: string;
  model?: string;
  scope?: 'content' | 'metadata';
  search: string;
  project: string;
  date: string;
  cursor: string;
  request_id?: number;
}
export interface SessionListPage {
  partial?: boolean;
  models?: string[];
  sessions: SessionSummary[];
  projects: string[];
  dates: string[];
  source: string;
  missing: boolean;
  next_cursor: string;
  issues: SessionIssue[];
}
export interface SessionReadQuery {
  lazy?: boolean;
  turn?: number;
  id: string;
  cursor: string;
  event_id: string;
  filter: string;
  request_id?: number;
}
export interface SessionReadPage {
  session: SessionSummary;
  revision: string;
  turns: SessionTurn[];
  events: SessionEvent[];
  next_cursor: string;
  issues: SessionIssue[];
}
export interface SessionMatch {
  event_id: string;
  turn: number;
  snippet: string;
  text_offset: number;
}
export interface SessionMatchPage {
  matches: SessionMatch[];
  next_cursor: string;
  issues: SessionIssue[];
}
export interface SessionTextPage {
  text: string;
  next_offset: number;
}
