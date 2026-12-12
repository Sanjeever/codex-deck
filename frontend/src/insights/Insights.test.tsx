import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createState } from '../test/fixtures';
import { stubBackend } from '../test/backend';
import type { SessionStats } from '../bridge/api';
import { localDate } from '../sessions/SessionText';
import { analyze, dates, defaults } from './metrics';
import App from '../app/App';
import { families } from './AgentTree';

const day = localDate(new Date().toISOString());
const sample: SessionStats = {
  session: {
    id: 'one',
    project: '/test@example.test',
    title: 'task',
    models: ['fast', 'slow'],
    turn_count: 0,
    tool_count: 0,
  },
  hours: [
    {
      time: day + 'T10:00:00Z',
      model: 'fast',
      tokens: 12,
      requests: 3,
      operations: { CommandExecution: 8, FileChange: 3 },
      tools: { exec: 5, edit: 2 },
    },
    { time: day + 'T11:00:00Z', model: 'slow', requests: 2 },
  ],
};
afterEach(cleanup);

it('仅连接唯一明确的父会话，循环和重复 ID 不会重复遍历', () => {
  const node = (id: string, parent?: string) => ({
    ...sample,
    session: { ...sample.session, id, codex_id: id },
    parent,
  });
  const groups = families([
    node('p'),
    node('c', 'p'),
    node('d', 'c'),
    node('a', 'b'),
    node('b', 'a'),
    node('x'),
    node('x'),
    node('orphan', 'x'),
  ]);
  expect(groups[0].map((entry) => entry.depth)).toEqual([0, 1, 2]);
  expect(groups[1][0].node.row.session.id).toBe('orphan');
  expect(groups.flat()).toHaveLength(6);
});

it('按发生时间和模型统计，同一个工具筛选不累计其他工具', () => {
  expect(dates('2024', new Date())).toHaveLength(366);
  expect(analyze([sample], [day], { ...defaults, model: 'slow' }, 'tokens').daily.size).toBe(0);
  expect(
    analyze([sample], [day], { ...defaults, toolView: 'tools', tool: 'edit' }, 'tools').total,
  ).toBe(2);
  expect(analyze([sample], [day], defaults, 'requests').total).toBe(5);
  const days = ['2026-12-12', '2026-12-13'];
  const crossing = {
    ...sample,
    hours: days.map((date) => ({ time: date + 'T11:00:00Z', requests: 1 })),
  };
  const selected = analyze([crossing], days, { ...defaults, day: days[0] }, 'requests');
  expect(selected.rows[0]).toMatchObject({ latest: days[0], value: 1 });
  expect(analyze([sample], [day], { ...defaults, source: 'sub' }, 'requests').rows).toHaveLength(0);
});

it('工具调用和操作记录各自缺失时不互相补计', () => {
  const data = [
    {
      ...sample,
      hours: [
        { time: day + 'T10:00:00Z', tools: { exec: 1 } },
        { time: day + 'T11:00:00Z', operations: { CommandExecution: 3 } },
      ],
    },
  ];
  const actions = analyze(data, [day], defaults, 'tools');
  expect([...actions.tools]).toEqual([['CommandExecution', 3]]);
  expect([...actions.hours.values()]).toEqual([3]);
  const calls = analyze(data, [day], { ...defaults, toolView: 'tools' }, 'tools');
  expect([...calls.tools]).toEqual([['exec', 1]]);
  expect([...calls.hours.values()]).toEqual([1]);
});

