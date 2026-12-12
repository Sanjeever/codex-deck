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
      tools: { check: 5, edit: 2 },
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
  expect(analyze([sample], [day], { ...defaults, tool: 'edit' }, 'tools').total).toBe(2);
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
