import { t } from '../i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { backend, type Account, type Preferences, type State } from '../bridge/api';
import { pendingConsumption } from '../accounts/accounts';
import { notify } from '../notifications/Notifications';
import type { Dialog } from '../dialogs/DialogHost';
import type { SettingsTab } from '../dialogs/useSettingsDraft';
import { useAutoRefresh } from './useAutoRefresh';

export type RunOperation = <T>(
  label: string,
  action: () => Promise<T>,
  done?: (result: T) => void,
  failed?: (message: string) => void,
) => Promise<void>;

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function useDeckController() {
  const [state, setState] = useState<State | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState('');
  const busyRef = useRef(false);
  const [loadError, setLoadError] = useState('');
  const canceledLogin = useRef('');
  const { pause, error: automaticError } = useAutoRefresh(
    state !== null,
    !!busy || dialog !== null,
  );

  const run: RunOperation = useCallback(
    async <T>(
      label: string,
      action: () => Promise<T>,
      done?: (result: T) => void,
      failed?: (message: string) => void,
    ) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(label);
      setLoadError('');
      try {
        await pause();
        const result = await action();
        setState(await backend().GetState());
        done?.(result);
      } catch (error) {
        let text = errorText(error);
        try {
          setState(await backend().GetState());
        } catch (stateError) {
          if (errorText(stateError) !== text) text += `；${errorText(stateError)}`;
        }
        setLoadError(text);
        if (failed) failed(text);
        else notify('error', t('common:failed'), text);
      } finally {
        busyRef.current = false;
        setBusy('');
      }
    },
    [pause],
  );

  const load = useCallback(
    () =>
      run(t('common:loading'), async () => {
        const initial = await backend().GetState();
        setState(initial);
      }),
    [run],
  );
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => window.runtime?.EventsOnMultiple('deck:state', setState, -1), []);

  useEffect(
    () =>
      window.runtime?.EventsOnMultiple<string>(
        'deck:tray-switch',
        (id) => {
          void run(
            t('accounts:reading'),
            () => backend().GetState(),
            (latest) => {
              const account = latest.accounts.find((account) => account.id === id);
              if (account) setDialog({ kind: 'switch', account });
              else notify('error', t('accounts:cannotSwitch'), t('accounts:removed'));
            },
          );
        },
        -1,
      ),
    [run],
  );

  const close = async () => {
    if (dialog?.kind === 'update' && state?.update.phase) return;
    if (busyRef.current && dialog?.kind !== 'login') return;
    if (dialog?.kind === 'login') {
      canceledLogin.current = dialog.id;
      try {
        await backend().CancelLogin(dialog.id);
      } catch (error) {
        notify('error', t('accounts:cancelLoginFailed'), errorText(error));
        return;
      }
    }
    if (dialog?.kind === 'restore') {
      try {
        await backend().CancelRestore();
      } catch (error) {
        notify('error', t('backup:cancelFailed'), errorText(error));
        return;
      }
    }
    if (dialog?.kind === 'import') {
      try {
        await backend().CancelAuthImport();
      } catch (error) {
        notify('error', t('accounts:cancelImportFailed'), errorText(error));
        return;
      }
    }
    setDialog(null);
  };

  const login = async (target = '') => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(t('accounts:openingBrowser'));
    let loginID = '';
    try {
      await pause();
      const session = await backend().BeginLogin(target);
      loginID = session.id;
      setDialog({ kind: 'login', id: session.id });
      setBusy(t('accounts:waitingForLogin'));
      await backend().WaitLogin(session.id);
      setDialog(null);
      setState(await backend().RefreshAll());
    } catch (error) {
      setDialog(null);
      if (canceledLogin.current !== loginID || !loginID)
        notify('error', t('accounts:loginFailed'), errorText(error));
    } finally {
      busyRef.current = false;
      setBusy('');
    }
  };

  const prepareCredit = (account: Account, creditID = '') =>
    void run(
      t('accounts:preparingCredit'),
      () =>
        backend().PrepareConsume(
          account.id,
          creditID || (pendingConsumption(account) ? account.pending_reset!.credit_id : ''),
        ),
      (request) => setDialog({ kind: 'consume', account, request }),
    );
  const showCredits = (account: Account) => {
    setDialog({ kind: 'credits', account });
    void run(t('accounts:loadingCredits'), () => backend().RefreshCredits(account.id));
  };
  const switchAccount = (account: Account) => {
    if (state?.cli_store !== 'file') {
      setDialog({ kind: 'switch', account });
      return;
    }
    void run(
      t('accounts:switching'),
      () => backend().Switch(account.id, false),
      (result) =>
        notify(
          'info',
          t('accounts:switched'),
          result.cli_daemon_running ? t('accounts:restartDaemon') : t('accounts:restartCLI'),
        ),
    );
  };

  const menu = (key: string, account: Account) => {
    switch (key) {
      case 'alias':
        setDialog({ kind: 'alias', account });
        break;
      case 'delete':
        if (!account.current) setDialog({ kind: 'delete', account });
        break;
      case 'login':
        void login(account.id);
        break;
      case 'refresh':
        void run(t('common:refreshing'), () => backend().RefreshAccount(account.id));
        break;
      case 'credits':
        showCredits(account);
        break;
      case 'switch':
        switchAccount(account);
        break;
      case 'consume':
        prepareCredit(account);
        break;
      case 'export':
        setDialog({ kind: 'export', account });
        break;
    }
  };

  const importAuth = () =>
    void run(
      t('accounts:importing'),
      () => backend().ImportAuth(),
      (preview) => {
        if (!preview) return;
        if (preview.existing && !preview.unchanged) setDialog({ kind: 'import', preview });
      },
    );

  const openSettings = (tab: SettingsTab = 'general') => {
    if (state) setDialog({ kind: 'settings', tab });
  };
  const refresh = () => void run(t('common:refreshing'), () => backend().RefreshAll(), setState);
  const savePreferences = (preferences: Preferences) =>
    void run(t('common:saving'), () => backend().SavePreferences(preferences));

  return {
    state,
    dialog,
    setDialog,
    busy: busy || state?.tray_busy || '',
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
  };
}
