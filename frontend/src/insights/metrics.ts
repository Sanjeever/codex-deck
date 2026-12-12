import type { SessionHour, SessionStats, SessionSummary } from '../bridge/api';
import { localDate } from '../sessions/SessionText';

export type Metric = 'tokens' | 'requests' | 'tools';
export type Filters = {
  project: string;
  model: string;
  range: string;
  day: string;
  hour: string;
  toolView: 'operations' | 'tools';
  tool: string;
  length: string;
  source: string;
};
export const defaults: Filters = {
  project: '',
  model: '',
  range: '30',
  day: '',
  hour: '',
  toolView: 'operations',
  tool: '',
  length: '',
  source: 'main',
};
export type Counts = Map<string, number>;
function add(counts: Counts, key: string, value: number) {
  counts.set(key, (counts.get(key) ?? 0) + value);
}
export function dates(range: string, now: Date) {
  const year = range.length === 4;
  const end = year ? new Date(Number(range), 11, 31) : new Date(now);
  const start = year ? new Date(Number(range), 0, 1) : new Date(now);
  if (!year) start.setDate(start.getDate() - Number(range) + 1);
  const days: string[] = [];
  for (const d = start; d <= end; d.setDate(d.getDate() + 1)) days.push(localDate(d.toISOString()));
  return days;
}
export function weekday(day: string) {
  return (new Date(day + 'T12:00:00').getDay() + 6) % 7;
}
function size(n: number) {
  return n <= 1 ? '1' : n <= 5 ? '2–5' : n <= 10 ? '6–10' : n <= 25 ? '11–25' : '26+';
}
function toolCount(counts: SessionHour['tools'], tool: string) {
  if (!counts) return;
  if (tool) return Object.hasOwn(counts, tool) ? counts[tool] : undefined;
  return Object.values(counts).reduce((sum, n) => sum + n, 0);
}
export function analyze(data: SessionStats[], days: string[], filters: Filters, metric: Metric) {
  const daily: Counts = new Map(),
    projects: Counts = new Map(),
    models: Counts = new Map(),
    tools: Counts = new Map(),
    hours: Counts = new Map(),
    lengths: Counts = new Map();
  const rows: { session: SessionSummary; value: number; requests: number; latest: string }[] = [];
  let total = 0;
  const active = new Set<string>();
  const first = days[0],
    last = days[days.length - 1];
  for (const row of data) {
    const { session } = row;
    if (
      (filters.source === 'main' && session.subagent) ||
      (filters.source === 'sub' && !session.subagent)
    )
      continue;
    if (filters.project && session.project !== filters.project) continue;
    let requests = 0,
      value = 0,
      latest = '',
      matched = false;
    for (const hour of row.hours) {
      const day = hour.time.slice(0, 10);
      if (day < first || day > last || (filters.model && filters.model !== hour.model)) continue;
      const hourKey = weekday(day) + '-' + Number(hour.time.slice(11, 13));
      const distribution = hour[filters.toolView];
      const count = metric === 'tools' ? toolCount(distribution, filters.tool) : hour[metric];
      if (count != null) {
        add(daily, day, count);
        add(hours, hourKey, count);
      }
      if ((filters.day && day !== filters.day) || (filters.hour && hourKey !== filters.hour))
        continue;
      if (distribution) {
        for (const [key, n] of Object.entries(distribution)) add(tools, key, n);
      }
      requests += hour.requests ?? 0;
      if (count == null) continue;
      matched = true;
      if (day > latest) latest = day;
      active.add(day);
      value += count;
      add(models, hour.model ?? '', count);
      add(projects, session.project, count);
    }
    if (!matched) continue;
    total += value;
    if (requests) add(lengths, size(requests), 1);
    if (filters.length && (!requests || filters.length !== size(requests))) continue;
    rows.push({ session, value, requests, latest });
  }
  rows.sort((a, b) => b.value - a.value || b.requests - a.requests);
  return { daily, projects, models, tools, hours, lengths, rows, total, active: active.size };
}
