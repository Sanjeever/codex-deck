import { t } from '../i18n';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dropdown, Spinner } from '@heroui/react';
import { privateText } from '../accounts/accounts';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import { useDeckController } from './useDeckController';
import { Notifications } from '../notifications/Notifications';
import { DialogHost } from '../dialogs/DialogHost';
import { AccountTable } from '../accounts/AccountTable';
import { SessionBrowser } from '../sessions/SessionBrowser';
import { useSessionBrowser } from '../sessions/useSessionBrowser';
import { ErrorDetails } from './ErrorDetails';

export default function App() {
  const {
    state,
    dialog,
    setDialog,
    busy,
    loadError,
    automaticError,
    run,
    load,
    close,
    login,
    importAuth,
    prepareCredit,
    menu,
    openSettings,
    refresh,
    savePreferences,
  } = useDeckController();
  const { i18n } = useTranslation();
  const locale = state?.locale;
  useLayoutEffect(() => {
    if (locale && locale !== i18n.language) void i18n.changeLanguage(locale);
  }, [locale, i18n]);
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [workspace, setWorkspace] = useState('accounts');
  const sessions = useSessionBrowser(workspace === 'sessions');
  const privacy = state?.preferences.privacy ?? false;
  const safeText = (value: string) => privateText(value, privacy, state?.accounts ?? []);
  useKeyboardShortcuts((!!state || workspace === 'sessions') && !busy && !dialog, {
    refresh: workspace === 'sessions' ? sessions.refresh : refresh,
    settings: openSettings,
    login: workspace === 'accounts' ? () => void login() : undefined,
    search: workspace === 'sessions' ? sessions.focusSearch : () => searchRef.current?.focus(),
    sessionSearch: workspace === 'sessions' ? sessions.focusSearch : undefined,
  });

  return (
    <main className="app-shell">
      <header className="deck-header">
        <div className="deck-heading">
          <h1 className="text-xl font-semibold tracking-tight">Codex Deck</h1>
          <nav aria-label={t('accounts:workspace')} className="deck-workspaces">
            <Button
              size="sm"
              variant={workspace === 'accounts' ? 'secondary' : 'ghost'}
              aria-pressed={workspace === 'accounts'}
              onPress={() => setWorkspace('accounts')}
            >
              {t('accounts:title')}
            </Button>
            <Button
              size="sm"
              variant={workspace === 'sessions' ? 'secondary' : 'ghost'}
              aria-pressed={workspace === 'sessions'}
              onPress={() => setWorkspace('sessions')}
            >
              {t('common:sessions')}
            </Button>
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={privacy}
            isDisabled={!!busy || !state}
            onPress={() => state && savePreferences({ ...state.preferences, privacy: !privacy })}
          >
            {t('common:privacy')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-keyshortcuts="Control+r Meta+r"
            aria-label={
              workspace === 'sessions'
                ? t('common:refreshSessions')
                : state?.auto_refreshing
                  ? t('common:autoRefreshing')
                  : t('common:refresh')
            }
            isDisabled={workspace === 'sessions' ? sessions.listLoading : !!busy || !state}
            onPress={workspace === 'sessions' ? sessions.refresh : refresh}
          >
            {workspace === 'accounts' && state?.auto_refreshing && <Spinner size="sm" />}
            <span title={t('common:refreshShortcut')}>{t('common:refresh')}</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-label={t('common:settings')}
            aria-keyshortcuts="Control+, Meta+,"
            isDisabled={!!busy || !state}
            onPress={() => openSettings(state?.update.version ? 'about' : 'general')}
          >
            <span title={t('common:settingsShortcut')}>{t('common:settings')}</span>
            {state?.update.version && (
              <span
                aria-label={t('common:updateAvailable')}
                title={t('common:updateAvailable')}
                className="size-1.5 rounded-full bg-accent"
              />
            )}
          </Button>
          {workspace === 'accounts' && (
            <div className="flex items-center gap-1">
              {!!state?.accounts.length && (
                <Button
                  size="sm"
                  aria-keyshortcuts="Control+n Meta+n"
                  isDisabled={!!busy}
                  onPress={() => void login()}
                >
                  <span title={t('common:addShortcut')}>{t('accounts:addAccount')}</span>
                </Button>
              )}
              <Dropdown>
                <Dropdown.Trigger
                  aria-label={t('common:addMethods')}
                  isDisabled={!!busy || !state}
                  className="row-menu"
                >
                  {!state?.accounts.length && t('common:import')}▾
                </Dropdown.Trigger>
                <Dropdown.Popover>
                  <Dropdown.Menu
                    aria-label={t('common:addMethods')}
                    onAction={(key) => {
                      if (key === 'import') importAuth();
                      else void login();
                    }}
                  >
                    <Dropdown.Item id="login">{t('common:browserLogin')}</Dropdown.Item>
                    <Dropdown.Item id="import">{t('common:importAuth')}</Dropdown.Item>
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown>
            </div>
          )}
        </div>
      </header>
      <Notifications state={state} />
      {state &&
        !dialog &&
        (automaticError || state.desktop_error || state.cli_error || state.backup.error) && (
          <div className="mb-4 flex flex-wrap items-center gap-3 text-xs text-danger">
            {automaticError && (
              <ErrorDetails
                label={t('common:autoError')}
                message={safeText(automaticError)}
                busy={busy}
                onAction={refresh}
              />
            )}
            {state.desktop_error && (
              <ErrorDetails
                label={t('common:desktopError')}
                message={safeText(state.desktop_error)}
                busy={busy}
              />
            )}
            {state.cli_error && (
              <ErrorDetails
                label={t('common:cliError')}
                message={safeText(state.cli_error)}
                busy={busy}
                onAction={refresh}
              />
            )}
            {state.backup.error && (
              <Button
                variant="ghost"
                size="sm"
                isDisabled={!!busy}
                onPress={() => openSettings('backup')}
              >
                {t('common:backupError')}
              </Button>
            )}
          </div>
        )}
      {workspace === 'accounts' && !state && !busy && (loadError || automaticError) && (
        <div className="empty-state flex-col gap-4">
          <p role="alert" className="max-w-lg text-sm text-danger break-all">
            {safeText(loadError || automaticError)}
          </p>
          <Button variant="secondary" onPress={() => void load()}>
            {t('common:reload')}
          </Button>
        </div>
      )}
      {busy && !dialog && (
        <p role="status" className="mb-5 flex items-center gap-2 text-xs text-muted">
          <Spinner size="sm" />
          {busy}
        </p>
      )}
      {state && (
        <div hidden={workspace !== 'accounts'}>
          <AccountTable
            accounts={state.accounts}
            privacy={privacy}
            lowQuotaThreshold={state.preferences.low_quota_threshold}
            busy={busy}
            query={query}
            sort={state.preferences.sort}
            searchRef={searchRef}
            onQuery={setQuery}
            onSort={(sort) => savePreferences({ ...state.preferences, sort })}
            onAction={menu}
            onAdd={() => void login()}
          />
        </div>
      )}
      {(workspace === 'sessions' || sessions.list !== null) && (
        <SessionBrowser
          browser={sessions}
          active={workspace === 'sessions'}
          safeText={safeText}
          keyboardEnabled={!busy && !dialog}
          onResume={state ? (session) => setDialog({ kind: 'resume', session }) : undefined}
        />
      )}
      {state && (
        <DialogHost
          state={state}
          dialog={dialog}
          busy={busy}
          run={run}
          onClose={close}
          setDialog={setDialog}
          prepareCredit={prepareCredit}
        />
      )}
    </main>
  );
}
