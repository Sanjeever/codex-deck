import { t } from '../i18n';
import { useRef, type KeyboardEvent } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Spinner } from '../components/ui/spinner';
import { Search, X } from 'lucide-react';
import { SessionFilters } from './SessionFilters';
import { groupBy, Highlight, projectLabel, localDate, localTime, ReadIssues } from './SessionText';
import type { SessionBrowserController } from './useSessionBrowser';

export function SessionList({
  browser: b,
  safeText,
  keyboardEnabled,
}: {
  browser: SessionBrowserController;
  safeText: (text: string) => string;
  keyboardEnabled: boolean;
}) {
  const list = useRef<HTMLDivElement>(null);
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      !keyboardEnabled ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.nativeEvent.isComposing
    )
      return;
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('.session-list-item'),
    );
    const index = items.findIndex((item) => item === event.target);
    if (index < 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      items[
        Math.max(0, Math.min(items.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))
      ].focus();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      items[index].click();
    }
  };
  const groups = groupBy(b.list?.sessions ?? [], (session) => localDate(session.updated_at));
  const query = safeText(b.listSearch);
  return (
    <section className="session-browser" aria-label={t('sessions:list')}>
      <div className="session-browser-controls">
        <div className="session-search">
          <Search size={15} className="shrink-0 text-muted-foreground" />
          <Input
            aria-label={t('sessions:search')}
            value={b.search}
            onChange={(e) => b.setSearch(e.target.value)}
            ref={b.searchRef}
            placeholder={t('sessions:searchPlaceholder')}
            autoComplete="off"
            aria-keyshortcuts="Control+f Meta+f Control+k Meta+k"
            onKeyDown={(event) => {
              if (
                !keyboardEnabled ||
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                event.nativeEvent.isComposing
              )
                return;
              if (event.key === 'Enter' && b.search.trim()) {
                event.preventDefault();
                b.setContent(true);
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                b.setSearch('');
              }
              if (event.key === 'ArrowDown') {
                const item =
                  list.current?.querySelector<HTMLButtonElement>(
                    '.session-list-item[aria-pressed="true"]',
                  ) ?? list.current?.querySelector<HTMLButtonElement>('.session-list-item');
                if (item) {
                  event.preventDefault();
                  item.focus();
                }
              }
            }}
          />
          {b.search ? (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t('sessions:clearSearch')}
              onClick={() => b.setSearch('')}
            >
              <X size={14} />
            </Button>
          ) : (
            <kbd>{navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'}</kbd>
          )}
        </div>

        <SessionFilters browser={b} safeText={safeText} />
        {!!b.search.trim() && (
          <Button
            variant={b.content ? 'secondary' : 'ghost'}
            size="sm"
            className="w-full justify-between"
            aria-pressed={b.content}
            onClick={() => b.setContent(!b.content)}
          >
            {t('sessions:contentSearch')}
            <kbd>↵</kbd>
          </Button>
        )}
      </div>
      <div ref={list} className="session-list" aria-busy={b.listLoading} onKeyDown={move}>
        {b.listError && (
          <div className="session-no-results">
            <p role="alert">{safeText(b.listError)}</p>
            <Button variant="secondary" size="sm" onClick={() => void b.loadList()}>
              {t('settings:retryRead')}
            </Button>
          </div>
        )}
        {b.listLoading && !b.list?.sessions.length && (
          <p role="status" className="session-loading">
            <Spinner />
            {t('sessions:loading')}
          </p>
        )}
        {!b.listLoading && !b.listError && b.list && !b.list.sessions.length && (
          <div className="session-no-results">
            <h2>
              {b.search || b.project || b.date || b.model || b.agents !== 'main'
                ? t('sessions:noResults')
                : b.list.missing
                  ? t('sessions:missing')
                  : t('sessions:empty')}
            </h2>
            {b.list.source &&
              !b.search &&
              !b.project &&
              !b.date &&
              !b.model &&
              b.agents === 'main' && (
                <p className="text-xs wrap-anywhere">{safeText(b.list.source)}</p>
              )}
            {b.search || b.project || b.date || b.model || b.agents !== 'main' ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  b.setSearch('');
                  b.setProject('');
                  b.setDate('');
                  b.setAgents('main');
                  b.setModel('');
                }}
              >
                {t('accounts:clearFilters')}
              </Button>
            ) : (
              <Button variant="secondary" size="sm" onClick={b.refresh}>
                {t('common:refresh')}
              </Button>
            )}
          </div>
        )}
        {[...groups].map(([date, sessions]) => (
          <section className="session-date-group" key={date}>
            <h2>{dateLabel(date)}</h2>
            {sessions.map((session) => (
              <button
                key={session.id}
                className={`session-list-item ${b.selected?.id === session.id ? 'is-selected' : ''}`}
                aria-pressed={b.selected?.id === session.id}
                onClick={() => b.select(session)}
              >
                <span className="session-item-top">
                  <span className="session-item-project" title={safeText(session.project)}>
                    {session.subagent && t('sessions:sub') + ' · '}
                    <Highlight
                      text={safeText(projectLabel(session.project, b.list?.projects ?? []))}
                      query={query}
                    />
                  </span>
                  <time>{localTime(session.updated_at)}</time>
                </span>
                <span className="session-item-title">
                  <Highlight
                    text={safeText(
                      session.title ||
                        (session.subagent
                          ? (session.codex_id || session.id).slice(-8)
                          : t('sessions:missingRequest')),
                    )}
                    query={query}
                  />
                </span>
                {b.content && b.listSearch && session.snippet && (
                  <span className="session-item-excerpt">
                    <Highlight text={safeText(session.snippet)} query={query} />
                  </span>
                )}
              </button>
            ))}
          </section>
        ))}
        {b.list?.next_cursor && !b.listLoading && (
          <Button
            size="sm"
            variant="secondary"
            disabled={b.listLoading}
            onClick={() => void b.loadList(true)}
          >
            {t('sessions:moreSessions')}
          </Button>
        )}
        <ReadIssues issues={b.list?.issues ?? []} safeText={safeText} />
      </div>
      {b.listLoading && !!b.list?.sessions.length && (
        <div className="session-loading" role="status">
          <Spinner />
          {t(b.content ? 'sessions:searching' : 'sessions:loading')}
        </div>
      )}
    </section>
  );
}
function dateLabel(date: string) {
  const now = new Date();
  if (localDate(now.toISOString()) === date) return t('sessions:today');
  now.setDate(now.getDate() - 1);
  if (localDate(now.toISOString()) === date) return t('sessions:yesterday');
  return date;
}