it('切换工具分组时保留日期并同步趋势、分布和相关会话', async () => {
  stubBackend({
    GetState: async () => createState(),
    SetAutomaticPaused: async () => {},
    SessionInsights: async () => ({ sessions: [sample], issues: [], missing: false }),
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: '洞察' }));
  const group = await screen.findByRole('combobox', { name: '工具分组方式' });
  const button = (name: string | RegExp) => screen.getByRole('button', { name });
  expect(screen.queryByText('exec')).toBeNull();
  fireEvent.click(button('操作次数'));
  fireEvent.click(button(day + ' · 11'));
  fireEvent.click(button(/执行命令\s*8/));
  expect(button(day + ' · 8').getAttribute('aria-pressed')).toBe('true');
  expect(button(/task\s*8/)).toBeTruthy();
  fireEvent.change(group, { target: { value: 'tools' } });
  expect(screen.queryByText('执行命令')).toBeNull();
  expect(button('工具调用').getAttribute('aria-pressed')).toBe('true');
  expect(button(day + ' · 7').getAttribute('aria-pressed')).toBe('true');
  expect(button(/task\s*7/)).toBeTruthy();
  fireEvent.click(button(/exec\s*5/));
  expect(button(/task\s*5/)).toBeTruthy();
  fireEvent.click(button('重置筛选'));
  expect(button(/执行命令\s*8/)).toBeTruthy();
  expect(button('用户请求').getAttribute('aria-pressed')).toBe('true');
});

it('排行榜和相关会话独立翻页，修改筛选或搜索后显示首批匹配项', async () => {
  const sessions = Array.from({ length: 12 }, (_, i) => ({
    ...sample,
    session: { ...sample.session, id: String(i), project: 'project-' + i, title: 'task-' + i },
  }));
  stubBackend({
    GetState: async () => createState(),
    SetAutomaticPaused: async () => {},
    SessionInsights: async () => ({ sessions, issues: [], missing: false }),
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: '洞察' }));
  const next = await screen.findByRole('button', { name: '项目 · 下一页' });
  fireEvent.click(next);
  expect(screen.queryByTitle('project-0')).toBeNull();
  expect(screen.getByText('task-0')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /相关会话.*下一页/ }));
  expect(screen.queryByText('task-0')).toBeNull();
  const search = screen.getByRole('textbox', { name: '搜索相关会话' });
  fireEvent.change(search, { target: { value: 'task-0' } });
  expect(screen.getByText('task-0')).toBeTruthy();
  fireEvent.keyDown(search, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: /相关会话.*下一页/ }));
  fireEvent.click(screen.getByRole('button', { name: '项目 · 上一页' }));
  fireEvent.click(screen.getByTitle('project-0'));
  expect(screen.getByText('task-0')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /相关会话.*下一页/ })).toBeNull();
});

it('打开洞察才读取记录，日期联动、隐私、快捷键和会话跳转共用真实界面', async () => {
  const state = createState();
  state.preferences.privacy = true;
  const insights = vi.fn(async () => ({ sessions: [sample], issues: [], missing: false }));
  const refresh = vi.fn(),
    read = vi.fn(async () => ({
      session: sample.session,
      revision: 'r',
      events: [],
      turns: [],
      issues: [],
      next_cursor: '',
    }));
  stubBackend({
    GetState: async () => state,
    SetAutomaticPaused: async () => {},
    RefreshAll: refresh,
    SessionInsights: insights,
    ReadSession: read,
    ListSessions: async () => ({
      sessions: [],
      projects: [],
      dates: [],
      issues: [],
      next_cursor: '',
    }),
  });
  render(<App />);
  await act(async () => {});
  expect(insights).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '洞察' }));
  const button = await screen.findByRole('button', { name: day + ' · 5' });
  expect(screen.getByRole('region', { name: '洞察' }).outerHTML).not.toContain('test@example.test');
  fireEvent.click(button);
  expect(button.getAttribute('aria-pressed')).toBe('true');
  fireEvent.keyDown(window, { key: 'f', ctrlKey: true });
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: '搜索相关会话' }));
  fireEvent.keyDown(window, { key: 'r', ctrlKey: true });
  await act(async () => {});
  expect(insights).toHaveBeenCalledTimes(2);
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /task/ }));
  await act(async () => {});
  expect(read).toHaveBeenCalledWith(expect.objectContaining({ id: 'one' }));
});
