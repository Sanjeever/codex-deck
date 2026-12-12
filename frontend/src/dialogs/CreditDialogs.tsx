import { t } from '../i18n';
import { Button } from '../components/ui/button';
import { backend, type Account } from '../bridge/api';
import {
  accountName,
  creditCount,
  dateTime,
  pendingConsumption,
  privateText,
  workspaceName,
} from '../accounts/accounts';
import { notify } from '../notifications/Notifications';
import { DialogFrame } from './DialogFrame';
import type { Dialog, DialogProps } from './DialogHost';

export function CreditDialogs({
  dialog,
  state,
  busy,
  run,
  onClose,
  setDialog,
  prepareCredit,
}: DialogProps & {
  dialog: Extract<Dialog, { kind: 'consume' | 'credits' }>;
  prepareCredit: (account: Account, creditID?: string) => void;
}) {
  const privacy = state.preferences.privacy;
  if (dialog.kind === 'consume')
    return (
      <DialogFrame
        title={t('accounts:useCredit')}
        busy={busy}
        onClose={onClose}
        actions={
          <Button
            disabled={!!busy}
            onClick={() => {
              setDialog({ ...dialog, request: { ...dialog.request, started: true } });
              void run(
                t('accounts:redeeming'),
                () => backend().Consume(dialog.account.id, dialog.request.id),
                (result) => {
                  const messages: Record<string, string> = {
                    reset: t('accounts:resetSuccess', { value: result.windows_reset }),
                    already_redeemed: t('accounts:alreadyRedeemed'),
                    nothing_to_reset: t('accounts:noWindows'),
                    no_credit: t('accounts:noCredits'),
                  };
                  if (result.refresh_error) {
                    setDialog({ kind: 'credits', account: dialog.account });
                    notify(
                      'error',
                      messages[result.code],
                      t('accounts:refreshFailed', { value: result.refresh_error }),
                    );
                  } else {
                    setDialog(null);
                    notify('success', messages[result.code]);
                  }
                },
              );
            }}
          >
            {dialog.request.started ? t('accounts:retryRequest') : t('accounts:confirmUse')}
          </Button>
        }
      >
        <div className="space-y-2">
          <p>{t('accounts:forAccount', { name: accountName(dialog.account, privacy) })}</p>
          <p className="text-xs text-muted-foreground break-all">
            {dialog.account.alias && `${privacy ? '••••@••••' : dialog.account.email} · `}
            {t('accounts:workspace')} {workspaceName(dialog.account.account_id, privacy)}
          </p>
        </div>
      </DialogFrame>
    );

  const account = state.accounts.find((a) => a.id === dialog.account.id) ?? dialog.account;
  const count = creditCount(account);
  const pending = pendingConsumption(account);
  return (
    <DialogFrame
      title={t('accounts:credits')}
      busy={busy}
      onClose={onClose}
      closeLabel={t('common:close')}
      actions={
        <>
          <Button
            variant="secondary"
            disabled={!!busy}
            onClick={() =>
              void run(t('accounts:loadingCredits'), () => backend().RefreshCredits(account.id))
            }
          >
            {t('common:refresh')}
          </Button>
          <Button
            disabled={!!busy || (count === 0 && !pending)}
            onClick={() => prepareCredit(account)}
          >
            {pending ? t('accounts:retryCredit') : t('accounts:useCredit')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm">
          {accountName(account, privacy)}{' '}
          <span className="ml-2 text-muted-foreground">
            {count != null ? t('accounts:availableCount', { count }) : t('accounts:unknownCount')}
          </span>
        </p>
        {account.credits_error && (
          <p role="alert" className="text-sm text-destructive break-words">
            {privateText(account.credits_error, privacy, state.accounts)}
          </p>
        )}
        {account.credits?.credits?.length ? (
          <ul className="space-y-3">
            {account.credits.credits.map((credit) => (
              <li key={credit.id} className="credit-item">
                <div>
                  <p className="text-sm">{credit.title || credit.id}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {(
                      {
                        available: t('accounts:available'),
                        redeemed: t('accounts:redeemed'),
                        expired: t('accounts:expired'),
                        redeeming: t('accounts:redeemingStatus'),
                      } as Record<string, string>
                    )[credit.status] || credit.status}{' '}
                    ·{' '}
                    {credit.expires_at
                      ? t('accounts:expires', { value: dateTime(credit.expires_at) })
                      : t('accounts:noExpiry')}
                  </p>
                </div>
                {credit.status === 'available' && credit.reset_type === 'codex_rate_limits' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!!busy}
                    onClick={() => prepareCredit(account, credit.id)}
                  >
                    {t('accounts:use')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          !busy && <p className="text-sm text-muted-foreground">{t('accounts:noDetails')}</p>
        )}
        {account.credits && (
          <p className="text-xs text-muted-foreground">
            {account.credits_error ? t('accounts:cache') : t('accounts:queriedAt')} ·{' '}
            {dateTime(account.credits.queried_at)}
          </p>
        )}
      </div>
    </DialogFrame>
  );
}
