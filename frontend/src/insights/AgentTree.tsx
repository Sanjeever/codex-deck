import { useMemo, useState } from 'react';
import { ArrowUpRight, CornerDownRight } from 'lucide-react';
import { Button } from '../components/ui/button';
import type { SessionStats, SessionSummary } from '../bridge/api';
import { localDate, localTime } from '../sessions/SessionText';
import { t } from '../i18n';

type Node = { row: SessionStats; children: Node[]; parent?: Node };
export function families(data: SessionStats[]) {
  const nodes: Node[] = data.map((row) => ({ row, children: [] }));
  const byID = new Map<string, Node | null>();
  for (const node of nodes) {
    const id = node.row.session.codex_id;
    if (id) byID.set(id, byID.has(id) ? null : node);
  }
  for (const node of nodes) {
    const parent = node.row.parent && byID.get(node.row.parent);
    if (!parent) continue;
    node.parent = parent;
    parent.children.push(node);
  }
  // 重复 UUID、缺失的父会话和循环引用都不能推断为正常的根节点。
  const seen = new Set<Node>();
  const groups: { node: Node; depth: number }[][] = [];
  function visit(node: Node) {
    if (seen.has(node)) return;
    const stack = [{ node, depth: 0 }],
      group = [];
    while (stack.length) {
      const entry = stack.pop()!;
      if (seen.has(entry.node)) continue;
      seen.add(entry.node);
      group.push(entry);
      for (let i = entry.node.children.length - 1; i >= 0; i--)
        stack.push({ node: entry.node.children[i], depth: entry.depth + 1 });
    }
    groups.push(group);
  }
  for (const node of nodes)
    if (!node.parent && (node.children.length || node.row.parent)) visit(node);
  for (const node of nodes) if (node.parent) visit(node);
  return groups;
}
export function AgentTree({
  data,
  query,
  open,
  title,
  safeText,
}: {
  data: SessionStats[];
  query: string;
  open: (session: SessionSummary) => void;
  title: (session: SessionSummary) => string;
  safeText: (value: string) => string;
}) {
  const groups = useMemo(() => families(data), [data]);
  const [limit, setLimit] = useState(30);
  const results = groups.filter((group) =>
    group.some(
      ({
        node: {
          row: { session },
        },
      }) =>
        !query ||
        [title(session), safeText(session.project), safeText(session.models.join(' '))]
          .join(' ')
          .toLocaleLowerCase()
          .includes(query),
    ),
  );
  return (
    <section className="agent-tree" aria-label={t('insights:agentTree')}>
      {results.slice(0, limit).map((group) => (
        <div className="border rounded-lg mb-3 p-2 bg-popover" key={group[0].node.row.session.id}>
          {group.map(({ node, depth }) => {
            const { session, parent } = node.row;
            return (
              <button
                key={session.id}
                className="flex items-center text-left gap-3 w-full py-3 rounded hover:bg-accent pr-3"
                style={{ paddingLeft: 12 + Math.min(depth, 12) * 24 }}
                onClick={() => open(session)}
              >
                {depth > 0 && (
                  <CornerDownRight
                    aria-hidden="true"
                    size={15}
                    className="shrink-0 text-muted-foreground"
                  />
                )}
                <span className="flex-1 min-w-0">
                  <span className="block truncate font-medium">{title(session)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {!depth && parent ? t('insights:unknownParent') + ' · ' : ''}
                    {safeText(session.project)}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground max-w-[22%] truncate">
                  {safeText(session.models.join(' / '))}
                </span>
                <span className="text-xs tabular-nums">
                  {localDate(session.updated_at)} {localTime(session.updated_at)}
                </span>
                <ArrowUpRight size={14} />
              </button>
            );
          })}
        </div>
      ))}
      {results.length > limit && (
        <Button variant="ghost" onClick={() => setLimit(limit + 30)}>
          {t('insights:more')}
        </Button>
      )}
      {!results.length && (
        <p className="empty-state">{t(query ? 'sessions:noResults' : 'insights:noAgents')}</p>
      )}
    </section>
  );
}
