import { pressControl } from '../test/press';
import { stubBackend } from '../test/backend';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { privateText } from '../accounts/accounts';
import type { SessionEvent, SessionListPage, SessionReadPage, SessionSummary } from '../bridge/api';
import { SessionBrowser } from './SessionBrowser';
import MarkdownMessage from './MarkdownMessage';
import { useSessionBrowser } from './useSessionBrowser';

const summary = (id = 'one'): SessionSummary => ({
  id,
  title: `请求 ${id}`,
  project: '/project',
  updated_at: '2026-10-13T08:00:00Z',
  models: ['recorded-model'],
  turn_count: 2,
  tool_count: 1,
});
const listPage = (sessions = [summary()]): SessionListPage => ({
  sessions,
  projects: ['/project'],
  dates: ['2026-10-13'],
  source: 'D:/isolated/sessions',
  missing: false,
  next_cursor: '',
  issues: [],
});
const event = (id = 'e1', text = '用户正文', kind = 'user'): SessionEvent => ({
  id,
  turn: 1,
  kind,
  text,
  text_cursor: 0,
});
const detailPage = (id = 'one', events = [event()]): SessionReadPage => ({
  session: summary(id),
  revision: 'r1',
  events,
  turns: [
    { number: 1, event_id: events[0]?.id ?? 'e1' },
    { number: 2, event_id: 'later' },
  ],
  next_cursor: '',
  issues: [],
});
function Harness({
  privacy = false,
  active = true,
  keyboardEnabled = true,
}: {
  privacy?: boolean;
  active?: boolean;
  keyboardEnabled?: boolean;
}) {
  const browser = useSessionBrowser(active);
  return (
    <SessionBrowser
      browser={browser}
      active={active}
      keyboardEnabled={keyboardEnabled}
      safeText={(text) =>
        privateText(text, privacy, [{ email: 'test@example.test', account_id: 'workspace-secret' }])
      }
    />
  );
}
const flush = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
let api: {
  CancelSessionRequest: ReturnType<typeof vi.fn>;
  ListSessions: ReturnType<typeof vi.fn>;
  ReadSession: ReturnType<typeof vi.fn>;
  FindSessionMatches: ReturnType<typeof vi.fn>;
  ReadSessionText: ReturnType<typeof vi.fn>;
};
beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    value: vi.fn(),
  });
  api = {
    CancelSessionRequest: vi.fn(async () => {}),
    ListSessions: vi.fn(async () => listPage()),
    ReadSession: vi.fn(async (query) => detailPage(query.id)),
    FindSessionMatches: vi.fn(async () => ({ matches: [], next_cursor: '', issues: [] })),
    ReadSessionText: vi.fn(async () => ({ text: '下一段真实输出', next_offset: 0 })),
  };
  stubBackend(api);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

it('只在展开文件后按事件和路径读取记录中的补丁', async () => {
  api.ReadSession.mockImplementation(async ({ filter }) =>
    filter === 'changes'
      ? detailPage('one', [
          { ...event('patch', '', 'tool'), changes: [{ type: 'update', path: 'src/index.ts' }] },
        ])
      : detailPage(),
  );
  api.ReadSessionText.mockResolvedValue({ text: '- old\n+ new', next_offset: 0 });
  render(<Harness />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 one/ }));
  await flush();
  fireEvent.click(screen.getByRole('button', { name: '变更' }));
  await flush();
  expect(screen.getByText('src/index.ts')).toBeTruthy();
  expect(api.ReadSessionText).not.toHaveBeenCalled();
  const details = document.querySelector<HTMLDetailsElement>('.session-changes details')!;
  details.open = true;
  fireEvent(details, new Event('toggle'));
  await flush();
  expect(api.ReadSessionText).toHaveBeenCalledWith({
    id: 'one',
    event_id: 'patch',
    change_path: 'src/index.ts',
    offset: 0,
    revision: 'r1',
  });
  expect(screen.getByText('+ new').className).toBe('addition');
  fireEvent.click(screen.getByRole('button', { name: '文件演进' }));
  await flush();
  api.ReadSessionText.mockClear();
  fireEvent.click(screen.getByRole('button', { name: /src\/index.ts · 第 1 轮/ }));
  await flush();
  expect(api.ReadSessionText).toHaveBeenCalledWith(
    expect.objectContaining({ event_id: 'patch', change_path: 'src/index.ts' }),
  );
});

