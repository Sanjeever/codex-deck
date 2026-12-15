import { pressControl } from '../test/press';
import { stubBackend } from '../test/backend';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App';
import type { Configuration, State } from '../bridge/api';
import { createAccount, createState } from '../test/fixtures';
import { toast } from '../notifications/Notifications';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('托盘操作期间停用窗口业务操作，结束后恢复', async () => {
  const state = createState({ accounts: [createAccount()], tray_busy: '正在切换账号' });
  let update!: (value: State) => void;
  stubBackend({ SetAutomaticPaused: vi.fn(async () => {}), GetState: vi.fn(async () => state) });
  vi.stubGlobal('runtime', {
    EventsOnMultiple: (event: string, callback: (value: State) => void) => {
      if (event === 'deck:state') update = callback;
      return () => {};
    },
  });
  try {
    render(<App />);
    await act(async () => {});
    expect((screen.getByRole('button', { name: '设置' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '添加账号' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.getByText('正在切换账号').getAttribute('role')).toBe('status');
    await act(async () => {
      update({ ...state, tray_busy: '' });
    });
    expect((screen.getByRole('button', { name: '设置' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  } finally {
    cleanup();
    toast.clear();
    vi.unstubAllGlobals();
  }
});

it('托盘切换请求打开文件存储确认，确认后才修改 CLI', async () => {
  const account = createAccount({ id: 'target', email: 'target@example.test' });
  const state = createState({ accounts: [account], cli_store: 'keyring' });
  let request!: (id: string) => void;
  const switchAccount = vi.fn(async () => ({ cli_daemon_running: false }));
  stubBackend({
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => state),
    Switch: switchAccount,
  });
  vi.stubGlobal('runtime', {
    EventsOnMultiple: (event: string, callback: (id: string) => void) => {
      if (event === 'deck:tray-switch') request = callback;
      return () => {};
    },
  });
  try {
    render(<App />);
    await act(async () => {});
    await act(async () => {
      request('target');
    });
    expect(screen.getByRole('heading', { name: '切换账号' })).toBeTruthy();
    expect(screen.getByText(/CLI 当前使用 keyring 存储/)).toBeTruthy();
    expect(switchAccount).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '确认切换' }));
    });
    expect(switchAccount).toHaveBeenCalledExactlyOnceWith('target', true);
  } finally {
    cleanup();
    toast.clear();
    vi.unstubAllGlobals();
  }
});

it('首次使用仅显示一个添加入口，登录完成直接更新账号列表', async () => {
  let state = createState();
  const account = {
    id: 'new',
    account_id: 'workspace',
    email: 'new@example.test',
    alias: '',
    plan: '',
    current: false,
    auth_error: '',
    usage: null,
    credits: null,
    usage_error: '',
    credits_error: '',
    pending_reset: null,
  };
  const beginLogin = vi.fn(async () => ({ id: 'login' }));
  stubBackend({
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => state),
    BeginLogin: beginLogin,
    WaitLogin: vi.fn(async () => {
      state = { ...state, accounts: [account] };
    }),
    RefreshAll: vi.fn(async () => state),
  });
  try {
    render(<App />);
    await act(async () => {});
    expect(screen.getAllByRole('button', { name: '添加账号' })).toHaveLength(1);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '添加账号' }));
    });
    expect(beginLogin).toHaveBeenCalledExactlyOnceWith('');
    expect(screen.getByText(account.email)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  } finally {
    cleanup();
    toast.clear();
    vi.unstubAllGlobals();
  }
});

it('发现新版本不自动弹窗，设置入口可查看更新并主动打开安装确认', async () => {
  const state = createState({ build_info: { version: '1.0.0', commit: '', development: false } });
  state.update = { ...state.update, version: '2.0.0', notes: '更新说明' };
  const install = vi.fn();
  const openURL = vi.fn();
  vi.stubGlobal('runtime', { BrowserOpenURL: openURL, EventsOnMultiple: vi.fn() });
  stubBackend({
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => state),
    GetAutoStart: vi.fn(async () => false),
    InstallUpdate: install,
  });
  try {
    render(<App />);
    await act(async () => {});
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByLabelText('有可用更新')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '设置' }));
    });
    expect(screen.getByRole('tab', { name: '关于' }).getAttribute('aria-selected')).toBe('true');
    const projectURL = 'https://github.com/Sanjeever/codex-deck';
    expect(fireEvent.click(screen.getByRole('link', { name: projectURL }))).toBe(false);
    expect(openURL).toHaveBeenCalledExactlyOnceWith(projectURL);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '新版本 v2.0.0' }));
    });
    expect(screen.getByRole('heading', { name: '更新程序' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '下载并安装' })).toBeTruthy();
    expect(install).not.toHaveBeenCalled();
    expect(
      await within(screen.getByRole('region', { name: '更新日志' })).findByText('更新说明'),
    ).toBeTruthy();
    expect(screen.getByText('更新说明').closest('details')).toBeNull();
  } finally {
    cleanup();
    toast.clear();
    vi.unstubAllGlobals();
  }
});

