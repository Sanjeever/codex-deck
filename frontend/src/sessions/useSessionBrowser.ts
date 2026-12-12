import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { usePanelRef } from 'react-resizable-panels';
import { errorText } from '../i18n';
import {
  backend,
  type SessionListPage,
  type SessionReadPage,
  type SessionSummary,
  type SessionMatch,
} from '../bridge/api';

let requestSequence = Date.now() * 1000;
export const nextSessionRequest = () => ++requestSequence;

export type DisplayPage = SessionReadPage & {
  filter?: string;
  textStarts?: Record<string, number>;
};

export function useSessionBrowser(active: boolean) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, updateSearch] = useState('');
  const [content, setContent] = useState(false);
  const [agents, setAgents] = useState('main');
  const [model, setModel] = useState('');
  const panel = usePanelRef();
  const [collapsed, setCollapsed] = useState(false);
  const setSearch = (value: string) => {
    updateSearch(value);
    setContent(false);
  };
  const [project, setProject] = useState('');
  const [date, setDate] = useState('');
  const [list, setList] = useState<SessionListPage | null>(null);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [listSearch, setListSearch] = useState('');
  const loadedListKey = useRef('');
  const loadedDetailKey = useRef('');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const listRequest = useRef(0);
  const [selected, setSelected] = useState<SessionSummary | null>(null);
  const [mobileDetail, setMobileDetail] = useState(false);
  const [filter, setFilter] = useState('chat');
  const [selectedSearch, setSelectedSearch] = useState('');
  const [target, setTarget] = useState<{
    event_id: string;
    text_offset: number;
    focus: boolean;
  } | null>(null);
  const [detail, setDetail] = useState<DisplayPage | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const detailRequest = useRef(0);
  const pendingFocus = useRef<{ id: string; focus: boolean } | null>(null);
  useEffect(() => {
    const pending = pendingFocus.current;
    if (!pending || !detail) return;
    pendingFocus.current = null;
    const element = document.getElementById(`event-${pending.id}`);
    if (pending.focus) element?.focus();
    else element?.scrollIntoView({ block: 'nearest' });
  }, [detail]);
  const id = selected?.id ?? '';
  const initialEvent = selected?.match_event_id ?? '';
  const initialOffset = selected?.match_text_offset ?? 0;
  const listKey = JSON.stringify([search, content, agents, model, project, date, refreshVersion]);
  const detailKey = JSON.stringify([
    id,
    filter,
    initialEvent,
    initialOffset,
    refreshVersion,
    target,
  ]);
  const cancelList = () => {
    const request = listRequest.current;
    listRequest.current = 0;
    if (request)
      void backend()
        .CancelSessionRequest('list', request)
        .catch((error) => setListError(errorText(error)));
  };
  const cancelDetail = () => {
    const request = detailRequest.current;
    detailRequest.current = 0;
    if (request)
      void backend()
        .CancelSessionRequest('detail', request)
        .catch((error) => setDetailError(errorText(error)));
  };

  const loadList = useCallback(
    async (append = false) => {
      cancelList();
      let request = 0;
      setListLoading(true);
      setListError('');
      try {
        let cursor = append ? (list?.next_cursor ?? '') : '';
        let preview = !list && !search && !append;
        let accumulated = append ? list : null;
        let received = 0;
        do {
          request = nextSessionRequest();
          listRequest.current = request;
          const result: SessionListPage = await backend().ListSessions({
            search,
            project,
            date,
            cursor,
            preview,
            model,
            agents,
            scope: content ? 'content' : 'metadata',
            request_id: request,
          });
          if (request !== listRequest.current) return;
          const earlier = accumulated;
          accumulated =
            earlier && cursor
              ? {
                  ...result,
                  sessions: [...earlier.sessions, ...result.sessions],
                  issues: [
                    ...new Map(
                      [...earlier.issues, ...result.issues].map((i) => [JSON.stringify(i), i]),
                    ).values(),
                  ],
                }
              : result;
          setListSearch(search);
          loadedListKey.current = '';
          setList(accumulated);
          cursor = result.next_cursor;
          received += result.sessions.length;
          preview = false;
          if (!result.partial && (!content || !cursor || received >= 40)) break;
        } while (request === listRequest.current);
        loadedListKey.current = listKey;
      } catch (error) {
        if (request === listRequest.current) setListError(errorText(error));
      } finally {
        if (request === listRequest.current) {
          setListLoading(false);
          listRequest.current = 0;
        }
      }
    },
    [search, project, date, list, content, model, agents, listKey],
  );
  const startList = useEffectEvent(() => void loadList());

  useEffect(() => {
    cancelList();
    if (!active) {
      setListLoading(false);
      return;
    }
    if (loadedListKey.current === listKey) {
      setListLoading(false);
      setListError('');
      return;
    }
    setListLoading(true);
    const timer = setTimeout(startList, search && !content ? 70 : 0);
    return () => {
      clearTimeout(timer);
      cancelList();
    };
  }, [active, search, content, listKey]);

  const loadDetail = useCallback(
    async (eventID = '', append = false, textOffset = 0) => {
      if (!id) return;
      cancelDetail();
      const request = nextSessionRequest();
      detailRequest.current = request;
      setDetailLoading(true);
      setDetailError('');
      try {
        const result: DisplayPage = await backend().ReadSession({
          id,
          filter,
          lazy: true,
          event_id: eventID,
          cursor: append ? (detail?.next_cursor ?? '') : '',
          request_id: request,
        });
        if (request !== detailRequest.current) return;
        result.filter = filter;
        if (textOffset > 0 && eventID) {
          const offset = Math.max(0, textOffset - 40);
          const text = await backend().ReadSessionText({
            id,
            event_id: eventID,
            revision: result.revision,
            offset,
          });
          if (request !== detailRequest.current) return;
          result.events = result.events.map((event) =>
            event.id === eventID
              ? { ...event, text: text.text, text_cursor: text.next_offset }
              : event,
          );
          result.textStarts = { [eventID]: offset };
        }
        loadedDetailKey.current = detailKey;
        pendingFocus.current = eventID ? { id: eventID, focus: target?.focus !== false } : null;
        setDetail((previous) =>
          append && previous?.revision === result.revision
            ? {
                ...result,
                events: [...previous.events, ...result.events],
                textStarts: { ...previous.textStarts, ...result.textStarts },
              }
            : result,
        );
      } catch (error) {
        if (request === detailRequest.current) setDetailError(errorText(error));
      } finally {
        if (request === detailRequest.current) {
          setDetailLoading(false);
          detailRequest.current = 0;
        }
      }
    },
    [id, filter, detail?.next_cursor, detailKey, target],
  );

  useEffect(() => {
    cancelDetail();
    if (!active || !id) {
      setDetailLoading(false);
      return;
    }
    if (loadedDetailKey.current === detailKey) {
      setDetailLoading(false);
      setDetailError('');
      return;
    }
    void loadDetail(
      filter === 'all'
        ? (target?.event_id ?? initialEvent)
        : filter === 'chat'
          ? (target?.event_id ?? '')
          : '',
      false,
      filter === 'all' ? (target?.text_offset ?? initialOffset) : 0,
    );
    return () => cancelDetail();
  }, [active, id, filter, initialEvent, initialOffset, detailKey, loadDetail, target]);

  const select = (session: SessionSummary) => {
    setSelected(session);
    setSelectedSearch(session.match_event_id ? listSearch : '');
    setFilter(session.match_event_id ? 'all' : 'chat');
    setTarget(null);
    setMobileDetail(true);
  };
  const focusSearch = () => {
    setMobileDetail(false);
    panel.current?.expand();
    requestAnimationFrame(() => searchRef.current?.focus());
  };
  const refresh = () => setRefreshVersion((value) => value + 1);
  const jump = (match: Pick<SessionMatch, 'event_id' | 'text_offset'>, focus = true) => {
    // Find and turn navigation intentionally return to the unfiltered timeline.
    setFilter('all');
    setTarget({ ...match, focus });
  };
  return {
    content,
    setContent,
    agents,
    setAgents,
    model,
    setModel,
    panel,
    collapsed,
    setCollapsed,
    searchRef,
    search,
    setSearch,
    project,
    setProject,
    date,
    setDate,
    list,
    listSearch,
    listLoading,
    listError,
    loadList,
    refresh,
    refreshVersion,
    selected,
    selectedSearch,
    select,
    focusEventID:
      filter === 'all'
        ? (target?.event_id ?? initialEvent)
        : filter === 'chat'
          ? (target?.event_id ?? '')
          : '',
    mobileDetail,
    setMobileDetail,
    focusSearch,
    filter,
    setFilter: (value: string) => {
      setTarget(null);
      setFilter(value);
    },
    jumpTurn: (event_id: string) => {
      setFilter('chat');
      setTarget({ event_id, text_offset: 0, focus: true });
    },
    detail,
    detailLoading,
    detailError,
    loadDetail,
    jump,
  };
}

export type SessionBrowserController = ReturnType<typeof useSessionBrowser>;
