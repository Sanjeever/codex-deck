import { useState } from 'react';
import { backend, type SessionReadPage, type SessionTurn } from '../bridge/api';
import { Button } from '../components/ui/button';
import { t, errorText } from '../i18n';
import { TimelineEvent } from './TimelineEvent';

export function TurnActivity({
  page,
  turn,
  safeText,
}: {
  page: SessionReadPage;
  turn: SessionTurn;
  safeText: (text: string) => string;
}) {
  const [activity, setActivity] = useState<SessionReadPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const next = await backend().ReadSession({
        id: page.session.id,
        filter: 'process',
        lazy: true,
        turn: turn.number,
        cursor: activity?.next_cursor ?? '',
        event_id: '',
      });
      if (next.revision !== page.revision) throw new Error(t('sessions:changed'));
      setActivity({ ...next, events: [...(activity?.events ?? []), ...next.events] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  };
  return (
    <details
      className="session-tool-group"
      onToggle={(e) => {
        if (e.currentTarget.open && !activity && !loading) void load();
      }}
    >
      <summary>
        <span aria-hidden="true">›</span>
        {t('sessions:process', { count: turn.activities ?? 0 })}
        {!!turn.failed && (
          <span className="session-error">{t('sessions:failed', { count: turn.failed })}</span>
        )}
      </summary>
      {activity?.events.map((event) => (
        <TimelineEvent
          key={event.id}
          event={event}
          sessionID={page.session.id}
          revision={page.revision}
          query=""
          expanded={false}
          safeText={safeText}
        />
      ))}
      {error && <p role="alert">{safeText(error)}</p>}
      {loading && <p role="status">{t('sessions:loadingRecords')}</p>}
      {!loading && (error || activity?.next_cursor) && (
        <Button size="sm" variant="ghost" onClick={() => void load()}>
          {t(error ? 'settings:retryRead' : 'sessions:loadMore')}
        </Button>
      )}
    </details>
  );
}