it('对话 Markdown 保留格式和代码，禁用外部资源、导航和原始 HTML', () => {
  const { container } = render(
    <MarkdownMessage
      text={
        '**标题** [跳转](javascript:alert) ![截图](https://example.org/test) <img src="file:///local">\n\n```ts\nconst a = 1\n```'
      }
    />,
  );
  expect(container.querySelector('strong')?.textContent).toBe('标题');
  expect(container.querySelector('pre code')?.textContent).toContain('const a = 1');
  expect(container.querySelector('a,img,[src],[href]')).toBeNull();
});

it('会话菜单复制真实恢复命令，复制本轮使用全文并沿用隐私规则', async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const command = 'codex resume 9fb19d9b-42a9-4346-a9d0-27c242de94df';
  api.ReadSession.mockResolvedValue({
    ...detailPage('one', [event('e1', 'test@example.test workspace-secret')]),
    session: { ...summary(), resume_command: command },
  });
  render(<Harness privacy />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 one/ }));
  await flush();
  pressControl(screen.getByRole('button', { name: '继续会话' }));
  await flush();
  fireEvent.click(screen.getByRole('menuitem', { name: '复制恢复命令' }));
  await flush();
  expect(writeText).toHaveBeenLastCalledWith(command);
  fireEvent.click(screen.getByRole('button', { name: '复制本轮' }));
  await flush();
  expect(api.ReadSession).toHaveBeenLastCalledWith({
    id: 'one',
    filter: 'chat',
    cursor: '',
    event_id: 'e1',
  });
  expect(writeText).toHaveBeenLastCalledWith('## 第 1 轮\n\n### 你\n\n••••@•••• ••••••••');
  pressControl(screen.getByRole('button', { name: '会话操作' }));
  await flush();
  fireEvent.click(screen.getByRole('menuitem', { name: '复制对话' }));
  await flush();
  expect(writeText).toHaveBeenLastCalledWith(
    '# 请求 one\n\n## 第 1 轮\n\n### 你\n\n••••@•••• ••••••••',
  );
  Reflect.deleteProperty(navigator, 'clipboard');
});

it('切换会话时取消旧对话复制，缺少真实 ID 时停用恢复命令', async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  api.ListSessions.mockResolvedValue(listPage([summary(), summary('two')]));
  render(<Harness />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 one/ }));
  await flush();
  pressControl(screen.getByRole('button', { name: '继续会话' }));
  await flush();
  expect(screen.getByRole('menuitem', { name: '复制恢复命令' }).getAttribute('aria-disabled')).toBe(
    'true',
  );
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  await flush();
  pressControl(screen.getByRole('button', { name: '会话操作' }));
  await flush();
  let finish!: (page: SessionReadPage) => void;
  api.ReadSession.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  fireEvent.click(screen.getByRole('menuitem', { name: '复制对话' }));
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 two/ }));
  await flush();
  await act(async () => {
    finish(detailPage());
  });
  expect(writeText).not.toHaveBeenCalled();
  Reflect.deleteProperty(navigator, 'clipboard');
});

it('先显示近期预览，完整列表替换预览，输入搜索元数据，回车后分批搜索正文', async () => {
  let finish!: (page: SessionListPage) => void;
  api.ListSessions.mockResolvedValueOnce({ ...listPage(), partial: true })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce(listPage([]))
    .mockResolvedValueOnce({ ...listPage(), next_cursor: 'scan' })
    .mockResolvedValueOnce(listPage([summary('two')]));
  render(<Harness />);
  await flush();
  expect(screen.getByRole('button', { name: /请求 one/ })).toBeTruthy();
  await act(async () => finish(listPage([summary('three')])));
  expect(screen.queryByRole('button', { name: /请求 one/ })).toBeNull();
  const input = screen.getByRole('textbox', { name: '搜索全部会话' });
  fireEvent.change(input, { target: { value: 'term' } });
  await flush(100);
  expect(api.ListSessions.mock.calls.at(-1)?.[0].scope).toBe('metadata');
  fireEvent.keyDown(input, { key: 'Enter' });
  await flush();
  expect(api.ListSessions.mock.calls.at(-1)?.[0]).toMatchObject({
    scope: 'content',
    cursor: 'scan',
  });
  expect(screen.getAllByRole('button', { name: /请求/ })).toHaveLength(2);
});

