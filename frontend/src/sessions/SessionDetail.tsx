import { t } from '../i18n';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Button, Dropdown, Input, Spinner, TextField } from '@heroui/react';
import { ArrowDown, ArrowUp, Ellipsis, Info, Search, X } from 'lucide-react';
import { IconButton } from '../app/IconButton';
import { backend, type SessionMatchPage, type SessionSummary } from '../bridge/api';
import { groupBy, localDate, localTime, projectLabel, ReadIssues } from './SessionText';
import { TimelineEvents } from './TimelineEvents';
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
  const page = b.detail?.session.id === id ? b.detail : null;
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
              onPress={() => {
                b.setMobileDetail(false);
                requestAnimationFrame(() => b.searchRef.current?.focus());
              }}
            >
              {t('sessions:back')}
            </Button>
            <div className="session-detail-title">
              <h2 ref={heading} tabIndex={-1}>
                {safeText(session.title || t('sessions:missingRequest'))}
              </h2>
              <IconButton
                label={t('sessions:infoTitle')}
                aria-expanded={showInfo}
                onPress={() => setShowInfo((value) => !value)}
              >
                <Info size={16} />
              </IconButton>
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
                <dt>{t('sessions:project')}</dt>
                <dd>{safeText(session.project || t('sessions:unknownProject'))}</dd>
                {session.models.length > 0 && (
                  <>
                    <dt>{t('sessions:models')}</dt>
                    <dd>{safeText(session.models.join(' / '))}</dd>
                  </>
                )}
                <dt>{t('sessions:records')}</dt>
                <dd>
                  {t('sessions:turns', { turns: session.turn_count, tools: session.tool_count })}
                </dd>
              </dl>
            )}
          </header>
          <div className="session-detail-toolbar">
            <div className="session-event-filters" aria-label={t('sessions:filter')}>
              {[
                { id: 'chat', label: t('sessions:conversation') },
                { id: 'all', label: t('sessions:all') },
                { id: 'error', label: t('sessions:errors') },
              ].map((item) => (
                <Button
                  key={item.id}
                  variant="ghost"
                  size="sm"
                  aria-pressed={b.filter === item.id}
                  className={b.filter === item.id ? 'is-active' : ''}
                  onPress={() => b.setFilter(item.id)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
            <div className="session-detail-actions">
              {onResume && (
                <Button
                  size="sm"
                  variant="secondary"
                  isDisabled={!session.resume_command || !session.project || !keyboardEnabled}
                  onPress={() => onResume(session)}
                >
                  {t('sessions:resume')}
                </Button>
              )}
              <Dropdown>
                <Dropdown.Trigger
                  aria-label={t('sessions:actions')}
                  className="row-menu"
                  isDisabled={copying}
                >
                  <Ellipsis size={17} />
                </Dropdown.Trigger>
                <Dropdown.Popover>
                  <Dropdown.Menu
                    aria-label={t('sessions:actions')}
                    onAction={(key) => {
                      if (key === 'copy') void copy();
                      else
                        void copyToClipboard(session.resume_command!, t('sessions:resumeCommand'));
                    }}
                  >
                    <Dropdown.Item id="copy" isDisabled={!page || b.detailLoading}>
                      {t('sessions:copyConversation')}
                    </Dropdown.Item>
                    <Dropdown.Item id="resume" isDisabled={!session.resume_command}>
                      <span title={session.resume_command || t('sessions:invalidID')}>
                        {t('sessions:copyResume')}
                      </span>
                    </Dropdown.Item>
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown>
              {b.filter !== 'chat' && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="session-expand"
                  onPress={() => setExpanded((value) => !value)}
                >
                  {expanded ? t('sessions:collapseTools') : t('sessions:expandTools')}
                </Button>
              )}
              <Dropdown>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t('sessions:jump')}
                  isDisabled={!page?.turns.length}
                >
                  {t('sessions:turn')}
                </Button>
                <Dropdown.Popover>
                  <Dropdown.Menu
                    aria-label={t('sessions:turnList')}
                    onAction={(key) => b.jump({ event_id: String(key), text_offset: 0 })}
                  >
                    {page?.turns.map((turn) => (
                      <Dropdown.Item
                        key={turn.event_id}
                        id={turn.event_id}
                        textValue={t('sessions:turnTitle', { value: turn.number })}
                      >
                        {t('sessions:turnTitle', { value: turn.number })}
                      </Dropdown.Item>
                    ))}
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown>
              <IconButton
                ref={findButton}
                label={t('sessions:find')}
                aria-expanded={showFind}
                onPress={() => {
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
              <TextField
                aria-label={t('sessions:findInSession')}
                value={findQuery}
                onChange={setFindQuery}
              >
                <div className="session-find-input">
                  <Input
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
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      aria-label={t('sessions:clearFind')}
                      onPress={() => setFindQuery('')}
                    >
                      <X size={14} />
                    </Button>
                  )}
                </div>
              </TextField>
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
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label={t('sessions:previousMatch')}
                    isDisabled={finding || !matches?.matches.length}
                    onPress={() => jumpMatch(-1)}
                  >
                    <ArrowUp size={15} />
                  </Button>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label={t('sessions:nextMatch')}
                    isDisabled={finding || (!matches?.matches.length && !matches?.next_cursor)}
                    onPress={() => jumpMatch(1)}
                  >
                    <ArrowDown size={15} />
                  </Button>
                </div>
              )}
            </div>
          )}
          <div className="session-timeline">
            {copying && (
              <p role="status" className="session-loading">
                <Spinner size="sm" />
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
                <Button size="sm" variant="ghost" onPress={() => void find()}>
                  {t('sessions:retryFind')}
                </Button>
              </div>
            )}
            {b.detailError && (
              <div role="alert" className="session-error">
                {safeText(b.detailError)}
                <Button size="sm" variant="secondary" onPress={() => void b.loadDetail()}>
                  {t('sessions:retryDetails')}
                </Button>
              </div>
            )}
            {b.detailLoading && (
              <p role="status" className="session-loading">
                <Spinner size="sm" />
                {t('sessions:loadingRecords')}
              </p>
            )}
            {!b.detailLoading && page && !page.events.length && (
              <div className="session-no-results">
                <h3>
                  {b.filter === 'error'
                    ? t('sessions:noErrors')
                    : b.filter === 'chat'
                      ? t('sessions:noConversation')
                      : t('sessions:noRecords')}
                </h3>
              </div>
            )}
            {[...turns].map(([number, events]) => (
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
                      isDisabled={copying || b.detailLoading}
                      onPress={() => void copy(number)}
                    >
                      {t('sessions:copyTurn')}
                    </Button>
                  )}
                </div>
                <TimelineEvents
                  events={events}
                  page={page!}
                  sessionID={id}
                  query={effectiveQuery}
                  expanded={expanded}
                  focusEventID={b.focusEventID}
                  safeText={safeText}
                />
              </section>
            ))}
            {page?.next_cursor && (
              <Button
                size="sm"
                variant="secondary"
                isDisabled={b.detailLoading}
                onPress={() => void b.loadDetail('', true)}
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
