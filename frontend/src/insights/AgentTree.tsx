import { useMemo } from 'react';
import { ArrowUpRight, CornerDownRight } from 'lucide-react';
import { PagedList } from './PagedList';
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
  const results = groups
    .filter((group) =>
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
    )
    .flat();
  return (
    <section
      className="agent-tree flex flex-1 min-h-0 border rounded-lg p-3 bg-popover"
      aria-label={t('insights:agentTree')}
    >
      <PagedList
        key={query}
        title={t('insights:results', { count: results.length })}
        items={results}
        resetOn={groups}
        rowHeight={52}
        empty={t(query ? 'sessions:noResults' : 'insights:noAgents')}
      >
        {({ node, depth }) => {
          const { session, parent } = node.row;
          return (
            <button
              key={session.id}
              className="flex items-center text-left gap-3 w-full rounded hover:bg-accent pr-3 border-t border-transparent data-[root=true]:border-border"
              data-root={!depth}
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
                  {depth && node.parent ? title(node.parent.row.session) + ' · ' : ''}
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
        }}
      </PagedList>
    </section>
  );
}
