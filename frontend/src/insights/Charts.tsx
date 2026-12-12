import { useState, type ReactNode } from 'react';
import { locale, t } from '../i18n';
import { type Counts, weekday } from './metrics';

export function number(value: number) {
  return value.toLocaleString(locale());
}
function maximum(counts: Counts) {
  let max = 0;
  for (const n of counts.values()) max = Math.max(max, n);
  return max;
}
function weekdayName(i: number) {
  return new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'short' });
}
type ChartProps = { counts: Counts; selected: string; select: (key: string) => void };
export function Ranking({
  counts,
  selected,
  select,
  title,
  action,
  label,
  ordered = false,
}: ChartProps & {
  title: string;
  action?: ReactNode;
  label: (key: string) => string;
  ordered?: boolean;
}) {
  const max = maximum(counts);
  const [expanded, setExpanded] = useState(false);
  const entries = [...counts].sort(([a, n], [b, m]) =>
    ordered ? parseInt(a) - parseInt(b) : m - n,
  );
  return (
    <section>
      <div className="flex items-baseline justify-between gap-2">
        <h3>{title}</h3>
        {action}
      </div>
      {entries.slice(0, expanded ? undefined : 5).map(([key, value]) => (
        <button
          key={key}
          title={label(key)}
          className="insight-rank"
          disabled={!key}
          aria-pressed={!!key && key === selected}
          onClick={() => select(key === selected ? '' : key)}
        >
          <span className="truncate">{label(key)}</span>
          <span className="h-1.5 rounded-xs bg-secondary">
            <i
              className="block h-full rounded-xs"
              style={{ width: (max ? value / max : 0) * 100 + '%' }}
            />
          </span>
          <span className="text-right">{number(value)}</span>
        </button>
      ))}
      {!entries.length && <p>{t('insights:empty')}</p>}
      {entries.length > 5 && (
        <button
          className="text-xs text-muted-foreground mt-1"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? t('insights:less') : t('insights:more')}
        </button>
      )}
    </section>
  );
}
export function Daily({ days, counts, selected, select }: { days: string[] } & ChartProps) {
  const max = maximum(counts);
  const [hover, setHover] = useState('');
  const active = hover || selected;
  const label = (day: string) => day + ' · ' + (counts.has(day) ? number(counts.get(day)!) : '—');
  return (
    <>
      <div className="flex items-center justify-between text-xs text-muted-foreground h-6">
        <span>{counts.size ? t('insights:peak', { value: number(max) }) : ''}</span>
        <span>{active && label(active)}</span>
      </div>
      <div className="insight-bars" onMouseLeave={() => setHover('')} onBlur={() => setHover('')}>
        {days.map((day) => (
          <button
            type="button"
            key={day}
            title={label(day)}
            aria-label={label(day)}
            aria-pressed={selected === day}
            disabled={!counts.has(day)}
            onMouseEnter={() => setHover(day)}
            onFocus={() => setHover(day)}
            onClick={() => select(day === selected ? '' : day)}
          >
            {counts.has(day) && (
              <i style={{ height: ((counts.get(day) ?? 0) / Math.max(1, max)) * 100 + '%' }} />
            )}
          </button>
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-muted-foreground mt-2">
        {Array.from({ length: 5 }, (_, i) => days[Math.round((i * (days.length - 1)) / 4)]).map(
          (day) => (
            <span key={day}>{day.slice(5)}</span>
          ),
        )}
      </div>
    </>
  );
}
function tileStyle(value: number | undefined, max: number) {
  return {
    background: value
      ? 'color-mix(in oklch, var(--chart-green) ' +
        (22 + 78 * Math.sqrt(value / max)) +
        '%, var(--secondary))'
      : 'var(--secondary)',
  };
}
export function Heatmap({ counts, days, selected, select }: ChartProps & { days?: string[] }) {
  const max = maximum(counts);
  const offset = days ? weekday(days[0]) : 0;
  const columns = days ? Math.ceil((offset + days.length) / 7) : 24;
  const tiles = days ?? Array.from({ length: 168 }, (_, i) => (i % 7) + '-' + Math.floor(i / 7));
  const labels = Array.from({ length: 7 }, (_, i) => weekdayName(i));
  return (
    <section>
      <h3>{t(days ? 'insights:calendar' : 'insights:hours')}</h3>
      <div
        className="insight-heat"
        style={{ gridTemplateColumns: '36px repeat(' + columns + ',minmax(0,1fr))' }}
      >
        {labels.map((name, i) => (
          <span key={name} style={{ gridRow: i + 2, gridColumn: 1 }}>
            {i % 2 === 0 ? name : ''}
          </span>
        ))}
        {tiles.map((key, i) => {
          const column = Math.floor((offset + i) / 7) + 2;
          const row = (offset + i) % 7;
          const value = counts.get(key);
          const label =
            (days ? key : labels[row] + ' ' + Math.floor(i / 7) + ':00') +
            ' · ' +
            (value == null ? '—' : number(value));
          return (
            <button
              key={key}
              className="heat-cell"
              disabled={value == null}
              title={label}
              aria-label={label}
              aria-pressed={key === selected}
              onClick={() => select(selected === key ? '' : key)}
              style={{ gridRow: row + 2, gridColumn: column, ...tileStyle(value, max) }}
            />
          );
        })}
        {days
          ? days.map((day, i) =>
              day.endsWith('-01') && i < days.length - 14 ? (
                <span
                  key={day + 'label'}
                  style={{ gridRow: 1, gridColumn: Math.floor((offset + i) / 7) + 2 }}
                >
                  {new Date(day + 'T12:00:00').toLocaleDateString(locale(), { month: 'short' })}
                </span>
              ) : null,
            )
          : [0, 4, 8, 12, 16, 20].map((hour) => (
              <span key={hour} style={{ gridRow: 1, gridColumn: hour + 2 }}>
                {hour}
              </span>
            ))}
      </div>
    </section>
  );
}
