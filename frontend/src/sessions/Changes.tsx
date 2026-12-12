import { useState } from 'react';
import { Copy, Grid2X2, ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from '../app/IconButton';
import { Button } from '../components/ui/button';
import { copyToClipboard } from '../bridge/clipboard';
import type { SessionReadPage } from '../bridge/api';
import { t } from '../i18n';
import { groupBy } from './SessionText';
import { TimelineEvent } from './TimelineEvent';

export function Changes({
  page,
  safeText,
  jump,
}: {
  page: SessionReadPage;
  safeText: (text: string) => string;
  jump: (id: string) => void;
}) {
  const [turn, setTurn] = useState(0);
  const [matrix, setMatrix] = useState(false);
  const [start, setStart] = useState(0);
  const [cell, setCell] = useState<{ path: string; turn: number } | null>(null);
  const records = page.events.flatMap((event) =>
    (event.changes ?? []).map((change) => ({ event, change })),
  );
  const files = groupBy(
    records.filter(({ event }) => matrix || !turn || event.turn === turn),
    ({ change }) => change.path,
  );
  const allNumbers = [...new Set(records.map((r) => r.event.turn))];
  const numbers = allNumbers.filter(Boolean);
  const columns = allNumbers.slice(start, start + 24);
  const visible = new Set(columns);
  const targets = new Map(page.turns.map((turn) => [turn.number, turn.event_id]));
  if (!records.length) return null;
  return (
    <section className="session-changes" aria-label={t('sessions:changes')}>
      <div className="flex items-center gap-2 mb-3">
        <IconButton
          label={t('sessions:matrix')}
          aria-pressed={matrix}
          variant={matrix ? 'secondary' : 'ghost'}
          onClick={() => {
            setCell(null);
            setMatrix(!matrix);
          }}
        >
          <Grid2X2 />
        </IconButton>
        {matrix && (
          <span className="text-xs text-muted-foreground">
            {t('sessions:matrix')}
            {page.next_cursor ? ' · ' + t('sessions:loaded') : ''}
          </span>
        )}
        {matrix && allNumbers.length > 24 && (
          <>
            <IconButton
              label={t('sessions:previous')}
              disabled={!start}
              onClick={() => {
                setCell(null);
                setStart(start - 24);
              }}
            >
              <ChevronLeft />
            </IconButton>
            <IconButton
              label={t('sessions:next')}
              disabled={start + 24 >= allNumbers.length}
              onClick={() => {
                setCell(null);
                setStart(start + 24);
              }}
            >
              <ChevronRight />
            </IconButton>
          </>
        )}
        {!matrix && numbers.length > 1 && (
          <select
            className="text-xs"
            aria-label={t('sessions:turnList')}
            value={turn}
            onChange={(e) => setTurn(Number(e.target.value))}
          >
            <option value={0}>{t('sessions:changesAll')}</option>
            {numbers.map((value) => (
              <option key={value} value={value}>
                {t('sessions:turnTitle', { value })}
              </option>
            ))}
          </select>
        )}
      </div>
      {matrix && (
        <div className="overflow-auto max-h-60 mb-4">
          <table className="change-matrix" aria-label={t('sessions:matrix')}>
            <thead>
              <tr>
                <th>{t('sessions:changedFile')}</th>
                {columns.map((number) => {
                  const target = targets.get(number);
                  return (
                    <th key={number}>
                      {target ? (
                        <button
                          title={t('sessions:turnTitle', { value: number })}
                          onClick={() => jump(target)}
                        >
                          {number}
                        </button>
                      ) : (
                        '–'
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {[...files].map(([path, items]) => {
                if (!items.some((item) => visible.has(item.event.turn))) return null;
                const byTurn = groupBy(items, (item) => item.event.turn);
                return (
                  <tr key={path}>
                    <th scope="row" title={safeText(path)}>
                      {safeText(path)}
                    </th>
                    {columns.map((number) => {
                      const values = byTurn.get(number);
                      if (!values) return <td key={number} />;
                      const kind = values[0].change.type;
                      const label =
                        safeText(path) +
                        ' · ' +
                        (number
                          ? t('sessions:turnTitle', { value: number })
                          : t('sessions:beforeTurns')) +
                        ' · ' +
                        t('sessions:changeCount', { count: values.length });
                      return (
                        <td key={number}>
                          <button
                            title={label}
                            aria-label={label}
                            aria-pressed={cell?.path === path && cell.turn === number}
                            data-action={kind}
                            onClick={() => setCell({ path, turn: number })}
                          >
                            {values.length > 1
                              ? values.length
                              : kind === 'add'
                                ? '+'
                                : kind === 'delete'
                                  ? '−'
                                  : kind === 'update'
                                    ? '■'
                                    : '?'}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {[...files]
        .filter(([path]) => !matrix || cell?.path === path)
        .map(([path, items]) => (
          <div key={path} className="mb-5">
            <div className="flex items-center gap-2 mb-2">
              <code className="text-xs wrap-anywhere">{safeText(path)}</code>
              <IconButton
                label={t('sessions:copyPath')}
                onClick={() => void copyToClipboard(safeText(path), t('sessions:copyPath'))}
              >
                <Copy />
              </IconButton>
            </div>
            {items
              .filter(({ event }) => !matrix || cell?.turn === event.turn)
              .map(({ event, change }) => {
                const action =
                  change.type === 'add' || change.type === 'update' || change.type === 'delete'
                    ? t(`sessions:${change.type}`)
                    : t('sessions:changedFile');
                const target = targets.get(event.turn);
                return (
                  <div key={event.id} className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <TimelineEvent
                        event={{
                          ...event,
                          name: action + (change.move ? ' → ' + change.move : ''),
                          deferred: true,
                          text: '',
                          text_cursor: 0,
                        }}
                        changePath={path}
                        sessionID={page.session.id}
                        revision={page.revision}
                        query=""
                        expanded={matrix}
                        safeText={safeText}
                      />
                    </div>
                    {target && (
                      <Button
                        variant="ghost"
                        size="sm"
                        title={t('sessions:viewTurn')}
                        onClick={() => jump(target)}
                      >
                        {t('sessions:turnTitle', { value: event.turn })}
                      </Button>
                    )}
                  </div>
                );
              })}
          </div>
        ))}
    </section>
  );
}
