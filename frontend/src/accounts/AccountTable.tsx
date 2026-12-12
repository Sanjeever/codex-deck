import { t } from '../i18n';
import { useEffect, useState, type RefObject } from 'react';
import { Button, Dropdown, Input, Meter, TextField } from '@heroui/react';
import { ChevronDown, Ellipsis } from 'lucide-react';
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
  const addAccount = (
    <div className="flex items-center gap-1">
      <Button size="sm" aria-keyshortcuts="Control+n Meta+n" isDisabled={!!busy} onPress={onAdd}>
        <span title={t('common:addShortcut')}>{t('accounts:addAccount')}</span>
      </Button>
      <Dropdown>
        <Dropdown.Trigger
          aria-label={t('common:addMethods')}
          isDisabled={!!busy}
          className="row-menu"
        >
          {!accounts.length && t('common:import')}
          <ChevronDown size={15} />
        </Dropdown.Trigger>
        <Dropdown.Popover>
          <Dropdown.Menu
            aria-label={t('common:addMethods')}
            onAction={(key) => (key === 'import' ? onImport() : onAdd())}
          >
            <Dropdown.Item id="login">{t('common:browserLogin')}</Dropdown.Item>
            <Dropdown.Item id="import">{t('common:importAuth')}</Dropdown.Item>
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
    </div>
  );
  if (accounts.length === 0) return <div className="empty-state">{addAccount}</div>;
  return (
    <>
      <div className="account-toolbar">
        <TextField
          value={query}
          onChange={onQuery}
          aria-label={t('accounts:search')}
          className="max-w-64"
        >
          <Input
            ref={searchRef}
            placeholder={t('accounts:search')}
            autoComplete="off"
            title={t('accounts:searchShortcut')}
            aria-keyshortcuts="Control+f Meta+f"
          />
        </TextField>
        <div className="flex flex-wrap items-center gap-2">
          <Dropdown>
            <Dropdown.Trigger className="sort-trigger" aria-label={t('accounts:filter')}>
              {
                {
                  all: t('accounts:all'),
                  low: t('accounts:low'),
                  auth: t('accounts:signInRequired'),
                }[filter]
              }{' '}
              ▾
            </Dropdown.Trigger>
            <Dropdown.Popover>
              <Dropdown.Menu
                aria-label={t('accounts:filter')}
                selectionMode="single"
                selectedKeys={[filter]}
                onAction={(key) => setFilter(String(key) as AccountFilter)}
              >
                <Dropdown.Item id="all">{t('accounts:all')}</Dropdown.Item>
                <Dropdown.Item id="low">{t('accounts:low')}</Dropdown.Item>
                <Dropdown.Item id="auth">{t('accounts:signInRequired')}</Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
          <Dropdown>
            <Dropdown.Trigger
              isDisabled={!!busy}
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
            </Dropdown.Trigger>
            <Dropdown.Popover>
              <Dropdown.Menu
                aria-label={t('accounts:sort')}
                selectionMode="single"
                selectedKeys={[sort || 'default']}
                onAction={(key) => onSort(String(key) === 'default' ? '' : String(key))}
              >
                <Dropdown.Item id="default">{t('accounts:defaultSort')}</Dropdown.Item>
                <Dropdown.Item id="name">{t('accounts:name')}</Dropdown.Item>
                <Dropdown.Item id="quota">{t('accounts:combinedQuota')}</Dropdown.Item>
                <Dropdown.Item id="five_hour">{t('accounts:shortQuota')}</Dropdown.Item>
                <Dropdown.Item id="weekly">{t('accounts:weeklyQuota')}</Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
          {addAccount}
        </div>
      </div>
      {visible.length === 0 && (
        <div className="py-12 text-center text-muted">
          <p>{t('accounts:noMatch')}</p>
          <Button
            size="sm"
            variant="ghost"
            onPress={() => {
              setFilter('all');
              onQuery('');
            }}
          >
            {t('accounts:clearFilters')}
          </Button>
        </div>
      )}
      <div className="table-scroll">
        <table aria-label={t('accounts:table')}>
          <thead>
            <tr>
              <th>{t('accounts:title')}</th>
              <th>{t('accounts:plan')}</th>
              <th>{t('accounts:shortRemaining')}</th>
              <th>{t('accounts:weeklyRemaining')}</th>
              <th>{t('accounts:credits')}</th>
              <th className="text-right">{t('accounts:actions')}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((account) => (
              <AccountRow
                key={account.id}
                account={account}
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
  account,
  accounts,
  privacy,
  busy,
  now,
  threshold,
  onAction,
}: Pick<AccountTableProps, 'accounts' | 'privacy' | 'busy' | 'onAction'> & {
  account: Account;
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
          <p className="mt-1 text-xs text-muted break-all">
            {privacy ? '••••@••••' : account.email}
          </p>
        )}
        <p className="mt-1 text-xs text-muted" title={workspaceName(account.account_id, privacy)}>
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
          <p className="mt-2 text-[11px] text-muted" title={dateTime(account.usage.queried_at)}>
            {stale ? t('accounts:stale') : account.usage_error ? t('accounts:cached') : ''}
            {updatedAgo(account.usage.queried_at, now)}
          </p>
        )}
      </td>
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
          isDisabled={!!busy}
          onPress={() => onAction('credits', account)}
        >
          {count == null ? t('common:unknown') : t('accounts:creditCount', { count })}
        </Button>
      </td>
      <td>
        <div className="flex justify-end items-center gap-2">
          {!account.current && (
            <Button
              size="sm"
              variant="secondary"
              isDisabled={!!busy}
              onPress={() => onAction('switch', account)}
            >
              {t('accounts:switch')}
            </Button>
          )}
          <Dropdown>
            <Dropdown.Trigger
              aria-label={t('accounts:actionsFor', { name })}
              isDisabled={!!busy}
              className="row-menu"
            >
              <Ellipsis size={17} />
            </Dropdown.Trigger>
            <Dropdown.Popover>
              <Dropdown.Menu
                aria-label={t('accounts:menu')}
                onAction={(key) => onAction(String(key), account)}
              >
                <Dropdown.Item id="alias">{t('accounts:editAlias')}</Dropdown.Item>
                <Dropdown.Item id="login">{t('accounts:signInAgain')}</Dropdown.Item>
                <Dropdown.Item id="refresh">{t('accounts:refreshUsage')}</Dropdown.Item>
                <Dropdown.Item id="credits">{t('accounts:creditDetails')}</Dropdown.Item>
                <Dropdown.Item id="consume" isDisabled={count === 0 && !pending}>
                  {pending ? t('accounts:retryCredit') : t('accounts:useCredit')}
                </Dropdown.Item>
                <Dropdown.Item id="export">{t('accounts:exportAuth')}</Dropdown.Item>
                <Dropdown.Item id="delete" variant="danger" isDisabled={account.current}>
                  {t('accounts:delete')}
                </Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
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
  if (!value) return <span className="text-muted">{t('common:unknown')}</span>;
  const percent = Math.round(value.remaining_percent * 10) / 10;
  return (
    <div className="quota">
      <Meter
        aria-label={t('accounts:remaining', {
          label,
          detail: value.remaining_percent <= threshold ? t('accounts:lowSuffix') : '',
        })}
        value={percent}
        minValue={0}
        maxValue={100}
        className="gap-2"
        size="sm"
      >
        <Meter.Output className="tabular-nums text-sm">{percent}%</Meter.Output>
        <Meter.Track className="h-1">
          <Meter.Fill className={value.remaining_percent <= threshold ? 'quota-low' : ''} />
        </Meter.Track>
      </Meter>
      <p className="mt-2 text-xs text-muted" title={dateTime(value.reset_at)}>
        {recoveryText(value.reset_at, now)}
      </p>
    </div>
  );
}
