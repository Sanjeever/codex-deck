import { t } from '../i18n';
import { backend } from '../bridge/api';

// Read independently of the displayed filter, event pages and text fragments.
export async function readConversation(
  id: string,
  revision: string,
  turn: number | null,
  eventID: string,
  current: () => boolean,
) {
  const parts: string[] = [];
  let cursor = '';
  let lastTurn = -1;
  do {
    const page = await backend().ReadSession({
      id,
      filter: 'chat',
      cursor,
      event_id: cursor ? '' : eventID,
    });
    if (!current()) return null;
    if (page.revision !== revision) throw new Error(t('sessions:changed'));
    if (!parts.length) {
      if (turn === null) parts.push(`# ${page.session.title || t('sessions:conversationTitle')}`);
      for (const issue of page.issues)
        parts.push(
          t('sessions:issueLine', {
            value: issue.file,
            detail: issue.line ? `:${issue.line}` : '',
            extra: issue.message + ((issue.count ?? 0) > 1 ? ' × ' + issue.count : ''),
          }),
        );
    }
    for (const event of page.events) {
      if (turn !== null && event.turn !== turn) return parts.join('\n\n');
      if (event.turn !== lastTurn) {
        parts.push(
          `## ${event.turn ? t('sessions:turnTitle', { value: event.turn }) : t('sessions:beforeTurns')}`,
        );
        lastTurn = event.turn;
      }
      let text = event.text;
      let offset = event.text_cursor;
      while (offset > 0) {
        const fragment = await backend().ReadSessionText({
          id,
          event_id: event.id,
          revision,
          offset,
        });
        if (!current()) return null;
        text += fragment.text;
        offset = fragment.next_offset;
      }
      parts.push(`### ${event.kind === 'user' ? t('sessions:user') : 'Codex'}\n\n${text}`);
    }
    cursor = page.next_cursor;
  } while (cursor);
  return parts.join('\n\n');
}
