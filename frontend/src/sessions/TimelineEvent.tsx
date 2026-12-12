import { errorText, t } from '../i18n';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import { Copy } from 'lucide-react';
import { IconButton } from '../app/IconButton';
import { backend, type SessionEvent } from '../bridge/api';
import { copyToClipboard } from '../bridge/clipboard';
import { Highlight, localTime } from './SessionText';
const MarkdownMessage = lazy(() => import('./MarkdownMessage'));

export function activityLabel(event: SessionEvent) {
  if (event.kind === 'unknown') return t('sessions:unsupported');
  const action = event.action === 'Extension' ? event.name : event.action;
  switch (action) {
    case 'ImageView':
      return [t('sessions:viewImage'), event.name].filter(Boolean).join(' · ');
    case 'web.search':
    case 'WebSearch':
    case 'web_search_call':
    case 'web_search_end':
      return t('sessions:webSearch');
    case 'image_gen.generation':
    case 'ImageGeneration':
    case 'image_generation_call':
    case 'image_generation_end':
      return t('sessions:imageGeneration');
    case 'tool_search_call':
    case 'tool_search_output':
      return t('sessions:toolSearch');
    case 'clock.sleep':
      return t('sessions:sleep');
    case 'EnteredReviewMode':
      return t('sessions:reviewStart');
    case 'ExitedReviewMode':
      return t('sessions:reviewEnd');
    case 'sub_agent_activity':
    case 'SubAgentActivity':
      return t('sessions:agentActivity');
    case 'thread_rolled_back':
      return t('sessions:threadRollback');
    case 'thread_goal_updated':
      return t('sessions:goalUpdate');
    case 'warning':
      return t('sessions:warning');
    case 'error':
      return t('sessions:recordError');
    default:
      return event.name || t('sessions:tool');
  }
}

