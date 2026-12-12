import { t } from '../i18n';
import { useState } from 'react';
import { Button } from '../components/ui/button';
import { Spinner } from '../components/ui/spinner';
import { backend, type Account } from '../bridge/api';
import { accountName, workspaceName } from '../accounts/accounts';
import { notify } from '../notifications/Notifications';
import { DialogFrame, Field } from './DialogFrame';
import type { Dialog, DialogProps } from './DialogHost';

export function AccountDialogs({
  dialog,
  ...props
}: DialogProps & {
  dialog: Extract<Dialog, { kind: 'login' | 'alias' | 'delete' | 'switch' | 'import' | 'export' }>;
}) {
  const { state, busy, run, onClose, setDialog } = props;
  switch (dialog.kind) {
    case 'login':
      return (
        <DialogFrame title={t('common:browserLogin')} busy="" onClose={onClose}>
          <div className="flex items-center gap-3 py-5">
            <Spinner />
            <span>{t('accounts:authorizing')}</span>
          </div>
        </DialogFrame>
      );
    case 'alias':
      return <AliasDialog {...props} account={dialog.account} />;
    case 'import':
      return (
        <DialogFrame
          title={t('accounts:updateCredentials')}
          busy={busy}
          onClose={onClose}
          actions={
            <Button
              disabled={!!busy}
              onClick={() =>
                void run(
                  t('accounts:importing'),
                  () => backend().ConfirmAuthImport(dialog.preview.id),
                  () => setDialog(null),
                )
              }
            >
              {t('accounts:confirmUpdate')}
            </Button>
          }
        >
          <p>
            {t('accounts:update', { name: accountName(dialog.preview, state.preferences.privacy) })}
          </p>
          <p className="text-xs text-muted-foreground break-all">
            {t('accounts:workspace')}{' '}
            {workspaceName(dialog.preview.account_id, state.preferences.privacy)}
          </p>
        </DialogFrame>
      );
    case 'export':
      return (
        <DialogFrame
          title={t('accounts:exportAuth')}
          busy={busy}
          onClose={onClose}
          actions={
            <Button
              disabled={!!busy}
              onClick={() =>
                void run(
                  t('accounts:exporting'),
                  () => backend().ExportAuth(dialog.account.id),
                  (exported) => {
                    if (exported) setDialog(null);
                  },
                )
              }
            >
              {t('accounts:saveLocation')}
            </Button>
          }
        >
          <p>
            {t('accounts:export', { name: accountName(dialog.account, state.preferences.privacy) })}
          </p>
          <p className="text-xs text-muted-foreground break-all">
            {t('accounts:workspace')}{' '}
            {workspaceName(dialog.account.account_id, state.preferences.privacy)}
          </p>
          <p className="text-sm">{t('accounts:credentialWarning')}</p>
        </DialogFrame>
      );
    case 'delete': {
      const account = state.accounts.find((a) => a.id === dialog.account.id) ?? dialog.account;
      return (
        <DialogFrame
          title={t('accounts:deleteAccount')}
          busy={busy}
          onClose={onClose}
          actions={
            <Button
              variant="destructive"
              disabled={!!busy || account.current}
              onClick={() =>
                void run(
                  t('accounts:deleting'),
                  () => backend().Delete(dialog.account.id),
                  () => setDialog(null),
                )
              }
            >
              {t('accounts:delete')}
            </Button>
          }
        >
          <p>
            {account.current
              ? t('accounts:cannotDeleteCurrent')
              : t('accounts:confirmDelete', {
                  value: accountName(dialog.account, state.preferences.privacy),
                })}
          </p>
        </DialogFrame>
      );
    }
    case 'switch':
      return (
        <DialogFrame
          title={t('accounts:switchAccount')}
          busy={busy}
          onClose={onClose}
          actions={
            <Button
              disabled={!!busy}
              onClick={() =>
                void run(
                  t('accounts:switching'),
                  () => backend().Switch(dialog.account.id, true),
                  (result) => {
                    setDialog(null);
                    notify(
                      'info',
                      t('accounts:switched'),
                      result.cli_daemon_running
                        ? t('accounts:restartDaemon')
                        : t('accounts:restartCLI'),
                    );
                  },
                )
              }
            >
              {t('accounts:confirmSwitch')}
            </Button>
          }
        >
          <p>
            {t('accounts:switchStorage', {
              store: state.cli_store || t('common:unknown'),
              name: accountName(dialog.account, state.preferences.privacy),
            })}
          </p>
        </DialogFrame>
      );
  }
}

function AliasDialog({
  account,
  busy,
  run,
  onClose,
  setDialog,
}: DialogProps & { account: Account }) {
  const [alias, setAlias] = useState(account.alias);
  return (
    <DialogFrame
      title={t('accounts:editAlias')}
      busy={busy}
      onClose={onClose}
      actions={
        <Button
          disabled={!!busy}
          onClick={() =>
            void run(
              t('common:saving'),
              () => backend().Rename(account.id, alias),
              () => setDialog(null),
            )
          }
        >
          {t('common:save')}
        </Button>
      }
    >
      <Field label={t('accounts:alias')} value={alias} onChange={setAlias} disabled={!!busy} />
    </DialogFrame>
  );
}
