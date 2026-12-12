import { pressControl } from '../test/press';
import { stubBackend } from '../test/backend';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { toast } from '../notifications/Notifications';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../app/App';
import type { State } from '../bridge/api';
import { createAccount, createState } from '../test/fixtures';

afterEach(() => {
  cleanup();
  toast.clear();
  vi.unstubAllGlobals();
});

async function press(name: string) {
  await act(async () => {
    pressControl(screen.getByRole('button', { name }));
  });
}

async function openMenu(name: string) {
  await press('account@example.test 操作');
  await act(async () => {
    fireEvent.click(screen.getByRole('menuitem', { name }));
  });
}

it('别名草稿不被后台推送覆盖，保存失败后可以继续编辑', async () => {
  const account = createAccount({ alias: '原别名' });
  const state = createState({ accounts: [account] });
  let update!: (value: State) => void;
  const Rename = vi.fn().mockRejectedValueOnce(new Error('保存失败')).mockResolvedValue(undefined);
  stubBackend({
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => state),
    Rename,
  });
  vi.stubGlobal('runtime', {
    EventsOnMultiple: (event: string, callback: (value: State) => void) => {
      if (event === 'deck:state') update = callback;
      return () => {};
    },
  });
  render(<App />);
  await act(async () => {});
  await press('原别名 操作');
  await act(async () => {
    fireEvent.click(screen.getByRole('menuitem', { name: '编辑别名' }));
  });
  const input = screen.getByRole('textbox', { name: '别名' }) as HTMLInputElement;
  fireEvent.change(input, { target: { value: '新别名' } });
  await act(async () => {
    update({ ...state, accounts: [{ ...account, alias: '远端别名' }] });
  });
  expect(input.value).toBe('新别名');
  await press('保存');
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(input.value).toBe('新别名');
  fireEvent.change(input, { target: { value: '最终别名' } });
  await press('保存');
  expect(Rename).toHaveBeenLastCalledWith(account.id, '最终别名');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('等待浏览器登录时可取消，不把主动取消显示成登录失败', async () => {
  let rejectLogin!: (error: Error) => void;
  const WaitLogin = vi.fn(
    () =>
      new Promise<void>((_resolve, reject) => {
        rejectLogin = reject;
      }),
  );
  const CancelLogin = vi.fn(async () => {
    rejectLogin(new Error('登录已取消'));
  });
  const RefreshAll = vi.fn();
  stubBackend({
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => createState()),
    BeginLogin: vi.fn(async () => ({ id: 'login-session' })),
    WaitLogin,
    CancelLogin,
    RefreshAll,
  });
  render(<App />);
  await act(async () => {});
  await press('添加账号');
  expect(screen.getByText('等待浏览器授权')).toBeTruthy();
  await press('取消');
  expect(CancelLogin).toHaveBeenCalledWith('login-session');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('登录失败')).toBeNull();
  expect(RefreshAll).not.toHaveBeenCalled();
});

it.each([false, true])(
  '恢复预览隐藏身份并按需提示重新导入，移除当前账号=%s',
  async (removesCurrent) => {
    const state = createState({
      settings: {
        webdav_url: 'https://example.test/backup',
        webdav_username: '',
        webdav_password: '',
      },
    });
    state.preferences.privacy = true;
    const CancelRestore = vi.fn(async () => {});
    const Restore = vi.fn();
    const file = {
      id: 'codex-deck/backup.json',
      name: 'backup.json',
      hostname: 'MacBook',
      created_at: null,
      modified_at: null,
      size: 1024,
      legacy: false,
    };
    const preview = {
      id: 'preview',
      file,
      accounts: 1,
      webdav_url: state.settings.webdav_url,
      modified_at: null,
      added: [createAccount()],
      removed: [],
      removes_current: removesCurrent,
    };
    stubBackend({
      SetAutomaticPaused: vi.fn(async () => {}),
      GetState: vi.fn(async () => state),
      GetAutoStart: vi.fn(async () => false),
      ListBackups: vi.fn(async () => [file]),
      PrepareRestore: vi.fn(async () => preview),
      CancelRestore,
      Restore,
    });
    render(<App />);
    await act(async () => {});
    await press('设置');
    await act(async () => {
      pressControl(screen.getByRole('tab', { name: '备份' }));
    });
    await press('恢复备份');
    await press('选择 MacBook 的备份，未知，backup.json');
    expect(screen.getByText('新增账号')).toBeTruthy();
    expect(!!screen.queryByText('CLI 当前账号将移出列表，刷新账号或重启应用后会重新导入。')).toBe(
      removesCurrent,
    );
    expect(screen.getByRole('dialog').innerHTML).not.toContain('account@example.test');
    expect(screen.getByRole('dialog').innerHTML).not.toContain('workspace');
    await press('取消');
    expect(CancelRestore).toHaveBeenCalledTimes(1);
    expect(Restore).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  },
);

