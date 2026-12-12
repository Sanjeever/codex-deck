import { t } from '../i18n';
import { useState } from 'react';
import { Button } from '../components/ui/button';
import { Label } from '../components/ui/label';
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group';
import { backend, type NetworkConfig } from '../bridge/api';
import type { RunOperation } from '../app/useDeckController';
import { Field } from './DialogFrame';

export function ProxySettings({
  draft,
  onChange,
  busy,
  privacy,
  run,
  unsaved,
}: {
  draft: NetworkConfig;
  onChange: (config: NetworkConfig) => void;
  busy: string;
  privacy: boolean;
  run: RunOperation;
  unsaved: boolean;
}) {
  const modes: Record<NetworkConfig['mode'], string> = {
    environment: t('settings:environment'),
    direct: t('settings:direct'),
    custom: t('settings:custom'),
  };
  const [tested, setTested] = useState<{ config: string; error: string } | null>(null);
  const [authOpen, setAuthOpen] = useState(!!draft.username || !!draft.password);
  const configKey = JSON.stringify(draft);
  const change = (config: NetworkConfig) => {
    setTested(null);
    onChange(config);
  };
  const test = () =>
    void run(
      t('settings:testingProxy'),
      () => backend().TestNetwork(draft),
      () => setTested({ config: configKey, error: '' }),
      (error) => setTested({ config: configKey, error }),
    );
  return (
    <section aria-label={t('settings:deckProxy')} className="space-y-5">
      <h3 className="text-sm font-medium">{t('settings:deckProxy')}</h3>
      <RadioGroup
        aria-label={t('settings:proxyMode')}
        orientation="horizontal"
        value={draft.mode}
        disabled={!!busy}
        onValueChange={(mode) => change({ ...draft, mode: mode as NetworkConfig['mode'] })}
        className="flex flex-wrap gap-x-5 gap-y-3"
      >
        {Object.entries(modes).map(([mode, label]) => (
          <Label key={mode} className="flex gap-2 py-1">
            <RadioGroupItem value={mode} />
            <span>{label}</span>
          </Label>
        ))}
      </RadioGroup>
      {draft.mode === 'custom' && (
        <>
          <div className="space-y-2">
            <Field
              label={t('settings:proxyAddress')}
              type="url"
              placeholder="http://127.0.0.1:7897"
              value={draft.url}
              onChange={(url) => change({ ...draft, url })}
              disabled={!!busy}
            />
          </div>
          <details open={authOpen} onToggle={(event) => setAuthOpen(event.currentTarget.open)}>
            <summary className="cursor-pointer text-sm text-foreground">
              {t('settings:proxyAuth')}
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field
                label={t('settings:proxyUsername')}
                type={privacy ? 'password' : 'text'}
                value={draft.username}
                onChange={(username) => change({ ...draft, username })}
                disabled={!!busy}
              />
              <Field
                label={t('settings:proxyPassword')}
                type="password"
                value={draft.password}
                onChange={(password) => change({ ...draft, password })}
                disabled={!!busy}
              />
            </div>
          </details>
        </>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" disabled={!!busy} onClick={test}>
          {t('settings:testConnection')}
        </Button>
        {tested?.config === configKey && (
          <p
            role={tested.error ? 'alert' : 'status'}
            className={`text-xs ${tested.error ? 'text-destructive' : 'text-muted-foreground'}`}
          >
            {tested.error ||
              t('settings:connected', { value: unsaved ? t('settings:unsavedSuffix') : '' })}
          </p>
        )}
      </div>
    </section>
  );
}
