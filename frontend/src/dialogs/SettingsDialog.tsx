import { t } from '../i18n';
import { useState } from 'react';
import { Button } from '../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '../components/ui/dropdown-menu';
import { Label } from '../components/ui/label';
import {
  Dialog as DialogRoot,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '../components/ui/dialog';
import { Spinner } from '../components/ui/spinner';
import { Switch } from '../components/ui/switch';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../components/ui/tabs';
import { backend, type BackupFile, type State } from '../bridge/api';
import { openExternalLink } from '../bridge/browser';
import { dateTime, lowQuotaThreshold } from '../accounts/accounts';
import { notify } from '../notifications/Notifications';
import { Field } from './DialogFrame';
import type { RunOperation } from '../app/useDeckController';
import { ProxySettings } from './ProxySettings';
import { CLIProxySettings } from './CLIProxySettings';
import { useSettingsDraft, type SettingsTab } from './useSettingsDraft';

const projectURL = 'https://github.com/Sanjeever/codex-deck';

interface SettingsDialogProps {
  initialTab?: SettingsTab;
  state: Pick<
    State,
    | 'theme'
    | 'language'
    | 'network'
    | 'settings'
    | 'preferences'
    | 'backup'
    | 'build_info'
    | 'update'
  >;
  busy: string;
  run: RunOperation;
  safeText: (value: string) => string;
  onClose: () => Promise<void>;
  onBackups: (files: BackupFile[]) => void;
  onUpdate: () => void;
}

export function SettingsDialog({
  state,
  busy,
  run,
  safeText,
  onClose,
  onBackups,
  onUpdate,
  initialTab,
}: SettingsDialogProps) {
  const tabs: Record<SettingsTab, string> = {
    general: t('settings:general'),
    network: t('settings:network'),
    backup: t('settings:backup'),
    about: t('settings:about'),
  };
  const languages = { auto: t('settings:systemLanguage'), 'zh-CN': '简体中文', en: 'English' };
  const {
    draft,
    setDraft,
    tab,
    setTab,
    autoStart,
    setAutoStart,
    readAutoStart,
    error,
    dirty,
    cliProxy,
    unsaved,
    save,
  } = useSettingsDraft(state, run, initialTab, busy);
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const requestLeave = (action: () => void) => {
    if (unsaved) setLeave(() => action);
    else action();
  };
  const close = () => {
    if (busy) return;
    if (leave) setLeave(null);
    else requestLeave(() => void onClose());
  };
  const preferences = draft.preferences;
  const changePreferences = (patch: Partial<typeof preferences>) =>
    setDraft({ ...draft, preferences: { ...preferences, ...patch } });
  const settings = draft.settings;
  const deckNetworkDirty = JSON.stringify(draft.network) !== JSON.stringify(state.network);
  const backupBlocked = deckNetworkDirty || dirty.backup;

  return (
    <DialogRoot
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        className={leave ? 'sm:max-w-sm' : 'settings-dialog'}
      >
        {leave ? (
          <>
            <DialogHeader>
              <DialogTitle>{t('settings:discardTitle')}</DialogTitle>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setLeave(null)}>
                {t('settings:keepEditing')}
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  const action = leave;
                  setLeave(null);
                  action();
                }}
              >
                {t('settings:discard')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t('common:settings')}</DialogTitle>
            </DialogHeader>
            <Tabs
              value={tab}
              onValueChange={(key) => setTab(key as SettingsTab)}
              orientation="vertical"
              className="settings-tabs"
            >
              <div className="shrink-0">
                <TabsList aria-label={t('settings:categories')} className="w-full">
                  {Object.entries(tabs).map(([key, label]) => (
                    <TabsTrigger key={key} value={key} aria-label={label} className="flex-1 gap-2">
                      {label}
                      {dirty[key as SettingsTab] && (
                        <span
                          aria-label={t('settings:dirty')}
                          className="size-1.5 rounded-full bg-current"
                        />
                      )}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>
              <div className="settings-content">
                {error && (!error.section || error.section === tab) && (
                  <p role="alert" className="mb-4 text-sm text-destructive break-words">
                    {safeText(error.text)}
                  </p>
                )}
                <TabsContent value="general" className="space-y-6">
                  <div className="flex items-center justify-between gap-4">
                    <span>{t('settings:theme')}</span>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        className="sort-trigger"
                        disabled={!!busy}
                        aria-label={t('settings:theme')}
                      >
                        {t(`settings:${draft.theme}`)} ▾
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {(['auto', 'light', 'dark'] as const).map((theme) => (
                          <DropdownMenuItem
                            key={theme}
                            onSelect={() => setDraft({ ...draft, theme })}
                          >
                            {t(`settings:${theme}`)}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm">{t('settings:language')}</span>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        aria-label={t('settings:language')}
                        className="sort-trigger"
                        disabled={!!busy}
                      >
                        {languages[draft.language]} ▾
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" aria-label={t('settings:language')}>
                        {Object.entries(languages).map(([id, label]) => (
                          <DropdownMenuItem
                            key={id}
                            onSelect={() =>
                              setDraft({ ...draft, language: id as keyof typeof languages })
                            }
                          >
                            {label}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <div className="space-y-2">
                    <Label className="flex justify-between">
                      {t('settings:autoStart')}
                      <Switch
                        checked={autoStart === true}
                        disabled={!!busy || autoStart === null}
                        onCheckedChange={setAutoStart}
                      />
                    </Label>
                    {autoStart === null && !busy && (
                      <Button variant="ghost" size="sm" onClick={readAutoStart}>
                        {t('settings:retryRead')}
                      </Button>
                    )}
                  </div>
                  <div className="space-y-3">
                    <Label className="flex justify-between">
                      {t('settings:lowQuotaNotifications')}
                      <Switch
                        checked={preferences.low_quota_notify}
                        disabled={!!busy}
                        onCheckedChange={(low_quota_notify) =>
                          changePreferences({ low_quota_notify })
                        }
                      />
                    </Label>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-sm">{t('settings:lowThreshold')}</span>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          disabled={!!busy}
                          className="sort-trigger"
                          aria-label={t('settings:lowThreshold')}
                        >
                          {lowQuotaThreshold(preferences.low_quota_threshold)}% ▾
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" aria-label={t('settings:lowThreshold')}>
                          {[5, 10, 20].map((value) => (
                            <DropdownMenuItem
                              key={value}
                              onSelect={() =>
                                changePreferences({ low_quota_threshold: Number(String(value)) })
                              }
                            >
                              {value}%
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                </TabsContent>
                <TabsContent value="network" className="space-y-8">
                  <ProxySettings
                    draft={draft.network}
                    onChange={(network) => setDraft({ ...draft, network })}
                    busy={busy}
                    privacy={state.preferences.privacy}
                    run={run}
                    unsaved={deckNetworkDirty}
                  />
                  <CLIProxySettings
                    proxy={cliProxy}
                    deckNetwork={draft.network}
                    busy={busy}
                    privacy={state.preferences.privacy}
                    safeText={safeText}
                    run={run}
                  />
                </TabsContent>
                <TabsContent value="backup" className="space-y-6">
                  <div className="space-y-4">
                    <Field
                      label={t('settings:webdavURL')}
                      type="url"
                      value={settings.webdav_url}
                      onChange={(webdav_url) =>
                        setDraft({ ...draft, settings: { ...settings, webdav_url } })
                      }
                      disabled={!!busy}
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field
                        label={t('settings:username')}
                        type={state.preferences.privacy ? 'password' : 'text'}
                        value={settings.webdav_username}
                        onChange={(webdav_username) =>
                          setDraft({ ...draft, settings: { ...settings, webdav_username } })
                        }
                        disabled={!!busy}
                      />
                      <Field
                        label={t('settings:password')}
                        type="password"
                        value={settings.webdav_password}
                        onChange={(webdav_password) =>
                          setDraft({ ...draft, settings: { ...settings, webdav_password } })
                        }
                        disabled={!!busy}
                      />
                    </div>
                  </div>
                  <div className="space-y-3">
                    {state.backup.busy && (
                      <p role="status" className="text-xs text-muted-foreground">
                        {t('settings:backingUp')}
                      </p>
                    )}
                    {state.backup.error ? (
                      <p className="text-xs text-destructive break-words">
                        {t('settings:backupFailed')} {safeText(state.backup.error)}
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {state.backup.at
                          ? t('settings:lastBackup', { value: dateTime(state.backup.at) })
                          : t('settings:noBackups')}
                      </p>
                    )}
                    {backupBlocked && (
                      <p className="text-xs text-muted-foreground">
                        {t('settings:saveBeforeBackup')}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!!busy || !state.settings.webdav_url || backupBlocked}
                        onClick={() => void run(t('settings:backingUp'), () => backend().Backup())}
                      >
                        {t('settings:backUpNow')}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!!busy || !state.settings.webdav_url || backupBlocked}
                        onClick={() =>
                          requestLeave(
                            () =>
                              void run(
                                t('backup:listing'),
                                () => backend().ListBackups(),
                                onBackups,
                              ),
                          )
                        }
                      >
                        {t('backup:restore')}
                      </Button>
                    </div>
                  </div>
                </TabsContent>
                <TabsContent value="about" className="space-y-6">
                  <div className="space-y-3">
                    <p className="text-base font-medium">
                      Codex Deck v{state.build_info.version}
                      {state.build_info.development && t('settings:development')}
                    </p>
                    <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                      <span className="text-muted-foreground">{t('settings:projectURL')}</span>
                      <a
                        href={projectURL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-4"
                        onClick={openExternalLink}
                      >
                        {projectURL}
                      </a>
                    </p>
                    {state.build_info.commit && (
                      <details>
                        <summary className="cursor-pointer text-sm text-muted-foreground">
                          {t('settings:buildInfo')}
                        </summary>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="mt-2"
                          onClick={() =>
                            void navigator.clipboard.writeText(state.build_info.commit).then(
                              () => notify('success', t('settings:commitCopied')),
                              (error) => notify('error', t('common:copyFailed'), String(error)),
                            )
                          }
                        >
                          {t('settings:commit')} {state.build_info.commit.slice(0, 8)}{' '}
                          {t('settings:copy')}
                        </Button>
                      </details>
                    )}
                  </div>
                  <Label className="flex justify-between">
                    {t('settings:autoUpdate')}
                    <Switch
                      checked={!preferences.disable_update_check}
                      disabled={!!busy || state.build_info.development}
                      onCheckedChange={(value) =>
                        changePreferences({ disable_update_check: !value })
                      }
                    />
                  </Label>
                  <div className="space-y-3">
                    {deckNetworkDirty && (
                      <p className="text-xs text-muted-foreground">{t('settings:saveNetwork')}</p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!!busy || !!state.update.phase || deckNetworkDirty}
                        onClick={() =>
                          void run(t('settings:checking'), () => backend().CheckUpdate())
                        }
                      >
                        {t('settings:checkUpdates')}
                      </Button>
                      {state.update.version && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!!busy || deckNetworkDirty}
                          onClick={() => requestLeave(onUpdate)}
                        >
                          {t('settings:newVersion')}
                          {state.update.version}
                        </Button>
                      )}
                    </div>
                    {state.update.error && (
                      <p className="text-xs text-destructive break-words">
                        {safeText(state.update.error)}
                      </p>
                    )}
                    {state.update.checked_at && (
                      <p className="text-xs text-muted-foreground">
                        {t('settings:lastChecked')} {dateTime(state.update.checked_at)}
                      </p>
                    )}
                  </div>
                </TabsContent>
                {busy && (
                  <p
                    role="status"
                    className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"
                  >
                    <Spinner />
                    {busy}
                  </p>
                )}
              </div>
            </Tabs>
            <DialogFooter className="items-center">
              <Button variant="outline" disabled={!!busy} onClick={close}>
                {t('common:close')}
              </Button>
              <Button disabled={!!busy || !unsaved} onClick={save}>
                {t('settings:saveChanges')}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </DialogRoot>
  );
}
