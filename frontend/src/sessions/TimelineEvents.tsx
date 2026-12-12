import { t } from '../i18n';
import { useEffect, useState, type ReactNode } from 'react';
import type { SessionEvent } from '../bridge/api';
import type { DisplayPage } from './useSessionBrowser';
import { TimelineEvent } from './TimelineEvent';
import { TurnActivity } from './TurnActivity';

type TimelineProps = {
  conversation?: boolean;
  events: SessionEvent[];
  page: DisplayPage;
  sessionID: string;
  query: string;
  expanded: boolean;
  focusEventID: string;
  safeText: (text: string) => string;
};

function ToolGroup({
  events,
  expanded,
  focused,
  children,
}: {
  events: SessionEvent[];
  expanded: boolean;
  focused: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(expanded || focused);
  useEffect(() => {
    setOpen(expanded || focused);
  }, [expanded, focused]);
  const failures = events.filter((event) => event.status === 'error').length;
  return (
    <details
      className="session-tool-group"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <span aria-hidden="true">›</span>
        {t('sessions:tool')}
        <span>{t('sessions:times', { count: events.length })}</span>
        {failures > 0 && (
          <span className="session-error">{t('sessions:failed', { count: failures })}</span>
        )}
      </summary>
      {open && <div className="session-tool-group-content">{children}</div>}
    </details>
  );
}

export function TimelineEvents({
  conversation,
  events,
  page,
  sessionID,
  query,
  expanded,
  focusEventID,
  safeText,
}: TimelineProps) {
  const groups: SessionEvent[][] = [];
  for (const event of events) {
    const last = groups.at(-1);
    if (event.kind === 'tool' && last?.[0].kind === 'tool') last.push(event);
    else groups.push([event]);
  }
  const renderEvent = (event: SessionEvent) => (
    <TimelineEvent
      key={`${event.id}-${page.revision}-${page.textStarts?.[event.id] ?? 0}`}
      event={event}
      sessionID={sessionID}
      revision={page.revision}
      textStart={page.textStarts?.[event.id]}
      query={query}
      expanded={expanded}
      forceOpen={event.id === focusEventID}
      safeText={safeText}
    />
  );
  const turn = page.turns.find((turn) => turn.number === events[0]?.turn);
  if (conversation && turn?.activities) {
    const answer = events.findIndex((e) => e.phase === 'final_answer');
    const split = answer < 0 ? events.length : answer;
    return (
      <>
        {events.slice(0, split).map(renderEvent)}
        <TurnActivity
          key={sessionID + page.revision + turn.number}
          page={page}
          turn={turn}
          safeText={safeText}
        />
        {events.slice(split).map(renderEvent)}
      </>
    );
  }
  const needle = safeText(query.trim()).toLowerCase();
  return groups.map((group) =>
    group[0].kind === 'tool' && group.length > 1 ? (
      <ToolGroup
        key={`${sessionID}-${page.revision}-${group[0].id}`}
        events={group}
        expanded={expanded}
        focused={group.some(
          (event) =>
            event.id === focusEventID ||
            (!!needle && safeText(`${event.name}\n${event.text}`).toLowerCase().includes(needle)),
        )}
      >
        {group.map(renderEvent)}
      </ToolGroup>
    ) : (
      renderEvent(group[0])
    ),
  );
}