it('列表方向键只移动焦点，Enter 才读取详情，停用期间不响应导航', async () => {
  api.ListSessions.mockResolvedValue(listPage([summary(), summary('two')]));
  const view = render(<Harness />);
  await flush();
  const input = screen.getByRole('textbox', { name: '搜索全部会话' });
  input.focus();
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  const first = screen.getByRole('button', { name: /请求 one/ });
  const second = screen.getByRole('button', { name: /请求 two/ });
  expect(document.activeElement).toBe(first);
  view.rerender(<Harness keyboardEnabled={false} />);
  fireEvent.keyDown(first, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(first);
  view.rerender(<Harness />);
  fireEvent.keyDown(first, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(second);
  fireEvent.keyDown(second, { key: 'ArrowUp' });
  expect(document.activeElement).toBe(first);
  expect(api.ReadSession).not.toHaveBeenCalled();
  fireEvent.keyDown(first, { key: 'ArrowDown' });
  fireEvent.keyDown(second, { key: 'Enter' });
  await flush(20);
  expect(api.ReadSession).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'two' }));
});

it('查找键盘跳转保留输入焦点并读取后续匹配，Esc 关闭后恢复按钮焦点', async () => {
  api.FindSessionMatches.mockResolvedValueOnce({
    matches: [
      { event_id: 'e1', turn: 1, snippet: 'needle one', text_offset: 0 },
      { event_id: 'later', turn: 2, snippet: 'needle two', text_offset: 0 },
    ],
    next_cursor: 'next',
    issues: [],
  }).mockResolvedValueOnce({
    matches: [{ event_id: 'last', turn: 3, snippet: 'needle three', text_offset: 0 }],
    next_cursor: '',
    issues: [],
  });
  api.ReadSession.mockImplementation(async (query) =>
    detailPage(query.id, [event(query.event_id || 'e1', '正文')]),
  );
  const view = render(<Harness />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 one/ }));
  await flush(20);
  fireEvent.click(screen.getByRole('button', { name: '查找' }));
  await flush();
  const input = screen.getByRole('textbox', { name: '查找当前会话' });
  fireEvent.change(input, { target: { value: 'needle' } });
  await flush(300);
  input.focus();
  fireEvent.keyDown(input, { key: 'Enter' });
  await flush(20);
  expect(screen.getByText('1 / 2+')).toBeTruthy();
  expect(document.activeElement).toBe(input);
  expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  view.rerender(<Harness keyboardEnabled={false} />);
  fireEvent.keyDown(input, { key: 'Enter' });
  await flush(20);
  expect(screen.getByText('1 / 2+')).toBeTruthy();
  view.rerender(<Harness />);
  fireEvent.keyDown(input, { key: 'Enter' });
  await flush(20);
  expect(screen.getByText('2 / 2+')).toBeTruthy();
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
  await flush(20);
  expect(screen.getByText('1 / 2+')).toBeTruthy();
  fireEvent.keyDown(input, { key: 'Enter' });
  await flush(20);
  fireEvent.keyDown(input, { key: 'Enter' });
  await flush(20);
  expect(api.FindSessionMatches).toHaveBeenLastCalledWith(
    expect.objectContaining({ cursor: 'next' }),
  );
  expect(screen.getByText('3 / 3')).toBeTruthy();
  expect(document.activeElement).toBe(input);
  fireEvent.keyDown(input, { key: 'Escape' });
  await flush();
  expect(screen.queryByRole('textbox', { name: '查找当前会话' })).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: '查找' }));
});

