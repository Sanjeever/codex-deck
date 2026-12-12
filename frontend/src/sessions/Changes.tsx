import { useState } from 'react';
import { Copy } from 'lucide-react';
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
  const records = page.events.flatMap((event) =>
    (event.changes ?? []).map((change) => ({ event, change })),
  );
  const files = groupBy(
    records.filter(({ event }) => !turn || event.turn === turn),
    ({ change }) => change.path,
  );
  const numbers = [...new Set(records.map(({ event }) => event.turn).filter(Boolean))];
  if (!records.length) return null;
  return (
    <section className="session-changes" aria-label={t('sessions:changes')}>
      {numbers.length > 1 && (
        <select
          className="mb-3 text-xs"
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
      {[...files].map(([path, items]) => (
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
          {items.map(({ event, change }) => {
            const action =
              change.type === 'add' || change.type === 'update' || change.type === 'delete'
                ? t(`sessions:${change.type}`)
                : t('sessions:changedFile');
            const target = page.turns.find((t) => t.number === event.turn);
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
                    expanded={false}
                    safeText={safeText}
                  />
                </div>
                {target && (
                  <Button
                    variant="ghost"
                    size="sm"
                    title={t('sessions:viewTurn')}
                    onClick={() => jump(target.event_id)}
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
