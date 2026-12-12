import { t } from '../i18n';
import { useState } from 'react';
import { Button } from '../components/ui/button';
import { backend, type NetworkConfig } from '../bridge/api';
import type { RunOperation } from '../app/useDeckController';
import type { useCLIProxyDraft } from './useCLIProxyDraft';
import { Field } from './DialogFrame';

export function CLIProxySettings({
  proxy,
  deckNetwork,
  busy,
  privacy,
  safeText,
  run,
}: {
  proxy: ReturnType<typeof useCLIProxyDraft>;
  deckNetwork: NetworkConfig;
  busy: string;
  privacy: boolean;
  safeText: (text: string) => string;
  run: RunOperation;
}) {
  const [tested, setTested] = useState<{ url: string; error: string } | null>(null);
  const reuse = () => {
    const address = new URL(deckNetwork.url.trim());
    address.username = encodeURIComponent(deckNetwork.username);
    address.password = encodeURIComponent(deckNetwork.password);
    proxy.change({ url: address.toString(), remove: false });
    setTested(null);
  };
  const test = () =>
    void run(
      t('settings:testingCLI'),
      () => backend().TestCLIProxy(proxy.draft.url),
      () => setTested({ url: proxy.draft.url, error: '' }),
      (error) => setTested({ url: proxy.draft.url, error }),
    );
  return (
    <section aria-label={t('settings:cliProxy')} className="space-y-4">
      <h3 className="text-sm font-medium">{t('settings:cliProxy')}</h3>
      {proxy.error && (
        <p role="alert" className="text-xs text-destructive break-words">
          {safeText(proxy.error)}
        </p>
      )}
      {!proxy.state ? (
        <Button size="sm" variant="ghost" disabled={!!busy} onClick={proxy.read}>
          {t('settings:readCLI')}
        </Button>
      ) : (
        <>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">{t('settings:configFile')}</summary>
            <p className="mt-2 break-all">{safeText(proxy.state.path)}</p>
          </details>
          {proxy.state.variables.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t('settings:noProxy')}</p>
          ) : (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-xs text-muted-foreground">
              {proxy.state.variables.map((variable, index) => (
                <div key={index} className="contents">
                  <dt>{variable.key}</dt>
                  <dd className="break-all">
                    {privacy || variable.value.includes('@')
                      ? '••••••••'
                      : safeText(variable.value) || t('settings:emptyValue')}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {proxy.draft.remove ? (
            <p role="status" className="text-sm">
              {t('settings:removeOnSave')}
            </p>
          ) : (
            <Field
              label={t('settings:cliAddress')}
              type={privacy || proxy.draft.url.includes('@') ? 'password' : 'url'}
              value={proxy.draft.url}
              onChange={(url) => {
                proxy.change({ url, remove: false });
                setTested(null);
              }}
              disabled={!!busy}
            />
          )}
          {!proxy.draft.remove && (
            <p className="text-xs text-muted-foreground">{t('settings:bothProtocols')}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={
                !!busy ||
                deckNetwork.mode !== 'custom' ||
                !deckNetwork.url.trim() ||
                !URL.canParse(deckNetwork.url.trim())
              }
              onClick={reuse}
            >
              {t('settings:useDeckProxy')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!!busy || proxy.draft.remove || !proxy.draft.url.trim()}
              onClick={test}
            >
              {t('settings:testCLI')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!!busy || proxy.draft.remove || proxy.state.variables.length === 0}
              onClick={() => {
                proxy.change({ url: '', remove: true });
                setTested(null);
              }}
            >
              {t('settings:removeProxy')}
            </Button>
            <Button size="sm" variant="ghost" disabled={!!busy || proxy.dirty} onClick={proxy.read}>
              {t('settings:reload')}
            </Button>
            {proxy.dirty && (
              <Button
                size="sm"
                variant="ghost"
                disabled={!!busy}
                onClick={() => {
                  proxy.undo();
                  setTested(null);
                }}
              >
                {t('settings:undoCLI')}
              </Button>
            )}
          </div>
          {tested?.url === proxy.draft.url && !proxy.draft.remove && (
            <p
              role={tested.error ? 'alert' : 'status'}
              className={`text-xs ${tested.error ? 'text-destructive' : 'text-muted-foreground'}`}
            >
              {tested.error ? safeText(tested.error) : t('settings:githubSuccess')}
            </p>
          )}
          {proxy.applied && (
            <p role="status" className="text-xs text-muted-foreground">
              {t('settings:restartCLI')}
            </p>
          )}
        </>
      )}
      {proxy.draft.remove && (
        <p className="text-xs text-muted-foreground">{t('settings:environmentProxy')}</p>
      )}
    </section>
  );
}