it('工作区切换保留账号搜索与设置草稿，会话刷新不暂停或调用账号接口', async () => {
  vi.useFakeTimers();
  const state = createState({
    accounts: [
      {
        id: 'isolated',
        account_id: 'workspace',
        email: 'test@example.test',
        alias: '',
        plan: '',
        current: false,
        auth_error: '',
        usage: null,
        credits: null,
        usage_error: '',
        credits_error: '',
        pending_reset: null,
      },
    ],
  });
  const api = {
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => state),
    RefreshAll: vi.fn(async () => state),
    BeginLogin: vi.fn(),
    GetAutoStart: vi.fn(async () => false),
    ListSessions: vi.fn(async () => ({
      sessions: [],
      projects: [],
      dates: [],
      source: 'D:/isolated/sessions',
      missing: false,
      next_cursor: '',
      issues: [],
    })),
  };
  stubBackend(api);
  try {
    render(<App />);
    await act(async () => {
      await Promise.resolve();
    });
    const accountSearch = screen.getByRole('textbox', { name: '搜索账号' }) as HTMLInputElement;
    const sessionsButton = screen.getByRole('button', { name: '会话' });
    fireEvent.change(accountSearch, { target: { value: '保留搜索' } });
    const pausedCalls = api.SetAutomaticPaused.mock.calls.length,
      stateCalls = api.GetState.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '会话' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText('D:/isolated/sessions')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'r', ctrlKey: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
    expect(api.SetAutomaticPaused.mock.calls.length).toBe(pausedCalls);
    expect(api.GetState.mock.calls.length).toBe(stateCalls);
    expect(api.RefreshAll).not.toHaveBeenCalled();
    expect(api.BeginLogin).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '账号' }));
    expect(accountSearch.value).toBe('保留搜索');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '设置' }));
      await Promise.resolve();
    });
    pressControl(screen.getByRole('tab', { name: '备份' }));
    const address = screen.getByRole('textbox', { name: 'WebDAV 目录地址' }) as HTMLInputElement;
    fireEvent.change(address, { target: { value: 'https://example.test/draft/' } });
    fireEvent.click(sessionsButton);
    expect(address.value).toBe('https://example.test/draft/');
    expect(screen.getByRole('dialog')).toBeTruthy();
  } finally {
    cleanup();
    toast.clear();
    vi.unstubAllGlobals();
  }
});

it('后端自动请求期间仍能打开设置，状态更新不关闭弹窗或覆盖输入', async () => {
  vi.useFakeTimers();
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  const state = createState({
    preferences: { privacy: false, sort: '', low_quota_notify: false, low_quota_threshold: 0 },
    next_refresh_at: new Date().toISOString(),
    auto_refreshing: true,
  });
  let update!: (value: State) => void;
  const api = {
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => state),
    WakeAutomatic: vi.fn(async () => {}),
    GetAutoStart: vi.fn(async () => false),
  };
  stubBackend(api);
  vi.stubGlobal('runtime', {
    EventsOnMultiple: (event: string, callback: (value: State) => void) => {
      if (event === 'deck:state') update = callback;
      return () => {};
    },
  });
  try {
    render(<App />);
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole('button', { name: '正在自动刷新' })).toBeTruthy();
    expect((screen.getByRole('button', { name: '设置' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '设置' }));
      await Promise.resolve();
    });
    expect(screen.getByRole('switch', { name: '低额度通知' })).toBeTruthy();
    await act(async () => {
      pressControl(screen.getByRole('tab', { name: '备份' }));
    });
    const address = screen.getByRole('textbox', { name: 'WebDAV 目录地址' });
    fireEvent.change(address, { target: { value: 'https://example.test/backup/' } });
    await act(async () => {
      update({
        ...state,
        auto_refreshing: false,
        next_refresh_at: new Date(Date.now() + 300_000).toISOString(),
      });
      await Promise.resolve();
    });
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect((address as HTMLInputElement).value).toBe('https://example.test/backup/');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600_000);
    });
    expect(api.SetAutomaticPaused).toHaveBeenLastCalledWith(true);
  } finally {
    cleanup();
    toast.clear();
    vi.unstubAllGlobals();
  }
});

