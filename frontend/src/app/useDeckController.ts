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
        else notify('error', '操作失败', text);
      } finally {
        busyRef.current = false;
        setBusy('');
      }
    },
    [pause],
  );

  const load = useCallback(
    () =>
      run('正在加载', async () => {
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
            '正在读取账号',
            () => backend().GetState(),
            (latest) => {
              const account = latest.accounts.find((account) => account.id === id);
              if (account) setDialog({ kind: 'switch', account });
              else notify('error', '无法切换账号', '账号已移除，请重新选择');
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
        notify('error', '取消登录失败', errorText(error));
        return;
      }
    }
    if (dialog?.kind === 'restore') {
      try {
        await backend().CancelRestore();
      } catch (error) {
        notify('error', '取消恢复失败', errorText(error));
        return;
      }
    }
    if (dialog?.kind === 'import') {
      try {
        await backend().CancelAuthImport();
      } catch (error) {
        notify('error', '取消导入失败', errorText(error));
        return;
      }
    }
    setDialog(null);
  };

  const login = async (target = '') => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy('正在打开浏览器');
    let loginID = '';
    try {
      await pause();
      const session = await backend().BeginLogin(target);
      loginID = session.id;
      setDialog({ kind: 'login', id: session.id });
      setBusy('等待浏览器登录');
      await backend().WaitLogin(session.id);
      setDialog(null);
      setState(await backend().RefreshAll());
    } catch (error) {
      setDialog(null);
      if (canceledLogin.current !== loginID || !loginID)
        notify('error', '登录失败', errorText(error));
    } finally {
      busyRef.current = false;
      setBusy('');
    }
  };

  const prepareCredit = (account: Account, creditID = '') =>
    void run(
      '正在准备消费',
      () =>
        backend().PrepareConsume(
          account.id,
          creditID || (pendingConsumption(account) ? account.pending_reset!.credit_id : ''),
        ),
      (request) => setDialog({ kind: 'consume', account, request }),
    );
  const showCredits = (account: Account) => {
    setDialog({ kind: 'credits', account });
    void run('正在查询重置卡', () => backend().RefreshCredits(account.id));
  };
  const switchAccount = (account: Account) => {
    if (state?.cli_store !== 'file') {
      setDialog({ kind: 'switch', account });
      return;
    }
    void run(
      '正在切换',
      () => backend().Switch(account.id, false),
      (result) =>
        notify(
          'info',
          '账号已切换',
          result.cli_daemon_running
            ? '请执行 codex app-server daemon restart 后生效'
            : '重新启动 Codex CLI 后生效',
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
        void run('正在刷新', () => backend().RefreshAccount(account.id));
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
      '正在导入账号',
      () => backend().ImportAuth(),
      (preview) => {
        if (!preview) return;
        if (preview.existing && !preview.unchanged) setDialog({ kind: 'import', preview });
      },
    );

  const openSettings = (tab: SettingsTab = 'general') => {
    if (state) setDialog({ kind: 'settings', tab });
  };
  const refresh = () => void run('正在刷新', () => backend().RefreshAll(), setState);
  const savePreferences = (preferences: Preferences) =>
    void run('正在保存', () => backend().SavePreferences(preferences));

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
