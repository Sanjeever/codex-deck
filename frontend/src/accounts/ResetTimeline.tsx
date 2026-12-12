import type { Account } from '../bridge/api';
import { locale, t } from '../i18n';
import { dateTime, usageStale } from './accounts';

export type ResetView = { period: 'five_hour' | 'weekly'; now: number; cutoff: number };

function span(view: ResetView) {
  return (view.period === 'five_hour' ? 5 : 168) * 3600000;
}
function reset(account: Account, view: ResetView) {
  const value = account.usage?.[view.period]?.reset_at;
  return value ? Date.parse(value) : NaN;
}
function valid(account: Account, view: ResetView) {
  return !account.auth_error && !usageStale(account, view.now) && reset(account, view) > view.now;
}
export function resetOrder(view: ResetView) {
  const order = (account: Account) => (valid(account, view) ? reset(account, view) : Infinity);
  return (a: Account, b: Account) => order(a) - order(b);
}
function label(time: number, view: ResetView) {
  return new Date(time).toLocaleString(locale(), {
    ...(view.period === 'weekly' ? ({ month: 'numeric', day: 'numeric' } as const) : {}),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}
export function ResetAxis({
  view,
  setCutoff,
}: {
  view: ResetView;
  setCutoff: (value: number) => void;
}) {
  const end = view.now + (span(view) * view.cutoff) / 100;
  return (
    <div className="flex flex-col gap-1 tabular-nums">
      <div className="flex justify-between">
        <span>{t('accounts:now')}</span>
        <span className="text-foreground">{label(end, view)}</span>
        <span>{view.period === 'weekly' ? '+7d' : '+5h'}</span>
      </div>
      <input
        type="range"
        className="w-full cursor-pointer accent-foreground"
        aria-label={t('accounts:cutoff', { time: label(end, view) })}
        aria-valuetext={label(end, view)}
        min={0}
        max={100}
        value={view.cutoff}
        onChange={(e) => setCutoff(e.target.valueAsNumber)}
      />
    </div>
  );
}
export function ResetTrack({ account, view }: { account: Account; view: ResetView }) {
  const at = reset(account, view);
  if (!valid(account, view)) return <span className="text-muted-foreground">—</span>;
  const position = ((at - view.now) * 100) / span(view);
  const time = label(at, view);
  if (position > 100)
    return <span className="text-xs text-muted-foreground">{t('accounts:later', { time })}</span>;
  return (
    <div
      className="reset-track"
      title={dateTime(new Date(at).toISOString())}
      style={{ backgroundSize: (view.period === 'weekly' ? 100 / 7 : 20) + '% 100%' }}
    >
      <div
        className="absolute top-0 bottom-0 border-l border-dashed border-muted-foreground"
        style={{ left: view.cutoff + '%' }}
      />
      <div
        className={position <= view.cutoff ? 'text-foreground' : 'text-muted-foreground opacity-60'}
      >
        <div className="absolute left-0 top-3 h-0.5 bg-current" style={{ width: position + '%' }} />
        <div
          className="absolute top-2 size-2.5 -translate-x-1/2 rotate-45 bg-current"
          style={{ left: position + '%' }}
        />
        <time
          dateTime={new Date(at).toISOString()}
          aria-label={t(
            position <= view.cutoff ? 'accounts:withinCutoff' : 'accounts:beyondCutoff',
            { time },
          )}
          className="absolute bottom-0 text-xs whitespace-nowrap tabular-nums"
          style={position > 50 ? { right: 100 - position + '%' } : { left: position + '%' }}
        >
          {time}
        </time>
      </div>
    </div>
  );
}