it('由真实请求展示来源、选择详情、筛选和后续分页', async () => {
  api.ListSessions.mockResolvedValueOnce({
    ...listPage(),
    next_cursor: 'next-list',
  }).mockResolvedValueOnce(listPage([summary('two')]));
  api.ReadSession.mockResolvedValueOnce({
    ...detailPage(),
    next_cursor: 'next-events',
  }).mockResolvedValueOnce(detailPage('one', [event('e2', '后续回复', 'assistant')]));
  render(<Harness />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 one/ }));
  await flush();
  fireEvent.click(screen.getByRole('button', { name: '会话信息' }));
  expect(screen.getByText('D:/isolated/sessions')).toBeTruthy();
  expect(screen.getByText('用户正文')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '加载后续记录' }));
  await flush();
  expect(api.ReadSession.mock.calls[1][0].cursor).toBe('next-events');
  expect(screen.getByText('后续回复')).toBeTruthy();
  expect(api.ReadSession.mock.calls[0][0].filter).toBe('chat');
  fireEvent.click(screen.getByRole('button', { name: '加载更多会话' }));
  await flush();
  expect(api.ListSessions.mock.calls[1][0].cursor).toBe('next-list');
  expect(screen.getByRole('button', { name: /请求 two/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '按项目筛选' }));
  await flush();
  fireEvent.click(screen.getByRole('option', { name: 'project' }));
  await flush();
  expect(api.ListSessions.mock.calls.at(-1)?.[0].project).toBe('/project');
  fireEvent.click(screen.getByRole('button', { name: '活动' }));
  await flush();
  fireEvent.click(screen.getByRole('button', { name: '异常' }));
  await flush();
  expect(api.ReadSession.mock.calls.at(-1)?.[0].filter).toBe('error');
});

it('空目录、无结果、部分不可读和错误重试不伪造数据或清空筛选', async () => {
  api.ListSessions.mockRejectedValueOnce(new Error('读取权限不足'))
    .mockResolvedValueOnce({ ...listPage([]), missing: true })
    .mockResolvedValue({
      ...listPage([]),
      issues: [{ file: 'broken.jsonl', line: 3, message: 'JSON 损坏' }],
    });
  render(<Harness />);
  await flush();
  expect(screen.getByRole('alert').textContent).toBe('读取权限不足');
  fireEvent.click(screen.getByRole('button', { name: '重试读取' }));
  await flush();
  expect(screen.getByText('会话目录不存在')).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox', { name: '搜索全部会话' }), {
    target: { value: 'needle' },
  });
  await flush(300);
  expect(screen.getByText('没有匹配的会话')).toBeTruthy();
  fireEvent.click(screen.getByText('读取提示 · 1 项'));
  await flush();
  expect(screen.getByText('broken.jsonl:3 · JSON 损坏')).toBeTruthy();
  expect((screen.getByRole('textbox', { name: '搜索全部会话' }) as HTMLInputElement).value).toBe(
    'needle',
  );
});

it('清空尚未完成的全文搜索后恢复原列表和加载状态', async () => {
  api.ListSessions.mockImplementation(async ({ scope, cursor }) => {
    if (cursor) return new Promise(() => {});
    if (scope === 'content') return { ...listPage([summary('partial')]), next_cursor: 'more' };
    return listPage();
  });
  render(<Harness />);
  await flush();
  const input = screen.getByRole('textbox', { name: '搜索全部会话' });
  fireEvent.change(input, { target: { value: 'needle' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  await flush();
  expect(screen.getByText('请求 partial')).toBeTruthy();
  fireEvent.keyDown(input, { key: 'Escape' });
  await flush();
  expect(screen.getByText('请求 one')).toBeTruthy();
  expect(screen.queryByRole('status')).toBeNull();
});

it('输入期间和快速切换会话时丢弃过期结果', async () => {
  let resolveOldList!: (page: SessionListPage) => void;
  let resolveOldDetail!: (page: SessionReadPage) => void;
  api.ListSessions.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveOldList = resolve;
      }),
  ).mockResolvedValue(listPage([summary('two'), summary('three')]));
  api.ReadSession.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveOldDetail = resolve;
      }),
  ).mockImplementation(async (query) => detailPage(query.id, [event('fresh', '新的详情')]));
  render(<Harness />);
  await flush();
  fireEvent.change(screen.getByRole('textbox', { name: '搜索全部会话' }), {
    target: { value: 'new' },
  });
  await act(async () => {
    resolveOldList(listPage([summary('old')]));
    await Promise.resolve();
  });
  expect(screen.queryByRole('button', { name: /请求 old/ })).toBeNull();
  await flush(300);
  fireEvent.click(screen.getByRole('button', { name: /请求 two/ }));
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 three/ }));
  await flush();
  await act(async () => {
    resolveOldDetail(detailPage('two', [event('old', '过期正文')]));
    await Promise.resolve();
  });
  expect(screen.getByText('新的详情')).toBeTruthy();
  expect(screen.queryByText('过期正文')).toBeNull();
});

