import { t, locale } from '../i18n';
import { useState } from 'react';
import { Button } from '../components/ui/button';
import { backend } from '../bridge/api';
import { accountName, dateTime, privateText, workspaceName } from '../accounts/accounts';
import { DialogFrame } from './DialogFrame';
import type { Dialog, DialogProps } from './DialogHost';

export function BackupDialogs(
  props: DialogProps & { dialog: Extract<Dialog, { kind: 'backups' | 'restore' }> },
) {
  const { dialog, state, busy, run, onClose, setDialog } = props;
  if (dialog.kind === 'backups') return <BackupListDialog {...props} files={dialog.files} />;
  const { preview } = dialog;
  const privacy = state.preferences.privacy;
  const safeText = (value: string) => privateText(value, privacy, state.accounts);
  return (
    <DialogFrame
      title={t('backup:restore')}
      busy={busy}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="secondary"
            disabled={!!busy}
            onClick={() =>
              void run(
                t('backup:returning'),
                () => backend().CancelRestore(),
                () => setDialog({ kind: 'backups', files: dialog.files }),
              )
            }
          >
            {t('backup:back')}
          </Button>
          <Button
            variant="destructive"
            disabled={!!busy}
            onClick={() =>
              void run(
                t('backup:restoring'),
                () => backend().Restore(preview.id),
                () => setDialog(null),
              )
            }
          >
            {t('backup:replace')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p>{t('backup:confirmReplace')}</p>
        <p className="text-sm break-all">
          {safeText(preview.file.hostname) || t('backup:unknownDevice')} ·{' '}
          {dateTime(preview.file.created_at || preview.file.modified_at)}
        </p>
        <p className="text-xs text-muted-foreground break-all">{safeText(preview.file.name)}</p>
        <p className="text-sm text-muted-foreground">
          {t('backup:modified')} {dateTime(preview.modified_at)}
        </p>
        {preview.added.length > 0 && (
          <div>
            <p className="text-sm">{t('backup:added')}</p>
            {preview.added.map((a) => (
              <p key={a.account_id + a.email} className="text-xs text-muted-foreground break-all">
                {accountName(a, privacy)} · {workspaceName(a.account_id, privacy)}
              </p>
            ))}
          </div>
        )}
        {preview.removed.length > 0 && (
          <div>
            <p className="text-sm">{t('backup:removed')}</p>
            {preview.removed.map((a) => (
              <p key={a.account_id + a.email} className="text-xs text-muted-foreground break-all">
                {accountName(a, privacy)} · {workspaceName(a.account_id, privacy)}
              </p>
            ))}
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          {t('backup:contains', { count: preview.accounts })}
        </p>
        {preview.removes_current && (
          <p className="text-sm text-muted-foreground">{t('backup:reimport')}</p>
        )}
        {preview.webdav_url !== state.settings.webdav_url && (
          <p className="text-sm text-muted-foreground break-all">
            {t('backup:restoredURL', {
              url: safeText(preview.webdav_url) || t('backup:unconfigured'),
            })}
          </p>
        )}
      </div>
    </DialogFrame>
  );
}

function BackupListDialog({
  files,
  state,
  busy,
  run,
  onClose,
  setDialog,
}: DialogProps & { files: Extract<Dialog, { kind: 'backups' }>['files'] }) {
  const [visible, setVisible] = useState(25);
  const [error, setError] = useState('');
  const safeText = (value: string) => privateText(value, state.preferences.privacy, state.accounts);
  return (
    <DialogFrame
      title={t('backup:select')}
      busy={busy}
      onClose={onClose}
      actions={
        <Button
          variant="secondary"
          disabled={!!busy}
          onClick={() => {
            setError('');
            void run(
              t('backup:listing'),
              () => backend().ListBackups(),
              (files) => {
                setVisible(25);
                setDialog({ kind: 'backups', files });
              },
              setError,
            );
          }}
        >
          {t('backup:refresh')}
        </Button>
      }
    >
      {error && (
        <p role="alert" className="text-sm text-destructive break-words">
          {safeText(error)}
        </p>
      )}
      {files.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t('backup:empty')}</p>
      ) : (
        <div className="max-h-[55vh] overflow-y-auto">
          <div
            className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5rem] gap-3 px-3 pb-2 text-xs text-muted-foreground"
            aria-hidden="true"
          >
            <span>{t('backup:time')}</span>
            <span>{t('backup:device')}</span>
            <span className="text-right">{t('backup:size')}</span>
          </div>
          <div className="divide-y divide-border">
            {files.slice(0, visible).map((file) => (
              <Button
                key={file.id}
                variant="ghost"
                disabled={!!busy}
                aria-label={t('backup:chooseFile', {
                  value: safeText(file.hostname) || t('backup:unknownDevice'),
                  detail: dateTime(file.created_at || file.modified_at),
                  extra: safeText(file.name),
                })}
                className="h-auto w-full justify-start rounded-none px-3 py-3 text-left"
                onClick={() => {
                  setError('');
                  void run(
                    t('backup:downloading'),
                    () => backend().PrepareRestore(file.id),
                    (preview) => setDialog({ kind: 'restore', preview, files }),
                    setError,
                  );
                }}
              >
                <span className="block w-full min-w-0 space-y-1">
                  <span className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5rem] gap-3 text-sm">
                    <span className="whitespace-normal tabular-nums">
                      {dateTime(file.created_at || file.modified_at)}
                    </span>
                    <span
                      className="truncate"
                      title={safeText(file.hostname) || t('backup:unknownDevice')}
                    >
                      {safeText(file.hostname) || t('backup:unknownDevice')}
                    </span>
                    <span className="text-right text-xs text-muted-foreground tabular-nums">
                      {file.size < 1024
                        ? `${file.size} B`
                        : `${(file.size / 1024).toLocaleString(locale(), { maximumFractionDigits: 1 })} KiB`}
                    </span>
                  </span>
                  <span
                    className="block truncate text-xs text-muted-foreground"
                    title={safeText(file.name)}
                  >
                    {file.legacy ? t('backup:legacy') : ''}
                    {safeText(file.name)}
                  </span>
                </span>
              </Button>
            ))}
          </div>
          {visible < files.length && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-3 w-full"
              disabled={!!busy}
              onClick={() => setVisible((value) => value + 25)}
            >
              {t('backup:more')}
            </Button>
          )}
        </div>
      )}
    </DialogFrame>
  );
}
