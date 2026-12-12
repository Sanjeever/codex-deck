import { t } from '../i18n';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '../components/ui/dropdown-menu';
import { Input } from '../components/ui/input';
import { Spinner } from '../components/ui/spinner';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Ellipsis,
  Info,
  ChartNoAxesColumn,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from 'lucide-react';
import { IconButton } from '../app/IconButton';
import { backend, type SessionMatchPage, type SessionSummary } from '../bridge/api';
import { groupBy, localDate, localTime, projectLabel, ReadIssues } from './SessionText';
import { TimelineEvents } from './TimelineEvents';
import { Changes } from './Changes';
import { TurnMap } from './TurnMap';
import { Waterfall } from './Waterfall';
import { copyToClipboard } from '../bridge/clipboard';
import { readConversation } from './conversation';
import { nextSessionRequest, type SessionBrowserController } from './useSessionBrowser';
import { errorText } from '../i18n';

export function SessionDetail({
  browser: b,
  active,
  safeText,
  keyboardEnabled,
  onResume,
}: {
  browser: SessionBrowserController;
  active: boolean;
  safeText: (text: string) => string;
  keyboardEnabled: boolean;
  onResume?: (session: SessionSummary) => void;
}) {
  const [findQuery, setFindQuery] = useState('');
  const [showFind, setShowFind] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [matches, setMatches] = useState<SessionMatchPage | null>(null);
  const [findError, setFindError] = useState('');
  const [finding, setFinding] = useState(false);
  const [matchIndex, setMatchIndex] = useState(-1);
  const [expanded, setExpanded] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copyError, setCopyError] = useState('');
  const copyRequest = useRef(0);
  const latestSafeText = useRef(safeText);
  useEffect(() => {
    latestSafeText.current = safeText;
  }, [safeText]);
  useEffect(() => {
    setCopying(false);
    setCopyError('');
    return () => {
      copyRequest.current = 0;
    };
  }, [b.selected?.id, b.detail?.revision, active]);
  const matchRequest = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const findButton = useRef<HTMLButtonElement>(null);
  const id = b.selected?.id ?? '';
  const cancelFind = () => {
    const request = matchRequest.current;
    matchRequest.current = 0;
    if (request)
      void backend()
        .CancelSessionRequest('find', request)
        .catch((error) => setFindError(errorText(error)));
  };
  const find = async (append = false, focus = true) => {
    cancelFind();
    const request = nextSessionRequest();
    matchRequest.current = request;
    setFinding(true);
    setFindError('');
    try {
      const result = await backend().FindSessionMatches({
        id,
        search: findQuery,
        cursor: append ? (matches?.next_cursor ?? '') : '',
        request_id: request,
      });
      if (request !== matchRequest.current) return;
      const combined =
        append && matches
          ? { ...result, matches: [...matches.matches, ...result.matches] }
          : result;
      setMatches(combined);
      if (append && result.matches.length) {
        setMatchIndex(matches?.matches.length ?? 0);
        b.jump(result.matches[0], focus);
      }
    } catch (error) {
      if (request === matchRequest.current) setFindError(errorText(error));
    } finally {
      if (request === matchRequest.current) {
        setFinding(false);
        matchRequest.current = 0;
      }
    }
  };
  const searchFile = useEffectEvent(() => void find());
  useEffect(() => {
    cancelFind();
    setMatches(null);
    setMatchIndex(-1);
    setFindError('');
    setFinding(false);
    if (!id || !findQuery.trim() || !active) return;
    setFinding(true);
    const timer = setTimeout(searchFile, 300);
    return () => {
      clearTimeout(timer);
      cancelFind();
    };
  }, [id, findQuery, active, b.refreshVersion]);
  useEffect(() => {
    setFindQuery('');
    setShowFind(false);
    setShowInfo(false);
    setExpanded(false);
    heading.current?.focus();
  }, [id]);
  const jumpMatch = (direction: number, focus = true) => {
    const values = matches?.matches ?? [];
    if (!values.length) {
      if (matches?.next_cursor) void find(true, focus);
      return;
    }
    const next = matchIndex < 0 ? (direction < 0 ? values.length - 1 : 0) : matchIndex + direction;
    if (next >= values.length && matches?.next_cursor) {
      void find(true, focus);
      return;
    }
    const index = (next + values.length) % values.length;
    setMatchIndex(index);
    b.jump(values[index], focus);
  };
  const page = b.detail?.session.id === id && b.detail.filter === b.filter ? b.detail : null;
  const session = page?.session ?? b.selected;
  const effectiveQuery = findQuery || b.selectedSearch;
  const turns = groupBy(page?.events ?? [], (event) => event.turn);
  const copy = async (turn: number | null = null) => {
    if (!page || copying) return;
    const request = nextSessionRequest();
    copyRequest.current = request;
    setCopying(true);
    setCopyError('');
    try {
      const eventID =
        turn === null ? '' : (page.turns.find((item) => item.number === turn)?.event_id ?? '');
      const text = await readConversation(
        id,
        page.revision,
        turn,
        eventID,
        () => request === copyRequest.current,
      );
      if (text !== null)
        await copyToClipboard(
          latestSafeText.current(text),
          turn === null ? t('sessions:conversation') : t('sessions:turnConversation'),
        );
    } catch (error) {
      if (request === copyRequest.current) setCopyError(errorText(error));
    } finally {
      if (request === copyRequest.current) setCopying(false);
    }
  };
  return (
    <section
      className="session-detail"
      aria-label={t('sessions:details')}
      aria-busy={b.detailLoading}
    >
      {!session ? (
        <div className="session-detail-empty">{t('sessions:selectSession')}</div>
      ) : (
        <>
          <header className="session-detail-heading">
            <Button
              size="sm"
              variant="ghost"
              className="session-mobile-back"
              onClick={() => {
                b.setMobileDetail(false);
                requestAnimationFrame(() => b.searchRef.current?.focus());
              }}
            >
              {t('sessions:back')}
            </Button>
            <div className="session-detail-title">
              <IconButton
                className="list-toggle"
                label={t(b.collapsed ? 'sessions:showList' : 'sessions:hideList')}
                aria-expanded={!b.collapsed}
                onClick={() =>
                  b.collapsed ? b.panel.current?.expand() : b.panel.current?.collapse()
                }
              >
                {b.collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
              </IconButton>
              <h2 ref={heading} tabIndex={-1}>
                {safeText(
                  session.title ||
                    (session.subagent
                      ? t('sessions:sub') + ' · ' + (session.codex_id || session.id).slice(-8)
                      : t('sessions:missingRequest')),
                )}
              </h2>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline">
                    {t('sessions:continue')}
                    <ChevronDown />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    disabled={!session.resume_command}
                    onSelect={() =>
                      void copyToClipboard(session.resume_command!, t('sessions:resumeCommand'))
                    }
                  >
                    {t('sessions:copyResume')}
                  </DropdownMenuItem>
                  {onResume && (
                    <DropdownMenuItem
                      disabled={!session.resume_command || !session.project || !keyboardEnabled}
                      onSelect={() => onResume(session)}
                    >
                      {t('sessions:resume')}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              <IconButton
                label={t('sessions:infoTitle')}
                aria-expanded={showInfo}
                onClick={() => setShowInfo((value) => !value)}
              >
                <Info size={16} />
              </IconButton>
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={t('sessions:actions')}
                  className="row-menu"
                  disabled={copying}
                >
                  <Ellipsis size={17} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" aria-label={t('sessions:actions')}>
                  <DropdownMenuItem
                    onSelect={() => void copy()}
                    disabled={!page || b.detailLoading}
                  >
                    {t('sessions:copyConversation')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!session.codex_id}
                    onSelect={() => void copyToClipboard(session.codex_id!, t('sessions:id'))}
                  >
                    {t('sessions:copyID')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!session.project}
                    onSelect={() =>
                      void copyToClipboard(safeText(session.project), t('sessions:project'))
                    }
                  >
                    {t('sessions:copyDir')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div className="session-detail-meta">
              <span title={safeText(session.project)}>
                {safeText(projectLabel(session.project, b.list?.projects ?? []))}
              </span>
              <time>
                {localDate(session.updated_at)} · {localTime(session.updated_at)}
              </time>
            </div>
            {showInfo && (
              <dl className="session-info">
                {session.codex_id && (
                  <>
                    <dt>{t('sessions:id')}</dt>
                    <dd>
                      <code>{session.codex_id}</code>
                    </dd>
                  </>
                )}
                {session.cli && (
                  <>
                    <dt>Codex CLI</dt>
                    <dd>{safeText(session.cli)}</dd>
                  </>
                )}
                {session.created_at && (
                  <>
                    <dt>{t('sessions:created')}</dt>
                    <dd>
                      {localDate(session.created_at)} · {localTime(session.created_at)}
                    </dd>
                  </>
                )}
                {session.tokens != null && (
                  <>
                    <dt>{t('sessions:tokens')}</dt>
                    <dd>{session.tokens.toLocaleString()}</dd>
                  </>
                )}
                {!!session.compactions && (
                  <>
                    <dt>{t('sessions:compactions')}</dt>
                    <dd>{session.compactions}</dd>
                  </>
                )}
                {b.list?.source && (
                  <>
                    <dt>{t('sessions:source')}</dt>
                    <dd>{safeText(b.list.source)}</dd>
                  </>
                )}
                <dt>{t('sessions:project')}</dt>
                <dd>{safeText(session.project || t('sessions:unknownProject'))}</dd>
                {session.models.length > 0 && (
                  <>
                    <dt>{t('sessions:models')}</dt>
                    <dd>{safeText(session.models.join(' / '))}</dd>
                  </>
                )}
                {page && (
                  <>
                    <dt>{t('sessions:records')}</dt>
                    <dd>
                      {t('sessions:turns', {
                        turns: session.turn_count,
                        tools: session.tool_count,
                      })}
                    </dd>
                  </>
                )}
              </dl>
            )}
          </header>
          <div className="session-detail-toolbar">
            <div className="session-event-filters" aria-label={t('sessions:filter')}>
              {[
                { id: 'chat', label: t('sessions:conversation') },
                { id: 'changes', label: t('sessions:changes') },
                { id: 'all', label: t('sessions:activity') },
                { id: 'trace', label: t('sessions:trace') },
              ].map((item) => (
                <Button
                  key={item.id}
                  variant="ghost"
                  size="sm"
                  aria-pressed={(b.filter === 'error' ? 'all' : b.filter) === item.id}
                  className={
                    (b.filter === 'error' ? 'all' : b.filter) === item.id ? 'is-active' : ''
                  }
                  onClick={() => b.setFilter(item.id)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
            <div className="session-detail-actions">
              <IconButton
                label={t('sessions:map')}
                aria-pressed={showMap}
                disabled={!page?.turns.length}
                variant={showMap ? 'secondary' : 'ghost'}
                onClick={() => setShowMap(!showMap)}
              >
                <ChartNoAxesColumn />
              </IconButton>
              {(b.filter === 'all' || b.filter === 'error') && (
                <>
                  <Button
                    size="sm"
                    variant={b.filter === 'error' ? 'secondary' : 'ghost'}
                    aria-pressed={b.filter === 'error'}
                    onClick={() => b.setFilter(b.filter === 'error' ? 'all' : 'error')}
                  >
                    {t('sessions:errors')}
                    {session.failures ? ' ' + session.failures : ''}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="session-expand"
                    onClick={() => setExpanded((value) => !value)}
                  >
                    {expanded ? t('sessions:collapseTools') : t('sessions:expandTools')}
                  </Button>
                </>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t('sessions:jump')}
                    disabled={!page?.turns.length}
                  >
                    {t('sessions:turn')}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" aria-label={t('sessions:turnList')}>
                  {!!page?.turns.length && (
                    <DropdownMenuItem onSelect={() => b.jumpTurn(page.turns.at(-1)!.event_id)}>
                      {t('sessions:latest')}
                    </DropdownMenuItem>
                  )}
                  {page?.turns.map((turn) => (
                    <DropdownMenuItem
                      key={turn.event_id}
                      onSelect={() => b.jumpTurn(turn.event_id)}
                    >
                      {t('sessions:turnTitle', { value: turn.number })}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <IconButton
                ref={findButton}
                label={t('sessions:find')}
                aria-expanded={showFind}
                onClick={() => {
                  setShowFind((value) => !value);
                  if (showFind) setFindQuery('');
                }}
              >
                <Search size={16} />
              </IconButton>
            </div>
          </div>
          {showFind && (
            <div className="session-find-bar">
              <div className="session-find-input">
                <Input
                  aria-label={t('sessions:findInSession')}
                  value={findQuery}
                  onChange={(e) => setFindQuery(e.target.value)}
                  placeholder={t('sessions:findPlaceholder')}
                  autoComplete="off"
                  autoFocus
                  onKeyDown={(event) => {
                    if (
                      !active ||
                      !keyboardEnabled ||
                      event.altKey ||
                      event.ctrlKey ||
                      event.metaKey ||
                      event.nativeEvent.isComposing
                    )
                      return;
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      event.stopPropagation();
                      setShowFind(false);
                      setFindQuery('');
                      findButton.current?.focus();
                    } else if (event.key === 'Enter' && !finding && findQuery.trim()) {
                      event.preventDefault();
                      jumpMatch(event.shiftKey ? -1 : 1, false);
                    }
                  }}
                />
                {findQuery && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t('sessions:clearFind')}
                    onClick={() => setFindQuery('')}
                  >
                    <X size={14} />
                  </Button>
                )}
              </div>

              {findQuery.trim() && (
                <div className="session-find-matches">
                  <span role="status">
                    {finding
                      ? t('sessions:searching')
                      : matches?.matches.length
                        ? `${matchIndex + 1} / ${matches.matches.length}${matches.next_cursor ? '+' : ''}`
                        : t('sessions:noMatches')}
                  </span>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t('sessions:previousMatch')}
                    disabled={finding || !matches?.matches.length}
                    onClick={() => jumpMatch(-1)}
                  >
                    <ArrowUp size={15} />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t('sessions:nextMatch')}
                    disabled={finding || (!matches?.matches.length && !matches?.next_cursor)}
                    onClick={() => jumpMatch(1)}
                  >
                    <ArrowDown size={15} />
                  </Button>
                </div>
              )}
            </div>
          )}
          {showMap && page?.turns.length ? (
            <TurnMap
              turns={page.turns}
              matches={matches?.matches ?? []}
              current={b.focusEventID}
              jump={b.jumpTurn}
              open={(match) => {
                setMatchIndex(matches!.matches.indexOf(match));
                b.jump(match);
              }}
              safeText={safeText}
            />
          ) : null}
          <div className="session-timeline" key={id + b.filter}>
            {copying && (
              <p role="status" className="session-loading">
                <Spinner />
                {t('sessions:readingConversation')}
              </p>
            )}
            {copyError && (
              <p role="alert" className="session-error">
                {safeText(copyError)}
              </p>
            )}
            {findError && (
              <div role="alert" className="session-error">
                {safeText(findError)}
                <Button size="sm" variant="ghost" onClick={() => void find()}>
                  {t('sessions:retryFind')}
                </Button>
              </div>
            )}
            {b.detailError && (
              <div role="alert" className="session-error">
                {safeText(b.detailError)}
                <Button size="sm" variant="secondary" onClick={() => void b.loadDetail()}>
                  {t('sessions:retryDetails')}
                </Button>
              </div>
            )}
            {b.detailLoading && (
              <p role="status" className="session-loading">
                <Spinner />
                {t('sessions:loadingRecords')}
              </p>
            )}
            {!b.detailLoading && page && !page.events.length && (
              <div className="session-no-results">
                <h3>
                  {b.filter === 'error'
                    ? t('sessions:noErrors')
                    : b.filter === 'changes'
                      ? t('sessions:noChanges')
                      : b.filter === 'chat'
                        ? t('sessions:noConversation')
                        : t('sessions:noRecords')}
                </h3>
              </div>
            )}
            {b.filter === 'trace' && page && page.events.length ? (
              <Waterfall
                key={page.revision + ':' + b.refreshVersion}
                page={page}
                active={active && keyboardEnabled}
                safeText={safeText}
                jump={(event_id) => b.jump({ event_id, text_offset: 0 })}
              />
            ) : b.filter === 'changes' && page ? (
              <Changes
                key={page.revision + ':' + b.refreshVersion}
                page={page}
                safeText={safeText}
                jump={b.jumpTurn}
              />
            ) : (
              [...turns].map(([number, events]) => (
                <section
                  className="session-turn"
                  key={number}
                  aria-label={
                    number ? t('sessions:numberedTurn', { number }) : t('sessions:beforeTurns')
                  }
                >
                  <div className="session-turn-heading">
                    <span>
                      {number ? t('sessions:turnNumber', { number }) : t('sessions:beforeTurns')}
                    </span>
                    <time>{localTime(events[0]?.time)}</time>
                    {number > 0 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={copying || b.detailLoading}
                        onClick={() => void copy(number)}
                      >
                        {t('sessions:copyTurn')}
                      </Button>
                    )}
                  </div>
                  <TimelineEvents
                    conversation={b.filter === 'chat'}
                    events={events}
                    page={page!}
                    sessionID={id}
                    query={effectiveQuery}
                    expanded={expanded}
                    focusEventID={b.focusEventID}
                    safeText={safeText}
                  />
                </section>
              ))
            )}
            {page?.next_cursor && (
              <Button
                size="sm"
                variant="secondary"
                disabled={b.detailLoading}
                onClick={() => void b.loadDetail('', true)}
              >
                {t('sessions:loadMore')}
              </Button>
            )}
            <ReadIssues issues={page?.issues ?? matches?.issues ?? []} safeText={safeText} />
          </div>
        </>
      )}
    </section>
  );
}
