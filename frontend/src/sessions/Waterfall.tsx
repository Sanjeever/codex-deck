import { useEffect, useState, useRef } from 'react';
import { Pause, Play, ArrowUpRight } from 'lucide-react';
import type { SessionEvent, SessionReadPage } from '../bridge/api';
import { IconButton } from '../app/IconButton';
import { t } from '../i18n';
import { activityLabel, TimelineEvent } from './TimelineEvent';
import { localTime } from './SessionText';

function extent(event: SessionEvent) {
  const end = Date.parse(event.completed_at ?? event.time ?? '');
  const duration = event.duration_ms;
  // 仅以完成事件和明确记录的时长画区间，其他事件标记时间点。
  const start = event.completed_at && duration != null && duration >= 0 ? end - duration : end;
  return { start, end };
}
function name(event: SessionEvent) {
  if (event.kind === 'user') return t('sessions:user');
  if (event.kind === 'assistant') return 'Codex';
  return activityLabel(event);
}
export function Waterfall({
  page,
  active,
  safeText,
  jump,
}: {
  page: SessionReadPage;
  active: boolean;
  safeText: (text: string) => string;
  jump: (id: string) => void;
}) {
  const [turn, setTurn] = useState(-1);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const list = useRef<HTMLDivElement>(null);
  const selectedTurn = page.events.some((event) => event.turn === turn) ? turn : -1;
  const events =
    selectedTurn < 0 ? page.events : page.events.filter((e) => e.turn === selectedTurn);
  const last = events.length - 1;
  const position = Math.min(index, last);
  const current = events[position];
  const times = events.map(extent);
  let from = Infinity,
    to = -Infinity;
  for (const { start, end } of times)
    if (Number.isFinite(start)) {
      from = Math.min(from, start);
      to = Math.max(to, end);
    }
  const scale = Math.max(to - from, 1);
  useEffect(() => {
    if (!playing) return;
    if (!active || index >= last) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => setIndex((i) => i + 1), 1500 / speed);
    return () => clearTimeout(timer);
  }, [playing, active, index, last, speed]);
  useEffect(() => {
    const node = list.current?.children[position] as HTMLElement | undefined;
    if (node && list.current) {
      const top = node.offsetTop;
      if (
        top < list.current.scrollTop ||
        top + node.offsetHeight > list.current.scrollTop + list.current.clientHeight
      )
        list.current.scrollTop = top - list.current.clientHeight / 2;
    }
  }, [position, selectedTurn]);
  const select = (i: number) => {
    setPlaying(false);
    setIndex(i);
  };
  return (
    <section aria-label={t('sessions:trace')}>
      <div className="flex flex-wrap gap-2 items-center text-xs">
        <select
          className="max-w-32"
          aria-label={t('sessions:turnList')}
          value={selectedTurn}
          onChange={(event) => {
            select(0);
            setTurn(Number(event.target.value));
          }}
        >
          <option value={-1}>{t('sessions:changesAll')}</option>
          {[...new Set(page.events.map((e) => e.turn))].map((number) => (
            <option value={number} key={number}>
              {number ? t('sessions:turnTitle', { value: number }) : t('sessions:beforeTurns')}
            </option>
          ))}
        </select>
        <IconButton
          label={t(playing ? 'sessions:pause' : 'sessions:play')}
          disabled={!last}
          onClick={() => {
            if (position === last) setIndex(0);
            setPlaying(!playing);
          }}
        >
          {playing ? <Pause /> : <Play />}
        </IconButton>
        <input
          type="range"
          className="min-w-12 flex-1 accent-foreground"
          aria-label={t('sessions:seek')}
          value={position}
          min={0}
          max={last}
          onChange={(e) => select(e.target.valueAsNumber)}
        />
        <span className="tabular-nums">
          {position + 1} / {events.length}
          {page.next_cursor ? ' +' : ''}
        </span>
        <select
          aria-label={t('sessions:speed')}
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
        >
          {[0.5, 1, 2, 4].map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
      </div>
      <div className="trace-row text-muted-foreground mt-2">
        <span>{page.next_cursor ? t('sessions:loaded') : t('sessions:activity')}</span>
        {Number.isFinite(from) && (
          <div className="flex justify-between">
            <span>{localTime(new Date(from).toISOString())}</span>
            <span>+{(to - from) / 1000} s</span>
          </div>
        )}
      </div>
      <div ref={list} className="overflow-y-auto max-h-[31dvh] relative border-y py-1">
        {events.map((event, i) => {
          const { start, end } = times[i];
          const label = safeText(name(event));
          return (
            <button
              className="trace-row hover:bg-accent"
              key={event.id}
              aria-pressed={position === i}
              onClick={() => select(i)}
              title={label + ' · ' + (event.time ?? t('sessions:unknownDate'))}
            >
              <span className="truncate">{label}</span>
              <span className="trace-axis">
                {Number.isFinite(start) ? (
                  <i
                    className={
                      event.status === 'error'
                        ? 'bg-destructive'
                        : event.changes?.length
                          ? 'bg-[var(--chart-green)]'
                          : 'bg-[var(--chart-blue)]'
                    }
                    style={{
                      left: ((start - from) / scale) * 100 + '%',
                      width: ((end - start) / scale) * 100 + '%',
                      borderRadius: start === end ? '100%' : '2px',
                    }}
                  />
                ) : (
                  '—'
                )}
              </span>
              <span className="text-right text-muted-foreground">
                {event.status === 'error' ? (
                  <strong className="session-error" title={t('sessions:failure')}>
                    ×{' '}
                  </strong>
                ) : event.status === 'success' ? (
                  '✓ '
                ) : (
                  ''
                )}
                {event.duration_ms != null ? event.duration_ms + ' ms' : localTime(event.time)}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex justify-between items-center my-2 text-muted-foreground text-xs">
        <span>
          {current.turn
            ? t('sessions:turnTitle', { value: current.turn })
            : t('sessions:beforeTurns')}
        </span>
        <IconButton label={t('sessions:openEvent')} onClick={() => jump(current.id)}>
          <ArrowUpRight />
        </IconButton>
      </div>
      <TimelineEvent
        key={current.id}
        event={current}
        sessionID={page.session.id}
        revision={page.revision}
        query=""
        expanded
        forceOpen
        safeText={safeText}
      />
    </section>
  );
}
