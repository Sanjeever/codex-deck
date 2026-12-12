import type { SessionMatch, SessionTurn } from '../bridge/api';
import { locale, t } from '../i18n';
import { groupBy } from './SessionText';

export function TurnMap({
  turns,
  matches,
  jump,
  open,
  safeText,
  current,
}: {
  turns: SessionTurn[];
  matches: SessionMatch[];
  jump: (id: string) => void;
  open: (match: SessionMatch) => void;
  safeText: (value: string) => string;
  current?: string;
}) {
  const hits = groupBy(matches, (m) => m.turn);
  const maxActivities = turns.reduce((max, item) => Math.max(max, item.activities ?? 0), 1);
  const peak = turns.reduce((max, item) => Math.max(max, item.input_tokens ?? 0), -1);
  const y = (value: number) => 34 - (32 * value) / Math.max(1, peak);
  return (
    <section aria-label={t('sessions:map')} className="turn-map">
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>
          {t('sessions:activity')} · {turns.length}
        </span>
        {peak >= 0 && (
          <span>
            {t('sessions:inputs')} · {peak.toLocaleString(locale())}
          </span>
        )}
      </div>
      <div className="overflow-x-auto py-1">
        <div
          className="flex relative"
          style={{ minWidth: turns.length * 15, maxWidth: Math.max(turns.length * 34, 180) }}
        >
          {peak >= 0 && (
            <svg
              className="absolute w-full h-9 pointer-events-none"
              aria-hidden="true"
              viewBox={`0 0 ${turns.length} 36`}
              preserveAspectRatio="none"
            >
              <path
                d={turns
                  .map(({ input_tokens: v }, i) =>
                    v == null
                      ? ''
                      : (turns[i - 1]?.input_tokens == null ? 'M' : 'L') + (i + 0.5) + ' ' + y(v),
                  )
                  .join(' ')}
                vectorEffect="non-scaling-stroke"
                stroke="currentColor"
                strokeWidth="1.5"
                fill="none"
              />
            </svg>
          )}
          {turns.map((turn) => {
            const match = hits.get(turn.number)?.[0];
            const title = [
              t('sessions:turnTitle', { value: turn.number }),
              turn.preview,
              turn.model,
              t('sessions:process', { count: turn.activities ?? 0 }),
              turn.failed && t('sessions:failed', { count: turn.failed }),
              turn.changes && t('sessions:changeCount', { count: turn.changes }),
              turn.compactions && t('sessions:compactions'),
              turn.input_tokens != null &&
                t('sessions:inputs') + ' · ' + turn.input_tokens.toLocaleString(locale()),
              match && t('sessions:matchTurn'),
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <button
                key={turn.event_id}
                className="relative flex flex-col items-center justify-end flex-1 min-w-0 rounded hover:bg-accent"
                title={safeText(title)}
                aria-label={safeText(title)}
                aria-current={current === turn.event_id || (!!match && current === match.event_id)}
                style={{ paddingTop: peak >= 0 ? 38 : 0 }}
                onClick={() => (match ? open(match) : jump(turn.event_id))}
              >
                {turn.input_tokens != null && (
                  <i
                    className="absolute bg-current rounded-full size-1.5"
                    style={{ top: y(turn.input_tokens) - 3 }}
                  />
                )}
                <span className="flex h-7 items-end justify-center w-full">
                  <i
                    className="w-2/3 rounded-t-sm"
                    style={{
                      height: 3 + (24 * (turn.activities ?? 0)) / maxActivities,
                      background: turn.failed
                        ? 'var(--session-error)'
                        : turn.changes
                          ? 'var(--chart-green)'
                          : 'var(--chart-blue)',
                    }}
                  />
                </span>
                <span className="text-[10px] tabular-nums h-4">
                  {match
                    ? '◆'
                    : turn.failed
                      ? '×'
                      : turn.compactions
                        ? '↧'
                        : turn.changes
                          ? '+'
                          : turns.length < 10 || turn.number % 5 === 0
                            ? turn.number
                            : ''}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