it('瀑布图按记录回放并可定位到原始事件', async () => {
  api.ReadSession.mockResolvedValue(
    detailPage('one', [
      event(),
      {
        ...event('cmd', 'output', 'tool'),
        name: 'check',
        duration_ms: 350,
        completed_at: '2026-10-13T08:00:00Z',
      },
    ]),
  );
  render(<Harness />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 one/ }));
  await flush();
  fireEvent.click(screen.getByRole('button', { name: '瀑布图' }));
  await flush();
  fireEvent.click(screen.getByRole('button', { name: '回放事件' }));
  await flush(1500);
  expect(screen.getByText('output')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '在活动中查看' }));
  await flush();
  expect(api.ReadSession.mock.calls.at(-1)?.[0]).toMatchObject({ filter: 'all', event_id: 'cmd' });
});

it('轮次地图使用完整轮次索引跳转并隐藏预览中的身份', async () => {
  const page = detailPage();
  Object.assign(page.turns[1], {
    preview: 'test@example.test',
    failed: 1,
    changes: 1,
    input_tokens: 185,
  });
  api.ReadSession.mockResolvedValue(page);
  render(<Harness privacy />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 one/ }));
  await flush();
  fireEvent.click(screen.getByRole('button', { name: '轮次地图' }));
  const map = screen.getByRole('region', { name: '轮次地图' });
  expect(map.outerHTML).not.toContain('test@example.test');
  fireEvent.click(within(map).getByRole('button', { name: /第 2 轮.*185/ }));
  await flush();
  expect(api.ReadSession.mock.calls.at(-1)?.[0].event_id).toBe('later');
});

it('会话内查找和轮次跳转可读取尚未展示的事件及长输出匹配片段', async () => {
  api.FindSessionMatches.mockResolvedValue({
    matches: [{ event_id: 'later', turn: 2, snippet: 'long needle', text_offset: 9000 }],
    next_cursor: '',
    issues: [],
  });
  api.ReadSession.mockImplementation(async (query) =>
    detailPage(query.id, [
      event(query.event_id || 'e1', query.event_id ? 'before needle' : '用户正文'),
    ]),
  );
  api.ReadSessionText.mockResolvedValue({ text: '片段 needle', next_offset: 10000 });
  render(<Harness />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 one/ }));
  await flush();
  pressControl(screen.getByRole('button', { name: '跳到对话轮次' }));
  await flush();
  fireEvent.click(screen.getByRole('menuitem', { name: '第 2 轮' }));
  await flush();
  expect(api.ReadSession.mock.calls.at(-1)?.[0].event_id).toBe('later');
  fireEvent.click(screen.getByRole('button', { name: '查找' }));
  await flush();
  fireEvent.change(screen.getByRole('textbox', { name: '查找当前会话' }), {
    target: { value: 'needle' },
  });
  await flush(300);
  expect(api.FindSessionMatches).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'one', search: 'needle', cursor: '' }),
  );
  fireEvent.click(screen.getByRole('button', { name: '下一个匹配事件' }));
  await flush();
  expect(api.ReadSessionText).toHaveBeenCalledWith({
    id: 'one',
    event_id: 'later',
    revision: 'r1',
    offset: 8960,
  });
  expect(screen.getByText('从第 8961 个字符显示')).toBeTruthy();
});

