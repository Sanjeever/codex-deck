import { t } from '../i18n';
import { useEffect, useState, type RefObject } from 'react';
import { Button } from '../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '../components/ui/dropdown-menu';
import { Input } from '../components/ui/input';
import { ChevronDown, Ellipsis, ChartGantt } from 'lucide-react';
import { IconButton } from '../app/IconButton';
import { ResetAxis, ResetTrack, resetOrder, type ResetView } from './ResetTimeline';
import type { Account, QuotaWindow } from '../bridge/api';
import { ErrorDetails } from '../app/ErrorDetails';
import {
  accountName,
  creditCount,
  dateTime,
  lowQuotaThreshold,
  pendingConsumption,
  privateText,
  recoveryText,
  updatedAgo,
  usageStale,
  visibleAccounts,
  workspaceName,
} from './accounts';
import type { AccountFilter } from './accounts';

interface AccountTableProps {
  accounts: Account[];
  privacy: boolean;
  lowQuotaThreshold?: number;
  busy: string;
  query: string;
  sort: string;
  searchRef: RefObject<HTMLInputElement | null>;
  onQuery: (value: string) => void;
  onSort: (value: string) => void;
  onAction: (action: string, account: Account) => void;
  onAdd: () => void;
  onImport: () => void;
}

export function AccountTable({
  accounts,
  privacy,
  lowQuotaThreshold: configuredThreshold,
  busy,
  query,
  sort,
  searchRef,
  onQuery,
  onSort,
  onAction,
  onAdd,
  onImport,
}: AccountTableProps) {
  const [now, setNow] = useState(Date.now);
  const [filter, setFilter] = useState<AccountFilter>('all');
  const [timeline, setTimeline] = useState(false);
  const [period, setPeriod] = useState<ResetView['period']>('five_hour');
  const [cutoff, setCutoff] = useState(100);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  const threshold = lowQuotaThreshold(configuredThreshold);
  const visible = visibleAccounts(accounts, query, sort, now, filter, privacy, threshold);
  const view = timeline ? { period, cutoff, now } : null;
  if (view) visible.sort(resetOrder(view));
  const addAccount = (
    <div className="flex items-center gap-1">
      <Button size="sm" aria-keyshortcuts="Control+n Meta+n" disabled={!!busy} onClick={onAdd}>
        <span title={t('common:addShortcut')}>{t('accounts:addAccount')}</span>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t('common:addMethods')}
          disabled={!!busy}
          className="row-menu"
        >
          {!accounts.length && t('common:import')}
          <ChevronDown size={15} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" aria-label={t('common:addMethods')}>
          <DropdownMenuItem onSelect={onAdd}>{t('common:browserLogin')}</DropdownMenuItem>
          <DropdownMenuItem onSelect={onImport}>{t('common:importAuth')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
  if (accounts.length === 0) return <div className="empty-state">{addAccount}</div>;
  return (
    <>
      <div className="account-toolbar">
        <Input
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          aria-label={t('accounts:search')}
          className="max-w-64"

          ref={searchRef}
          placeholder={t('accounts:search')}
          autoComplete="off"
          title={t('accounts:searchShortcut')}
          aria-keyshortcuts="Control+f Meta+f"
        />

        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger className="sort-trigger" aria-label={t('accounts:filter')}>
              {
                {
                  all: t('accounts:all'),
                  low: t('accounts:low'),
                  auth: t('accounts:signInRequired'),
                }[filter]
              }{' '}
              ▾
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" aria-label={t('accounts:filter')}>
              <DropdownMenuItem onSelect={() => setFilter('all')}>
                {t('accounts:all')}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setFilter('low')}>
                {t('accounts:low')}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setFilter('auth')}>
                {t('accounts:signInRequired')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <IconButton
            label={t('accounts:timeline')}
            aria-pressed={timeline}
            variant={timeline ? 'secondary' : 'ghost'}
            onClick={() => setTimeline(!timeline)}
          >
            <ChartGantt />
          </IconButton>
          {timeline ? (
            <div className="flex gap-1">
              {(['five_hour', 'weekly'] as const).map((value) => (
                <Button
                  key={value}
                  size="sm"
                  variant={period === value ? 'secondary' : 'ghost'}
                  aria-pressed={period === value}
                  onClick={() => {
                    setPeriod(value);
                    setCutoff(100);
                  }}
                >
                  {value === 'five_hour' ? '5H' : 'Weekly'}
                </Button>
              ))}
            </div>
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={!!busy}
                className="sort-trigger"
                aria-label={t('accounts:sort')}
              >
                {(
                  {
                    name: t('accounts:name'),
                    quota: t('accounts:combinedQuota'),
                    five_hour: t('accounts:shortQuota'),
                    weekly: t('accounts:weeklyQuota'),
                  } as Record<string, string>
                )[sort] || t('accounts:defaultSort')}{' '}
                ▾
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" aria-label={t('accounts:sort')}>
                <DropdownMenuItem onSelect={() => onSort('')}>
                  {t('accounts:defaultSort')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onSort('name')}>
                  {t('accounts:name')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onSort('quota')}>
                  {t('accounts:combinedQuota')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onSort('five_hour')}>
                  {t('accounts:shortQuota')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onSort('weekly')}>
                  {t('accounts:weeklyQuota')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {addAccount}
        </div>
      </div>
      {visible.length === 0 && (
        <div className="py-12 text-center text-muted-foreground">
          <p>{t('accounts:noMatch')}</p>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setFilter('all');
              onQuery('');
            }}
          >
            {t('accounts:clearFilters')}
          </Button>
        </div>
      )}
      <div className="table-scroll">
        <table
          className={view ? 'reset-table' : undefined}
          aria-label={view ? t('accounts:timeline') : t('accounts:table')}
        >
          <thead>
            <tr>
              <th>{t('accounts:title')}</th>
              {view ? (
                <>
                  <th>
                    {t(
                      view.period === 'five_hour'
                        ? 'accounts:shortRemaining'
                        : 'accounts:weeklyRemaining',
                    )}
                  </th>
                  <th>
                    <ResetAxis view={view} setCutoff={setCutoff} />
                  </th>
                </>
              ) : (
                <>
                  <th>{t('accounts:plan')}</th>
                  <th>{t('accounts:shortRemaining')}</th>
                  <th>{t('accounts:weeklyRemaining')}</th>
                  <th>{t('accounts:credits')}</th>
                </>
              )}
              <th className="text-right">{t('accounts:actions')}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((account) => (
              <AccountRow
                key={account.id}
                account={account}
                view={view}
                accounts={accounts}
                privacy={privacy}
                busy={busy}
                now={now}
                threshold={threshold}
                onAction={onAction}
              />
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function AccountRow({
  view,
  account,
  accounts,
  privacy,
  busy,
  now,
  threshold,
  onAction,
}: Pick<AccountTableProps, 'accounts' | 'privacy' | 'busy' | 'onAction'> & {
  account: Account;
  view: ResetView | null;
  now: number;
  threshold: number;
}) {
  const name = accountName(account, privacy);
  const count = creditCount(account);
  const stale = usageStale(account, now);
  const pending = pendingConsumption(account);
  const safeText = (value: string) => privateText(value, privacy, accounts);
  return (
    <tr className={stale ? 'usage-stale' : undefined}>
      <td className="account-cell">
        <div className="flex items-center gap-2">
          <span className="font-medium break-all">{name}</span>
          {account.current && <span className="current-tag">{t('accounts:current')}</span>}
        </div>
        {account.alias && account.email && (
          <p className="mt-1 text-xs text-muted-foreground break-all">
            {privacy ? '••••@••••' : account.email}
          </p>
        )}
        <p
          className="mt-1 text-xs text-muted-foreground"
          title={workspaceName(account.account_id, privacy)}
        >
          {t('accounts:workspace')} {workspaceName(account.account_id, privacy).slice(0, 12)}
        </p>
        {account.auth_error && (
          <ErrorDetails
            label={t('accounts:signInRequired')}
            message={safeText(account.auth_error)}
            busy={busy}
            onAction={() => onAction('login', account)}
            actionLabel={t('accounts:signInAgain')}
          />
        )}
        {account.usage_error && (
          <ErrorDetails
            label={t('accounts:usageFailed')}
            message={safeText(account.usage_error)}
            busy={busy}
            onAction={() => onAction('refresh', account)}
            actionLabel={t('accounts:retryAccount')}
          />
        )}
        {account.credits_error && (
          <ErrorDetails
            label={t('accounts:creditsFailed')}
            message={safeText(account.credits_error)}
            busy={busy}
            onAction={() => onAction('credits', account)}
            actionLabel={t('accounts:retryCredits')}
          />
        )}
        {account.usage && (
          <p
            className="mt-2 text-[11px] text-muted-foreground"
            title={dateTime(account.usage.queried_at)}
          >
            {stale ? t('accounts:stale') : account.usage_error ? t('accounts:cached') : ''}
            {updatedAgo(account.usage.queried_at, now)}
          </p>
        )}
      </td>
      {view ? (
        <>
          <td>
            <Quota
              label={view.period === 'five_hour' ? '5H' : 'Weekly'}
              value={account.usage?.[view.period]}
              now={now}
              threshold={threshold}
            />
          </td>
          <td>
            <ResetTrack account={account} view={view} />
          </td>
        </>
      ) : (
        <>
          <td>
            <span className="plan-name">{account.plan || t('common:unknown')}</span>
          </td>
          <td>
            <Quota label="5H" value={account.usage?.five_hour} now={now} threshold={threshold} />
          </td>
          <td>
            <Quota label="Weekly" value={account.usage?.weekly} now={now} threshold={threshold} />
          </td>
          <td>
            <Button
              size="sm"
              variant="ghost"
              className="px-0"
              disabled={!!busy}
              onClick={() => onAction('credits', account)}
            >
              {count == null ? t('common:unknown') : t('accounts:creditCount', { count })}
            </Button>
          </td>
        </>
      )}
      <td>
        <div className="flex justify-end items-center gap-2">
          {!account.current && (
            <Button
              size="sm"
              variant="secondary"
              disabled={!!busy}
              onClick={() => onAction('switch', account)}
            >
              {t('accounts:switch')}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t('accounts:actionsFor', { name })}
              disabled={!!busy}
              className="row-menu"
            >
              <Ellipsis size={17} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" aria-label={t('accounts:menu')}>
              <DropdownMenuItem onSelect={() => onAction('alias', account)}>
                {t('accounts:editAlias')}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onAction('login', account)}>
                {t('accounts:signInAgain')}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onAction('refresh', account)}>
                {t('accounts:refreshUsage')}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onAction('credits', account)}>
                {t('accounts:creditDetails')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => onAction('consume', account)}
                disabled={count === 0 && !pending}
              >
                {pending ? t('accounts:retryCredit') : t('accounts:useCredit')}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onAction('export', account)}>
                {t('accounts:exportAuth')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => onAction('delete', account)}
                variant="destructive"
                disabled={account.current}
              >
                {t('accounts:delete')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </td>
    </tr>
  );
}

function Quota({
  label,
  value,
  now,
  threshold,
}: {
  label: string;
  value: QuotaWindow | null | undefined;
  now: number;
  threshold: number;
}) {
  if (!value) return <span className="text-muted-foreground">{t('common:unknown')}</span>;
  const percent = Math.round(value.remaining_percent * 10) / 10;
  return (
    <div className="quota">
      <div className="flex justify-end tabular-nums text-sm">{percent}%</div>
      <div
        role="meter"
        aria-label={t('accounts:remaining', {
          label,
          detail: value.remaining_percent <= threshold ? t('accounts:lowSuffix') : '',
        })}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-2 h-1 rounded-full bg-secondary overflow-hidden"
      >
        <div
          className={
            value.remaining_percent <= threshold ? 'quota-low h-full' : 'bg-foreground h-full'
          }
          style={{ width: percent + '%' }}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground" title={dateTime(value.reset_at)}>
        {recoveryText(value.reset_at, now)}
      </p>
    </div>
  );
}