it('隐私模式在账号行、提示和菜单标签中隐藏邮箱与工作区', async () => {
  const account = {
    id: 'record',
    account_id: 'workspace-sensitive',
    email: 'private@example.test',
    alias: '',
    plan: 'plus',
    current: true,
    auth_error: '',
    usage: null,
    credits: null,
    usage_error: '查询 private@example.test workspace-sensitive 失败',
    credits_error: '',
    pending_reset: null,
  };
  const state = createState({
    preferences: { privacy: true, sort: '', low_quota_notify: false, low_quota_threshold: 0 },
    accounts: [account],
    next_refresh_at: new Date(Date.now() + 300_000).toISOString(),
  });
  stubBackend({ SetAutomaticPaused: vi.fn(async () => {}), GetState: vi.fn(async () => state) });
  try {
    const view = render(<App />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(view.container.innerHTML).not.toContain(account.email);
    expect(view.container.innerHTML).not.toContain(account.account_id);
    expect(document.body.innerHTML).not.toContain(account.email);
    expect(document.body.innerHTML).not.toContain(account.account_id);
    expect(screen.getByRole('button', { name: '隐私' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '账号 record 操作' })).toBeTruthy();
  } finally {
    cleanup();
    toast.clear();
    vi.unstubAllGlobals();
  }
});

it('设置保存直接更新按钮状态，失败仅在页内显示并保留输入', async () => {
  vi.useFakeTimers();
  let state = createState();
  const save = vi.fn(async (config: Configuration) => {
    state = {
      ...state,
      settings: config.settings,
      network: config.network,
      preferences: { ...state.preferences, ...config.preferences },
    };
    return { configuration: config, section: '', error: '' };
  });
  stubBackend({
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => state),
    GetAutoStart: vi.fn(async () => false),
    SaveConfiguration: save,
  });
  try {
    render(<App />);
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '设置' }));
      await Promise.resolve();
    });
    await act(async () => {
      pressControl(screen.getByRole('tab', { name: '备份' }));
    });
    const address = screen.getByRole('textbox', { name: 'WebDAV 目录地址' }) as HTMLInputElement;
    fireEvent.change(address, { target: { value: 'https://example.test/backup/' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '保存更改' }));
      await Promise.resolve();
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect((screen.getByRole('button', { name: '保存更改' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(address.value).toBe('https://example.test/backup/');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(screen.queryByText('设置已保存')).toBeNull();
    expect(screen.getByRole('dialog')).toBeTruthy();
    save.mockRejectedValueOnce(new Error('设置写入失败'));
    fireEvent.change(address, { target: { value: 'https://example.test/changed/' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '保存更改' }));
      await Promise.resolve();
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe('设置写入失败');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe('设置写入失败');
    expect(address.value).toBe('https://example.test/changed/');
    expect(screen.getByRole('dialog')).toBeTruthy();
  } finally {
    cleanup();
    toast.clear();
    vi.unstubAllGlobals();
  }
});

it('配置加载失败保留错误和重试入口，重试成功后恢复界面', async () => {
  vi.useFakeTimers();
  const state = createState();
  const getState = vi.fn<() => Promise<State>>().mockRejectedValue(new Error('配置 JSON 损坏'));
  stubBackend({ SetAutomaticPaused: vi.fn(async () => {}), GetState: getState });
  try {
    render(<App />);
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(screen.getByRole('alert').textContent).toBe('配置 JSON 损坏');
    getState.mockResolvedValue(state);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '重试加载' }));
      await Promise.resolve();
    });
    expect(screen.queryByText('配置 JSON 损坏')).toBeNull();
    expect((screen.getByRole('button', { name: '设置' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  } finally {
    cleanup();
    toast.clear();
    vi.unstubAllGlobals();
  }
});

it('当前账号的删除菜单禁用，确认期间成为当前账号也禁用删除', async () => {
  const current = {
    id: 'current',
    account_id: 'workspace',
    email: 'current@example.test',
    alias: '',
    plan: '',
    current: true,
    auth_error: '',
    usage: null,
    credits: null,
    usage_error: '',
    credits_error: '',
    pending_reset: null,
  };
  const other = {
    ...current,
    id: 'other',
    account_id: 'other-workspace',
    email: 'other@example.test',
    current: false,
  };
  const state = createState({ accounts: [current, other] });
  let update!: (value: State) => void;
  const remove = vi.fn(async () => {});
  stubBackend({
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => state),
    Delete: remove,
  });
  vi.stubGlobal('runtime', {
    EventsOnMultiple: (event: string, callback: (value: State) => void) => {
      if (event === 'deck:state') update = callback;
      return () => {};
    },
  });
  try {
    render(<App />);
    await act(async () => {
      await Promise.resolve();
    });
    pressControl(screen.getByRole('button', { name: 'current@example.test 操作' }));
    expect(screen.getByRole('menuitem', { name: '删除' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    pressControl(screen.getByRole('button', { name: 'other@example.test 操作' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '删除' }));
    expect((screen.getByRole('button', { name: '删除' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    await act(async () => {
      update({
        ...state,
        accounts: [
          { ...current, current: false },
          { ...other, current: true },
        ],
      });
    });
    expect(screen.getByText('当前账号不能删除')).toBeTruthy();
    expect((screen.getByRole('button', { name: '删除' }) as HTMLButtonElement).disabled).toBe(true);
    expect(remove).not.toHaveBeenCalled();
  } finally {
    cleanup();
    toast.clear();
    vi.unstubAllGlobals();
  }
});

it('自启动从系统读取，编辑先保留草稿，保存失败保留待保存修改', async () => {
  const state = createState();
  let systemEnabled = false;
  let finish!: (value: boolean) => void;
  const get = vi.fn(async () => systemEnabled);
  const set = vi.fn<(enabled: boolean) => Promise<boolean>>().mockImplementationOnce(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
  );
  stubBackend({
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => state),
    GetAutoStart: get,
    SetAutoStart: set,
  });
  try {
    render(<App />);
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '设置' }));
      await Promise.resolve();
    });
    const toggle = screen.getByRole('switch', { name: '开机自启动' }) as HTMLInputElement;
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    await act(async () => {
      fireEvent.click(toggle);
      await Promise.resolve();
    });
    expect(set).not.toHaveBeenCalled();
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '保存更改' }));
    });
    expect(set).toHaveBeenCalledWith(true);
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(toggle.disabled).toBe(true);
    await act(async () => {
      systemEnabled = true;
      finish(true);
      await Promise.resolve();
    });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    set.mockRejectedValueOnce(new Error('系统拒绝修改启动项'));
    await act(async () => {
      fireEvent.click(toggle);
      await Promise.resolve();
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '保存更改' }));
    });
    expect(set).toHaveBeenLastCalledWith(false);
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toContain(
      '系统拒绝修改启动项',
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '放弃更改' }));
    });
    systemEnabled = false;
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '设置' }));
      await Promise.resolve();
    });
    expect(
      (screen.getByRole('switch', { name: '开机自启动' }) as HTMLElement).getAttribute(
        'aria-checked',
      ),
    ).toBe('false');
    expect(get).toHaveBeenCalledTimes(2);
  } finally {
    cleanup();
    toast.clear();
    vi.unstubAllGlobals();
  }
});