it('列表中的长输出命中直接定位匹配片段', async () => {
  api.ListSessions.mockResolvedValue(
    listPage([
      { ...summary(), match_event_id: 'later', match_text_offset: 9000, snippet: 'long needle' },
    ]),
  );
  api.ReadSession.mockResolvedValue(detailPage('one', [event('later', '原始首段', 'tool')]));
  api.ReadSessionText.mockResolvedValue({ text: '已定位 needle', next_offset: 0 });
  render(<Harness />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 one/ }));
  await flush();
  expect(api.ReadSessionText).toHaveBeenCalledWith({
    id: 'one',
    event_id: 'later',
    revision: 'r1',
    offset: 8960,
  });
  expect(screen.getByText('已定位 needle', { selector: 'pre' })).toBeTruthy();
});

it('隐私覆盖正文、摘要、路径、错误和可访问名称，高亮与 HTML 保持纯文本', async () => {
  const secret = 'test@example.test workspace-secret <img src=x onerror=alert(1)>';
  api.ListSessions.mockResolvedValue({
    ...listPage([{ ...summary(), title: secret, project: secret, snippet: secret }]),
    source: secret,
    issues: [{ file: secret, message: secret }],
  });
  api.ReadSession.mockResolvedValue({
    ...detailPage('one', [event('secret', secret)]),
    session: { ...summary(), title: secret, project: secret },
  });
  const { container } = render(<Harness privacy />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /••••@••••/ }));
  await flush();
  expect(container.textContent).not.toContain('test@example.test');
  expect(container.textContent).not.toContain('workspace-secret');
  expect(container.querySelector('img')).toBeNull();
  for (const element of container.querySelectorAll('[aria-label],[title]')) {
    expect(element.outerHTML).not.toContain('workspace-secret');
  }
});

it('工具默认折叠、未知状态准确，分段失败可显式重试', async () => {
  api.ReadSession.mockResolvedValue(
    detailPage('one', [
      {
        ...event('tool', '原始工具输出', 'tool'),
        name: 'tool',
        status: 'unknown',
        text_cursor: 8192,
      },
    ]),
  );
  api.ReadSessionText.mockRejectedValueOnce(new Error('文件已变化')).mockResolvedValue({
    text: '下一段真实输出',
    next_offset: 0,
  });
  const { container } = render(<Harness />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 one/ }));
  await flush();
  fireEvent.click(screen.getByRole('button', { name: '活动' }));
  await flush();
  const details = container.querySelector('.session-tool-event details') as HTMLDetailsElement;
  expect(details.open).toBe(false);
  expect(screen.getByText('状态未知')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '展开工具' }));
  await flush();
  expect(details.open).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '下一段内容' }));
  await flush();
  expect(screen.getByRole('alert').textContent).toContain('文件已变化');
  fireEvent.click(screen.getByRole('button', { name: '重试展开' }));
  await flush();
  expect(screen.getByText('下一段真实输出')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '折叠工具' }));
  await flush();
  expect(details.open).toBe(false);
  expect(within(screen.getByRole('region', { name: '会话详情' })).queryByText('成功')).toBeNull();
});

it('切回工作区保留列表和详情，筛选更新期间仍可阅读已有内容', async () => {
  const { rerender } = render(<Harness />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 one/ }));
  await flush();
  rerender(<Harness active={false} />);
  await flush();
  rerender(<Harness />);
  await flush();
  expect(api.ListSessions).toHaveBeenCalledTimes(1);
  expect(api.ReadSession).toHaveBeenCalledTimes(1);
  expect(screen.getByText('用户正文')).toBeTruthy();
  let resolveRefresh!: (page: SessionListPage) => void;
  api.ListSessions.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveRefresh = resolve;
      }),
  );
  fireEvent.click(screen.getByRole('button', { name: '筛选' }));
  fireEvent.change(screen.getByRole('combobox', { name: '按日期筛选' }), {
    target: { value: '2026-10-13' },
  });
  await flush();
  expect(screen.getByRole('button', { name: /请求 one/ })).toBeTruthy();
  await act(async () => {
    resolveRefresh(listPage());
    await Promise.resolve();
  });
});