export function TimelineEvent({
  event,
  sessionID,
  revision,
  textStart = 0,
  query,
  expanded,
  forceOpen = false,
  safeText,
  changePath,
}: {
  event: SessionEvent;
  sessionID: string;
  revision: string;
  textStart?: number;
  query: string;
  expanded: boolean;
  forceOpen?: boolean;
  safeText: (text: string) => string;
  changePath?: string;
}) {
  const [open, setOpen] = useState(false);
  const [fragment, setFragment] = useState({
    text: event.text,
    start: textStart,
    next: event.text_cursor,
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [offset, setOffset] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [copying, setCopying] = useState(false);
  const [copyError, setCopyError] = useState('');
  const mounted = useRef(true);
  const latestSafeText = useRef(safeText);
  useEffect(() => {
    latestSafeText.current = safeText;
  }, [safeText]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const copyFull = async () => {
    setCopying(true);
    setCopyError('');
    try {
      const parts: string[] = [];
      let offset = 0;
      do {
        const page = await backend().ReadSessionText({
          id: sessionID,
          event_id: event.id,
          revision,
          change_path: changePath,
          offset,
        });
        if (!mounted.current) return;
        parts.push(page.text);
        offset = page.next_offset;
      } while (offset > 0);
      await copyToClipboard(latestSafeText.current(parts.join('')), t('sessions:fullText'));
    } catch (error) {
      if (mounted.current) setCopyError(errorText(error));
    } finally {
      if (mounted.current) setCopying(false);
    }
  };
  useEffect(() => {
    setOpen((expanded && event.kind === 'tool') || forceOpen);
  }, [expanded, forceOpen, event.kind]);
  useEffect(() => {
    setFragment({ text: event.text, start: textStart, next: event.text_cursor });
    setOffset(null);
    setError('');
  }, [event.text, event.text_cursor, textStart, revision]);
  useEffect(() => {
    if (open && event.deferred && offset === null) setOffset(0);
  }, [open, event.deferred, offset]);
  useEffect(() => {
    if (offset === null) return;
    let current = true;
    setLoading(true);
    setError('');
    void backend()
      .ReadSessionText({
        id: sessionID,
        event_id: event.id,
        revision,
        offset,
        change_path: changePath,
      })
      .then((result) => {
        if (current) setFragment({ text: result.text, start: offset, next: result.next_offset });
      })
      .catch((error) => {
        if (current) setError(errorText(error));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [offset, event.id, sessionID, revision, attempt, changePath]);
  const partial = fragment.next > 0 || fragment.start > 0;
  const copyFragment = () =>
    void copyToClipboard(
      safeText(fragment.text),
      partial ? t('sessions:excerpt') : t('sessions:content'),
    );
  const tool = event.kind !== 'user' && event.kind !== 'assistant';
  const display = safeText(fragment.text);
  const plain = (
    <pre className="session-message-text">
      <Highlight text={display} query={safeText(query)} />
    </pre>
  );
  const text = (
    <>
      {!!fragment.text && (
        <div className="session-copy-actions">
          {!tool && <strong>{event.kind === 'user' ? t('sessions:user') : 'Codex'}</strong>}
          {partial ? (
            <Button size="sm" variant="ghost" disabled={loading || copying} onClick={copyFragment}>
              {t('sessions:copyExcerpt')}
            </Button>
          ) : (
            <IconButton
              label={t(changePath ? 'sessions:copyPatch' : 'sessions:copyContent')}
              disabled={loading || copying}
              onClick={copyFragment}
            >
              <Copy size={14} />
            </IconButton>
          )}
          {partial && (
            <Button
              size="sm"
              variant="ghost"
              disabled={loading || copying}
              onClick={() => void copyFull()}
            >
              {copying ? t('sessions:loadingContent') : t('sessions:copyFull')}
            </Button>
          )}
        </div>
      )}
      {loading && <p role="status">{t('sessions:loadingRecords')}</p>}
      {changePath && !fragment.text && !loading && !error && offset !== null && (
        <p>{t('sessions:noPatch')}</p>
      )}
      {fragment.start > 0 && (
        <p className="session-fragment-note">
          {t('sessions:startingAt', { position: fragment.start + 1 })}
        </p>
      )}
      {changePath ? (
        <pre className="session-message-text patch">
          {display.split('\n').map((line, i) => (
            <span
              className={line.startsWith('+') ? 'addition' : line.startsWith('-') ? 'deletion' : ''}
              key={i}
            >
              {line}
              {'\n'}
            </span>
          ))}
        </pre>
      ) : !tool && !query && !partial && (/[\n`*_#]/.test(display) || display.includes('[')) ? (
        <Suspense fallback={plain}>
          <MarkdownMessage text={display} />
        </Suspense>
      ) : (
        plain
      )}
      {(fragment.next > 0 || fragment.start > 0) && (
        <div className="session-chunk-controls">
          <Button
            size="sm"
            variant="ghost"
            disabled={loading || fragment.start === 0}
            onClick={() => setOffset(Math.max(0, fragment.start - 8192))}
          >
            {t('sessions:previous')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={loading || !fragment.next}
            onClick={() => setOffset(fragment.next)}
          >
            {t('sessions:next')}
          </Button>
        </div>
      )}
      {error && (
        <div role="alert">
          {safeText(error)}
          <Button variant="ghost" size="sm" onClick={() => setAttempt((value) => value + 1)}>
            {t('sessions:retryExpand')}
          </Button>
        </div>
      )}
      {copyError && (
        <p role="alert" className="session-error">
          {safeText(copyError)}
        </p>
      )}
    </>
  );
  const match =
    query.trim() &&
    safeText(fragment.text).toLowerCase().includes(safeText(query.trim()).toLowerCase());
  const status =
    event.status === 'success'
      ? t('sessions:success')
      : event.status === 'error'
        ? t('sessions:failure')
        : t('sessions:unknownStatus');
  return (
    <article
      id={changePath ? undefined : `event-${event.id}`}
      tabIndex={-1}
      className={
        tool
          ? `session-tool-event ${event.status === 'error' ? 'has-error' : ''}`
          : `session-message session-message-${event.kind}`
      }
    >
      {tool ? (
        <details
          open={open || forceOpen || !!match}
          onToggle={(e) => setOpen(e.currentTarget.open)}
        >
          <summary>
            <span className="session-tool-chevron" aria-hidden="true">
              ›
            </span>
            <span>{safeText(activityLabel(event))}</span>
            <time>{localTime(event.time)}</time>
            {event.duration_ms != null && <span>{event.duration_ms} ms</span>}
            {event.exit_code != null && (
              <span>{t('sessions:exitCode', { code: event.exit_code })}</span>
            )}
            {event.kind === 'tool' && (
              <span className={`session-tool-status ${event.status === 'error' ? 'error' : ''}`}>
                {status}
              </span>
            )}
          </summary>
          {(open || forceOpen || !!match) && (
            <div className="session-tool-output">
              {event.kind === 'unknown' && <p>{safeText(event.name ?? '')}</p>}
              {text}
            </div>
          )}
        </details>
      ) : (
        text
      )}
    </article>
  );
}