it('读取自启动状态失败可重试，不清空设置输入', async () => {
  const state = createState();
  const get = vi
    .fn<() => Promise<boolean>>()
    .mockRejectedValueOnce(new Error('读取启动项失败'))
    .mockResolvedValue(false);
  stubBackend({
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => state),
    GetAutoStart: get,
  });
  try {
    render(<App />);
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '设置' }));
      await Promise.resolve();
    });
    const toggle = screen.getByRole('switch', { name: '开机自启动' }) as HTMLInputElement;
    expect(toggle.disabled).toBe(true);
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe(
      '读取启动项失败',
    );
    await act(async () => {
      pressControl(screen.getByRole('tab', { name: '备份' }));
    });
    const input = screen.getByRole('textbox', { name: 'WebDAV 目录地址' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'https://example.test/backup/' } });
    await act(async () => {
      pressControl(screen.getByRole('tab', { name: '常规' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '重试读取' }));
      await Promise.resolve();
    });
    expect((screen.getByRole('switch', { name: '开机自启动' }) as HTMLInputElement).disabled).toBe(
      false,
    );
    await act(async () => {
      pressControl(screen.getByRole('tab', { name: '备份' }));
    });
    expect(
      (screen.getByRole('textbox', { name: 'WebDAV 目录地址' }) as HTMLInputElement).value,
    ).toBe('https://example.test/backup/');
  } finally {
    cleanup();
    toast.clear();
    vi.unstubAllGlobals();
  }
});
