import { t } from '../i18n';
import { useState } from 'react';
import { Button, Label, Radio, RadioGroup } from '@heroui/react';
import { backend, type SessionSummary } from '../bridge/api';
import {
  accountName,
  privateText,
  usageStale,
  visibleAccounts,
  workspaceName,
} from '../accounts/accounts';
import { DialogFrame } from './DialogFrame';
import type { DialogProps } from './DialogHost';

export function ResumeSessionDialog({
  session,
  state,
  busy,
  run,
  onClose,
}: DialogProps & { session: SessionSummary }) {
  const [accountID, setAccountID] = useState('');
  const [result, setResult] = useState<{ command: string; shell: string } | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const privacy = state.preferences.privacy;
  const safeText = (text: string) => privateText(text, privacy, state.accounts);
  const accounts = visibleAccounts(state.accounts, '', 'quota');
  const account = accounts.find((item) => item.id === accountID);
  const switchAccount = () => {
    if (!account || account.current || account.auth_error) return;
    setError('');
    void run(
      t('sessions:switching'),
      async () => {
        const plan = await backend().PrepareSessionResume(session.id);
        const switched = await backend().Switch(account.id, state.cli_store !== 'file');
        setResult({
          command: switched.cli_daemon_running ? plan.restart_command : plan.command,
          shell: plan.shell,
        });
      },
      undefined,
      setError,
    );
  };
  const copy = async () => {
    if (!result) return;
    setError('');
    setCopied(false);
    try {
      await navigator.clipboard.writeText(result.command);
      setCopied(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <DialogFrame
      title={result ? t('accounts:switched') : t('sessions:resume')}
      busy={busy}
      onClose={onClose}
      closeLabel={result ? t('common:close') : t('common:cancel')}
      actions={
        result ? (
          <Button onPress={() => void copy()} isDisabled={!!busy}>
            {copied ? t('sessions:copyAgain') : t('sessions:copyContinuation')}
          </Button>
        ) : (
          <Button
            onPress={switchAccount}
            isDisabled={!!busy || !account || account.current || !!account.auth_error}
          >
            {state.cli_store === 'file' ? t('accounts:switchAccount') : t('sessions:switchStorage')}
          </Button>
        )
      }
    >
      <p className="break-words text-sm">
        {safeText(session.title || t('sessions:missingRequest'))}
      </p>
      {result ? (
        <>
          <p className="text-sm">{t('sessions:runIn', { shell: result.shell })}</p>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-default p-3 text-xs">
            <code>{safeText(result.command)}</code>
          </pre>
          <p role="status" className="text-xs text-muted">
            {copied ? t('sessions:commandCopied') : ''}
          </p>
        </>
      ) : (
        <>
          <RadioGroup
            aria-label={t('sessions:resumeAccount')}
            value={accountID}
            onChange={setAccountID}
            isDisabled={!!busy}
            className="max-h-64 overflow-y-auto"
          >
            {accounts.map((item) => {
              const quota = [
                ['5H', item.usage?.five_hour],
                ['Weekly', item.usage?.weekly],
              ] as const;
              return (
                <Radio key={item.id} value={item.id} isDisabled={item.current || !!item.auth_error}>
                  <Radio.Content>
                    <Radio.Control>
                      <Radio.Indicator />
                    </Radio.Control>
                    <Label className="min-w-0 break-all">
                      <span>
                        {accountName(item, privacy)}
                        {item.current
                          ? t('sessions:current')
                          : item.auth_error
                            ? t('sessions:signIn')
                            : ''}
                      </span>
                      <span className="block text-xs text-muted">
                        {workspaceName(item.account_id, privacy)} ·{' '}
                        {item.usage
                          ? `${quota.map(([label, window]) => `${label} ${window ? `${Math.round(window.remaining_percent)}%` : t('common:unknown')}`).join(' · ')}${usageStale(item) ? t('sessions:stale') : ''}`
                          : t('sessions:quotaUnknown')}
                      </span>
                    </Label>
                  </Radio.Content>
                </Radio>
              );
            })}
          </RadioGroup>
          {!accounts.some((item) => !item.current && !item.auth_error) && (
            <p className="text-sm text-muted">{t('sessions:noAccounts')}</p>
          )}
          {state.cli_store !== 'file' && (
            <p className="text-sm">
              {t('sessions:storageSwitch', { store: state.cli_store || t('common:unknown') })}
            </p>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="break-all text-sm text-danger">
          {safeText(error)}
        </p>
      )}
    </DialogFrame>
  );
}