it('输入变化和切换工作区会取消仍在执行的后端请求', async () => {
  api.ListSessions.mockImplementationOnce(() => new Promise(() => {}));
  const { rerender } = render(<Harness />);
  await flush();
  const oldRequest = api.ListSessions.mock.calls[0][0].request_id;
  fireEvent.change(screen.getByRole('textbox', { name: '搜索全部会话' }), {
    target: { value: 'needle' },
  });
  expect(api.CancelSessionRequest).toHaveBeenCalledWith('list', oldRequest);
  await flush(300);
  api.ReadSession.mockImplementationOnce(() => new Promise(() => {}));
  fireEvent.click(screen.getByRole('button', { name: /请求 one/ }));
  await flush();
  const detailRequest = api.ReadSession.mock.calls[0][0].request_id;
  rerender(<Harness active={false} />);
  await flush();
  expect(api.CancelSessionRequest).toHaveBeenCalledWith('detail', detailRequest);
});

it('默认只读对话，统计与查找按需展开，连续工具按组折叠', async () => {
  const tool = (id: string, status: string) => ({
    ...event(id, `工具参数 ${id}`, 'tool'),
    name: 'exec_command',
    status,
  });
  api.ReadSession.mockImplementation(async (query) =>
    detailPage(
      query.id,
      query.filter === 'chat'
        ? [event()]
        : [
            event(),
            tool('t1', 'success'),
            tool('t2', 'error'),
            { ...event('notice', '实际摘要', 'notice'), name: '上下文压缩' },
            tool('t3', 'unknown'),
          ],
    ),
  );
  const { container } = render(<Harness />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: /请求 one/ }));
  await flush();
  expect(screen.getByRole('button', { name: '对话' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.queryByText('recorded-model')).toBeNull();
  expect(screen.queryByRole('textbox', { name: '查找当前会话' })).toBeNull();
  expect(container.querySelector('.session-tool-group')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '会话信息' }));
  await flush();
  expect(screen.getByText('recorded-model')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '查找' }));
  await flush();
  expect(screen.getByRole('textbox', { name: '查找当前会话' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '活动' }));
  await flush();
  expect(container.querySelectorAll('.session-tool-group').length).toBe(1);
  expect(screen.getByText('exec_command')).toBeTruthy();
  expect(screen.getByText('1 次失败')).toBeTruthy();
  expect(screen.queryByText('工具参数 t1')).toBeNull();
  expect(screen.queryByText('实际摘要')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '展开工具' }));
  await flush();
  expect(screen.getByText('工具参数 t1')).toBeTruthy();
  expect(screen.getByText('状态未知')).toBeTruthy();
  expect(screen.queryByText('实际摘要')).toBeNull();
});

it('同名项目显示父目录，完整路径和读取问题仍可查看', async () => {
  api.ListSessions.mockResolvedValue({
    ...listPage([
      { ...summary(), project: '/work/frontend/app' },
      { ...summary('two'), project: 'D:/work/backend/app' },
    ]),
    projects: ['/work/frontend/app', 'D:/work/backend/app'],
    issues: [{ file: 'broken.jsonl', line: 3, message: 'JSON 损坏' }],
  });
  render(<Harness />);
  await flush();
  const list = within(screen.getByRole('region', { name: '会话列表' }));
  expect(list.getByTitle('/work/frontend/app').textContent).toBe('frontend/app');
  expect(list.getByTitle('D:/work/backend/app').textContent).toBe('backend/app');
  expect(screen.queryByText('broken.jsonl:3 · JSON 损坏')).toBeNull();
  fireEvent.click(screen.getByText('读取提示 · 1 项'));
  await flush();
  expect(screen.getByText('broken.jsonl:3 · JSON 损坏')).toBeTruthy();
});
