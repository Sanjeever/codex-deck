import { t } from '../i18n';
import { useState } from 'react';
import { Button, Dropdown, Label, Modal, Spinner, Switch, Tabs } from '@heroui/react';
import { backend, type BackupFile, type State } from '../bridge/api';
import { dateTime, lowQuotaThreshold } from '../accounts/accounts';
import { notify } from '../notifications/Notifications';
import { Field } from './DialogFrame';
import type { RunOperation } from '../app/useDeckController';
import { ProxySettings } from './ProxySettings';
import { CLIProxySettings } from './CLIProxySettings';
import { useSettingsDraft, type SettingsTab } from './useSettingsDraft';

interface SettingsDialogProps {
  initialTab?: SettingsTab;
  state: Pick<
    State,
    'language' | 'network' | 'settings' | 'preferences' | 'backup' | 'build_info' | 'update'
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
    <Modal.Backdrop
      isOpen
      onOpenChange={(open) => {
        if (!open) close();
      }}
      isDismissable={!busy}
      isKeyboardDismissDisabled={!!busy}
    >
      <Modal.Container size="lg" scroll="inside" placement="center">
        {leave ? (
          <Modal.Dialog>
            <Modal.Header>
              <Modal.Heading>{t('settings:discardTitle')}</Modal.Heading>
            </Modal.Header>
            <Modal.Footer>
              <Button variant="tertiary" onPress={() => setLeave(null)}>
                {t('settings:keepEditing')}
              </Button>
              <Button
                variant="danger"
                onPress={() => {
                  const action = leave;
                  setLeave(null);
                  action();
                }}
              >
                {t('settings:discard')}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        ) : (
          <Modal.Dialog className="settings-dialog">
            <Modal.Header>
              <Modal.Heading>{t('common:settings')}</Modal.Heading>
            </Modal.Header>
            <Tabs
              selectedKey={tab}
              onSelectionChange={(key) => setTab(key as SettingsTab)}
              variant="secondary"
              className="settings-tabs"
            >
              <Tabs.ListContainer className="shrink-0">
                <Tabs.List aria-label={t('settings:categories')} className="w-full">
                  {Object.entries(tabs).map(([key, label]) => (
                    <Tabs.Tab key={key} id={key} aria-label={label} className="flex-1 gap-2">
                      {label}
                      {dirty[key as SettingsTab] && (
                        <span
                          aria-label={t('settings:dirty')}
                          className="size-1.5 rounded-full bg-current"
                        />
                      )}
                      <Tabs.Indicator />
                    </Tabs.Tab>
                  ))}
                </Tabs.List>
              </Tabs.ListContainer>
              <Modal.Body className="settings-content">
                {error && (!error.section || error.section === tab) && (
                  <p role="alert" className="mb-4 text-sm text-danger break-words">
                    {safeText(error.text)}
                  </p>
                )}
                <Tabs.Panel id="general" className="space-y-6">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm">{t('settings:language')}</span>
                    <Dropdown>
                      <Dropdown.Trigger
                        aria-label={t('settings:language')}
                        className="sort-trigger"
                        isDisabled={!!busy}
                      >
                        {languages[draft.language]} ▾
                      </Dropdown.Trigger>
                      <Dropdown.Popover>
                        <Dropdown.Menu
                          aria-label={t('settings:language')}
                          selectionMode="single"
                          selectedKeys={[draft.language]}
                          onAction={(key) =>
                            setDraft({ ...draft, language: key as keyof typeof languages })
                          }
                        >
                          {Object.entries(languages).map(([id, label]) => (
                            <Dropdown.Item key={id} id={id}>
                              {label}
                            </Dropdown.Item>
                          ))}
                        </Dropdown.Menu>
                      </Dropdown.Popover>
                    </Dropdown>
                  </div>
                  <div className="space-y-2">
                    <Switch
                      isSelected={autoStart === true}
                      isDisabled={!!busy || autoStart === null}
                      onChange={setAutoStart}
                    >
                      <Switch.Content>
                        <Switch.Control>
                          <Switch.Thumb />
                        </Switch.Control>
                        <Label>{t('settings:autoStart')}</Label>
                      </Switch.Content>
                    </Switch>
                    {autoStart === null && !busy && (
                      <Button variant="ghost" size="sm" onPress={readAutoStart}>
                        {t('settings:retryRead')}
                      </Button>
                    )}
                  </div>
                  <div className="space-y-3">
                    <Switch
                      isSelected={preferences.low_quota_notify}
                      isDisabled={!!busy}
                      onChange={(low_quota_notify) => changePreferences({ low_quota_notify })}
                    >
                      <Switch.Content>
                        <Switch.Control>
                          <Switch.Thumb />
                        </Switch.Control>
                        <Label>{t('settings:lowQuotaNotifications')}</Label>
                      </Switch.Content>
                    </Switch>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-sm">{t('settings:lowThreshold')}</span>
                      <Dropdown>
                        <Dropdown.Trigger
                          isDisabled={!!busy}
                          className="sort-trigger"
                          aria-label={t('settings:lowThreshold')}
                        >
                          {lowQuotaThreshold(preferences.low_quota_threshold)}% ▾
                        </Dropdown.Trigger>
                        <Dropdown.Popover>
                          <Dropdown.Menu
                            aria-label={t('settings:lowThreshold')}
                            onAction={(key) =>
                              changePreferences({ low_quota_threshold: Number(key) })
                            }
                          >
                            {[5, 10, 20].map((value) => (
                              <Dropdown.Item key={value} id={String(value)}>
                                {value}%
                              </Dropdown.Item>
                            ))}
                          </Dropdown.Menu>
                        </Dropdown.Popover>
                      </Dropdown>
                    </div>
                  </div>
                </Tabs.Panel>
                <Tabs.Panel id="network" className="space-y-8">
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
                </Tabs.Panel>
                <Tabs.Panel id="backup" className="space-y-6">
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
                      <p role="status" className="text-xs text-muted">
                        {t('settings:backingUp')}
                      </p>
                    )}
                    {state.backup.error ? (
                      <p className="text-xs text-danger break-words">
                        {t('settings:backupFailed')} {safeText(state.backup.error)}
                      </p>
                    ) : (
                      <p className="text-xs text-muted">
                        {state.backup.at
                          ? t('settings:lastBackup', { value: dateTime(state.backup.at) })
                          : t('settings:noBackups')}
                      </p>
                    )}
                    {backupBlocked && (
                      <p className="text-xs text-muted">{t('settings:saveBeforeBackup')}</p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        isDisabled={!!busy || !state.settings.webdav_url || backupBlocked}
                        onPress={() => void run(t('settings:backingUp'), () => backend().Backup())}
                      >
                        {t('settings:backUpNow')}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        isDisabled={!!busy || !state.settings.webdav_url || backupBlocked}
                        onPress={() =>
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
                </Tabs.Panel>
                <Tabs.Panel id="about" className="space-y-6">
                  <div className="space-y-3">
                    <p className="text-base font-medium">
                      Codex Deck v{state.build_info.version}
                      {state.build_info.development && t('settings:development')}
                    </p>
                    {state.build_info.commit && (
                      <details>
                        <summary className="cursor-pointer text-sm text-muted">
                          {t('settings:buildInfo')}
                        </summary>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="mt-2"
                          onPress={() =>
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
                  <Switch
                    isSelected={!preferences.disable_update_check}
                    isDisabled={!!busy || state.build_info.development}
                    onChange={(value) => changePreferences({ disable_update_check: !value })}
                  >
                    <Switch.Content>
                      <Switch.Control>
                        <Switch.Thumb />
                      </Switch.Control>
                      <Label>{t('settings:autoUpdate')}</Label>
                    </Switch.Content>
                  </Switch>
                  <div className="space-y-3">
                    {deckNetworkDirty && (
                      <p className="text-xs text-muted">{t('settings:saveNetwork')}</p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        isDisabled={!!busy || !!state.update.phase || deckNetworkDirty}
                        onPress={() =>
                          void run(t('settings:checking'), () => backend().CheckUpdate())
                        }
                      >
                        {t('settings:checkUpdates')}
                      </Button>
                      {state.update.version && (
                        <Button
                          size="sm"
                          variant="secondary"
                          isDisabled={!!busy || deckNetworkDirty}
                          onPress={() => requestLeave(onUpdate)}
                        >
                          {t('settings:newVersion')}
                          {state.update.version}
                        </Button>
                      )}
                    </div>
                    {state.update.error && (
                      <p className="text-xs text-danger break-words">
                        {safeText(state.update.error)}
                      </p>
                    )}
                    {state.update.checked_at && (
                      <p className="text-xs text-muted">
                        {t('settings:lastChecked')} {dateTime(state.update.checked_at)}
                      </p>
                    )}
                  </div>
                </Tabs.Panel>
                {busy && (
                  <p role="status" className="mt-4 flex items-center gap-2 text-xs text-muted">
                    <Spinner size="sm" />
                    {busy}
                  </p>
                )}
              </Modal.Body>
            </Tabs>
            <Modal.Footer className="items-center">
              <Button variant="tertiary" isDisabled={!!busy} onPress={close}>
                {t('common:close')}
              </Button>
              <Button isDisabled={!!busy || !unsaved} onPress={save}>
                {t('settings:saveChanges')}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        )}
      </Modal.Container>
    </Modal.Backdrop>
  );
}