it('备份列表分批展示，选中后下载，可返回列表选择旧版备份并确认恢复', async () => {
  const state = createState({
    settings: {
      webdav_url: 'https://example.test/backup',
      webdav_username: '',
      webdav_password: '',
    },
  });
  const files = Array.from({ length: 26 }, (_, i) => ({
    id: `codex-deck/${i}.json`,
    name: `${i}.json`,
    hostname: i === 25 ? '' : `设备${i}`,
    created_at: null,
    modified_at: null,
    size: 2048,
    legacy: i === 25,
  }));
  const preview = (index: number) => ({
    id: `preview-${index}`,
    file: files[index],
    accounts: 0,
    webdav_url: state.settings.webdav_url,
    modified_at: null,
    added: [],
    removed: [],
    removes_current: false,
  });
  const ListBackups = vi.fn(async () => files);
  const PrepareRestore = vi
    .fn()
    .mockRejectedValueOnce(new Error('文件已删除'))
    .mockResolvedValueOnce(preview(0))
    .mockResolvedValueOnce(preview(25));
  const CancelRestore = vi.fn(async () => {});
  const Restore = vi.fn(async () => {});
  stubBackend({
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => state),
    GetAutoStart: vi.fn(async () => false),
    ListBackups,
    PrepareRestore,
    CancelRestore,
    Restore,
  });
  render(<App />);
  await act(async () => {});
  await press('设置');
  await act(async () => {
    pressControl(screen.getByRole('tab', { name: '备份' }));
  });
  await press('恢复备份');
  expect(ListBackups).toHaveBeenCalledTimes(1);
  expect(PrepareRestore).not.toHaveBeenCalled();
  expect(Restore).not.toHaveBeenCalled();
  expect(screen.queryByText('旧版备份 · 25.json')).toBeNull();
  await press('显示更多');
  expect(screen.getByText('旧版备份 · 25.json')).toBeTruthy();
  await press('选择 设备0 的备份，未知，0.json');
  expect(screen.getByRole('alert').textContent).toBe('文件已删除');
  expect(screen.getByRole('heading', { name: '选择备份' })).toBeTruthy();
  expect(Restore).not.toHaveBeenCalled();
  await press('选择 设备0 的备份，未知，0.json');
  expect(PrepareRestore).toHaveBeenLastCalledWith(files[0].id);
  await press('返回列表');
  expect(CancelRestore).toHaveBeenCalledTimes(1);
  await press('显示更多');
  await press('选择 未知设备 的备份，未知，25.json');
  expect(PrepareRestore).toHaveBeenLastCalledWith(files[25].id);
  expect(screen.getByText('未知设备 · 未知')).toBeTruthy();
  expect(Restore).not.toHaveBeenCalled();
  await press('确认替换');
  expect(Restore).toHaveBeenCalledExactlyOnceWith('preview-25');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('空备份列表可刷新，刷新失败保留列表并显示错误', async () => {
  const state = createState({
    settings: {
      webdav_url: 'https://example.test/backup',
      webdav_username: '',
      webdav_password: '',
    },
  });
  const ListBackups = vi
    .fn()
    .mockResolvedValueOnce([])
    .mockRejectedValueOnce(new Error('目录读取失败'));
  stubBackend({
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => state),
    GetAutoStart: vi.fn(async () => false),
    ListBackups,
  });
  render(<App />);
  await act(async () => {});
  await press('设置');
  await act(async () => {
    pressControl(screen.getByRole('tab', { name: '备份' }));
  });
  await press('恢复备份');
  expect(screen.getByText('暂无远端备份')).toBeTruthy();
  await press('刷新列表');
  expect(screen.getByRole('alert').textContent).toBe('目录读取失败');
  expect(screen.getByText('暂无远端备份')).toBeTruthy();
});

it('重置卡消费失败后沿用原请求重试，查询失败时回到卡片详情', async () => {
  const account = createAccount();
  const state = createState({ accounts: [account] });
  const PrepareConsume = vi.fn(async () => ({
    id: 'request-id',
    credit_id: 'credit-id',
    started: false,
    result: null,
  }));
  const Consume = vi
    .fn()
    .mockRejectedValueOnce(new Error('连接中断'))
    .mockResolvedValue({ code: 'reset', windows_reset: 1, refresh_error: '查询失败' });
  stubBackend({
    SetAutomaticPaused: vi.fn(async () => {}),
    GetState: vi.fn(async () => state),
    PrepareConsume,
    Consume,
  });
  render(<App />);
  await act(async () => {});
  await openMenu('使用重置卡');
  await press('确认使用');
  expect(screen.getByRole('dialog')).toBeTruthy();
  await press('重试原请求');
  expect(PrepareConsume).toHaveBeenCalledTimes(1);
  expect(Consume.mock.calls).toEqual([
    [account.id, 'request-id'],
    [account.id, 'request-id'],
  ]);
  expect(within(screen.getByRole('dialog')).getByRole('heading', { name: '重置卡' })).toBeTruthy();
  expect(screen.getByText('刷新失败：查询失败')).toBeTruthy();
});
