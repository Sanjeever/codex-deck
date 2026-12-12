import { useMemo, useState } from 'react';
import { RotateCcw, ArrowUpRight, Network, ChartColumn, ChevronDown } from 'lucide-react';
import { AgentTree } from './AgentTree';
import { PagedList } from './PagedList';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import { IconButton } from '../app/IconButton';
import { Spinner } from '../components/ui/spinner';
import type { SessionSummary } from '../bridge/api';
import { t } from '../i18n';
import { issueText, localDate, projectLabel } from '../sessions/SessionText';
import type { useInsights } from './useInsights';
import { defaults, dates, analyze, type Metric, type Filters } from './metrics';
import { Daily, Heatmap, Ranking, number } from './Charts';
import './insights.css';

export function Insights({
  controller: c,
  safeText,
  open,
}: {
  controller: ReturnType<typeof useInsights>;
  safeText: (text: string) => string;
  open: (session: SessionSummary) => void;
}) {
  const [selection, setFilters] = useState(defaults);
  const [metric, setMetric] = useState<Metric>('requests');
  const [query, setQuery] = useState('');
  const [tree, setTree] = useState(false);
  const data = c.report?.sessions;
  const issues = c.report?.issues ?? [];
  const issueTitle = t('sessions:issues', { count: issues.length });
  const options = useMemo(() => {
    const projects = new Set<string>(),
      models = new Set<string>(),
      years = new Set<string>([String(new Date().getFullYear())]);
    let undated = 0;
    for (const row of data ?? []) {
      undated += row.undated ?? 0;
      if (row.session.project) projects.add(row.session.project);
      for (const hour of row.hours) {
        if (hour.model) models.add(hour.model);
        years.add(hour.time.slice(0, 4));
      }
    }
    return {
      undated,
      projects: [...projects].sort(),
      models: [...models].sort(),
      years: [...years].sort().reverse(),
    };
  }, [data]);
  const filters = useMemo(
    () => ({
      ...selection,
      model: options.models.includes(selection.model) ? selection.model : '',
      project: options.projects.includes(selection.project) ? selection.project : '',
      range:
        selection.range.length !== 4 || options.years.includes(selection.range)
          ? selection.range
          : defaults.range,
    }),
    [selection, options],
  );
  const today = localDate(new Date().toISOString());
  const days = useMemo(
    () => dates(filters.range, new Date(today + 'T12:00:00')),
    [filters.range, today],
  );
  const result = useMemo(
    () => analyze(data ?? [], days, filters, metric),
    [data, days, filters, metric],
  );
  function change(patch: Partial<Filters>) {
    setFilters({ ...filters, day: '', hour: '', tool: '', length: '', ...patch });
  }
  const project = (key: string) => safeText(projectLabel(key, options.projects));
  const model = (key: string) => safeText(key || t('common:unknown'));
  const title = (session: SessionSummary) =>
    safeText(
      session.title ||
        (session.subagent
          ? t('sessions:sub') + ' · ' + (session.codex_id || session.id).slice(-8)
          : t('sessions:missingRequest')),
    );
  const needle = query.toLocaleLowerCase().trim();
  const rows = result.rows.filter(
    ({ session }) =>
      !needle ||
      (title(session) + ' ' + project(session.project)).toLocaleLowerCase().includes(needle),
  );
  const annual = days.length > 90;
  const longest = annual
    ? rows.reduce<(typeof rows)[number] | undefined>(
        (best, row) => (row.requests > (best?.requests ?? 0) ? row : best),
        undefined,
      )
    : null;
  const selectDay = (day: string) => change({ day, tool: filters.tool });
  const operationNames: Record<string, string> = {
    CommandExecution: t('insights:command'),
    FileChange: t('insights:fileChange'),
    ImageView: t('insights:imageView'),
    WebSearch: t('insights:webSearch'),
    ImageGeneration: t('insights:imageGeneration'),
    McpToolCall: t('insights:mcp'),
    DynamicToolCall: t('insights:dynamic'),
    CollabAgentToolCall: t('insights:collaboration'),
    Sleep: t('insights:sleep'),
    Extension: t('insights:extension'),
  };
  const selectTool = (tool: string, toolView = filters.toolView) => {
    setMetric('tools');
    change({ day: filters.day, hour: filters.hour, toolView, tool });
  };
  const empty = metric === 'tokens' ? t('insights:unknownTokens') : t('insights:empty');
  const switchView = (
    <IconButton
      label={t(tree ? 'insights:overview' : 'insights:agentTree')}
      onClick={() => {
        setQuery('');
        setTree(!tree);
      }}
    >
      {tree ? <ChartColumn /> : <Network />}
    </IconButton>
  );
  return (
    <section className="insights" aria-label={t('insights:title')} aria-busy={c.loading}>
      {c.error && (
        <p className="text-destructive" role="alert">
          {safeText(c.error)}{' '}
          <Button variant="ghost" size="sm" onClick={c.refresh}>
            {t('sessions:retryFind')}
          </Button>
        </p>
      )}
      {c.loading && !data && (
        <div role="status" className="empty-state gap-2">
          <Spinner />
          {t('sessions:loading')}
        </div>
      )}
      {c.report && (
        <>
          {(!!issues.length || !!options.undated) && (
            <div className="flex h-6 items-center gap-3 text-muted-foreground">
              {!!issues.length && (
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="ghost" size="xs">
                      {issueTitle}
                      <ChevronDown />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    aria-label={issueTitle}
                    className="flex w-[min(640px,90vw)] text-xs"
                    style={{ height: `min(65dvh, ${66 + issues.length * 44}px)` }}
                  >
                    <PagedList
                      title={issueTitle}
                      items={issues}
                      resetOn={issues}
                      rowHeight={44}
                      empty={t('sessions:noResults')}
                    >
                      {(issue, index) => {
                        const text = safeText(issueText(issue));
                        return (
                          <p
                            key={index}
                            className="line-clamp-2 self-center wrap-anywhere"
                            title={text}
                          >
                            {text}
                          </p>
                        );
                      }}
                    </PagedList>
                  </PopoverContent>
                </Popover>
              )}
              {!!options.undated && <p>{t('insights:undated', { count: options.undated })}</p>}
            </div>
          )}
          {!data?.length ? (
            <div className="empty-state">
              {t(c.report.missing ? 'sessions:missing' : 'sessions:empty')}
            </div>
          ) : tree ? (
            <>
              <div className="insight-filters">
                {switchView}
                <h2 className="font-medium">{t('insights:agentTree')}</h2>
                <Input
                  ref={c.search}
                  className="ml-auto max-w-72"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('insights:search')}
                  aria-label={t('insights:search')}
                />
              </div>
              <AgentTree data={data} open={open} safeText={safeText} title={title} query={needle} />
            </>
          ) : (
            <>
              <div className="insight-filters">
                {switchView}
                <select
                  aria-label={t('sessions:byProject')}
                  value={options.projects.indexOf(filters.project) + 1}
                  onChange={(e) =>
                    change({ project: options.projects[e.target.selectedIndex - 1] ?? '' })
                  }
                >
                  <option value={0}>{t('sessions:allProjects')}</option>
                  {options.projects.map((key, i) => (
                    <option key={key} value={i + 1}>
                      {project(key)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t('sessions:models')}
                  value={options.models.indexOf(filters.model) + 1}
                  onChange={(e) =>
                    change({ model: options.models[e.target.selectedIndex - 1] ?? '' })
                  }
                >
                  <option value={0}>{t('sessions:allModels')}</option>
                  {options.models.map((key, i) => (
                    <option value={i + 1} key={key}>
                      {model(key)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t('sessions:agents')}
                  value={filters.source}
                  onChange={(e) => change({ source: e.target.value })}
                >
                  {(['main', 'sub', 'includeAgents'] as const).map((k) => (
                    <option key={k} value={k}>
                      {t(`sessions:${k}`)}
                    </option>
                  ))}
                </select>
                <div className="flex-1" />
                <IconButton
                  label={t('insights:reset')}
                  onClick={() => {
                    setQuery('');
                    change(defaults);
                    setMetric('requests');
                  }}
                >
                  <RotateCcw />
                </IconButton>
                <select
                  aria-label={t('insights:range')}
                  value={filters.range}
                  onChange={(e) => change({ range: e.target.value })}
                >
                  {[7, 30, 90].map((n) => (
                    <option key={n} value={n}>
                      {t('insights:days', { count: n })}
                    </option>
                  ))}
                  {options.years.map((year) => (
                    <option key={year} value={year}>
                      {t('insights:year', { year })}
                    </option>
                  ))}
                </select>
              </div>
              <div className="insight-layout">
                <div className="insight-plots">
                  <section className="insight-trend">
                    <div className="insight-metrics flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <strong
                          className="truncate text-2xl tracking-tight font-semibold"
                          title={result.active ? number(result.total) : undefined}
                        >
                          {result.active ? number(result.total) : '—'}
                        </strong>
                        <div className="shrink-0">
                          <p>{t('insights:active', { count: result.active })}</p>
                          {metric === 'tokens' && <p>{t('insights:partial')}</p>}
                        </div>
                      </div>
                      <div className="flex gap-1">
                        {(['requests', 'tokens', 'tools'] as const).map((m) => (
                          <Button
                            key={m}
                            size="sm"
                            aria-pressed={m === metric}
                            variant={metric === m ? 'secondary' : 'ghost'}
                            onClick={() => {
                              setMetric(m);
                              change({});
                            }}
                          >
                            {t(`insights:${m === 'tools' ? filters.toolView : m}`)}
                          </Button>
                        ))}
                      </div>
                    </div>
                    {result.daily.size ? (
                      annual ? (
                        <Heatmap
                          days={days}
                          counts={result.daily}
                          selected={filters.day}
                          select={selectDay}
                        />
                      ) : (
                        <Daily
                          days={days}
                          counts={result.daily}
                          selected={filters.day}
                          select={selectDay}
                        />
                      )
                    ) : (
                      <div className="flex-1 grid place-items-center text-muted-foreground">
                        {empty}
                      </div>
                    )}
                    {longest && (
                      <button
                        className="flex items-center gap-2 w-full text-xs"
                        onClick={() => open(longest.session)}
                      >
                        <span className="text-muted-foreground">{t('insights:longest')}</span>
                        <span className="truncate flex-1 text-left">{title(longest.session)}</span>
                        {number(longest.requests)}
                        <ArrowUpRight size={14} />
                      </button>
                    )}
                  </section>
                  <Ranking
                    title={t('insights:projects')}
                    counts={result.projects}
                    selected={filters.project}
                    select={(project) => change({ project })}
                    label={project}
                  />
                  <Ranking
                    title={t('insights:models')}
                    counts={result.models}
                    selected={filters.model}
                    select={(model) => change({ model })}
                    label={model}
                  />
                  <Heatmap
                    counts={result.hours}
                    selected={filters.hour}
                    select={(hour) => change({ hour, tool: filters.tool })}
                  />
                  <Ranking
                    title={t('insights:distribution')}
                    action={
                      <select
                        className="cursor-pointer text-xs text-muted-foreground"
                        aria-label={t('insights:groupTools')}
                        value={filters.toolView}
                        onChange={(e) => selectTool('', e.target.value as Filters['toolView'])}
                      >
                        <option value="operations">{t('insights:byOperation')}</option>
                        <option value="tools">{t('insights:byName')}</option>
                      </select>
                    }
                    counts={result.tools}
                    selected={filters.tool}
                    select={selectTool}
                    label={
                      filters.toolView === 'operations' ? (key) => operationNames[key] : safeText
                    }
                  />
                  <Ranking
                    title={t('insights:length')}
                    counts={result.lengths}
                    selected={filters.length}
                    select={(length) => setFilters({ ...filters, length })}
                    label={(k) => k}
                    ordered
                  />
                </div>
                <aside className="insight-sessions">
                  <div className="px-1">
                    <Input
                      ref={c.search}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setQuery('');
                      }}
                      placeholder={t('insights:search')}
                      aria-label={t('insights:search')}
                    />
                  </div>
                  <PagedList
                    key={needle}
                    resetOn={filters}
                    title={t('insights:results', { count: rows.length })}
                    items={rows}
                    rowHeight={50}
                    empty={t('sessions:noResults')}
                  >
                    {({ session, value, latest }) => (
                      <button
                        key={session.id}
                        className="insight-result"
                        onClick={() => open(session)}
                      >
                        <span className="truncate text-[13px] font-medium">{title(session)}</span>
                        <span className="text-xs">{number(value)}</span>
                        <span className="truncate text-muted-foreground text-xs">
                          {project(session.project)} · {latest}
                        </span>
                      </button>
                    )}
                  </PagedList>
                </aside>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
