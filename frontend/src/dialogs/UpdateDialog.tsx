import { t } from '../i18n';
import { lazy, Suspense, type MouseEvent } from 'react';
import { Button } from '../components/ui/button';
import { backend } from '../bridge/api';
import { DialogFrame } from './DialogFrame';
import type { DialogProps } from './DialogHost';

const Markdown = lazy(() => import('react-markdown'));

function openExternalLink(event: MouseEvent<HTMLAnchorElement>) {
  event.preventDefault();
  const url = event.currentTarget.getAttribute('href');
  if (url) window.runtime!.BrowserOpenURL(url);
}

export function UpdateDialog({ state, busy, run, onClose }: DialogProps) {
  const update = state.update;
  const progress =
    update.total > 0
      ? `${Math.min(100, Math.round((update.downloaded / update.total) * 100))}%`
      : `${Math.round(update.downloaded / 1024)} KB`;
  const downloading = update.phase === 'downloading';
  return (
    <DialogFrame
      title={t('update:title')}
      busy={
        downloading
          ? t('update:downloading', { progress })
          : update.phase
            ? t('update:inProgress')
            : busy
      }
      onClose={onClose}
      closeLabel={t('common:close')}
      actions={
        downloading ? (
          <Button variant="secondary" onClick={() => void backend().CancelUpdate()}>
            {t('update:cancelDownload')}
          </Button>
        ) : (
          <Button
            disabled={!!busy || !!update.phase || state.build_info.development}
            onClick={() => void run(t('update:preparing'), () => backend().InstallUpdate())}
          >
            {t('update:install')}
          </Button>
        )
      }
    >
      <p className="text-sm">
        v{state.build_info.version} → v{update.version}
      </p>
      <p className="text-xs text-muted-foreground">{t('update:restart')}</p>
      <section aria-label={t('update:releaseNotes')} className="release-notes">
        {update.notes.trim() ? (
          <Suspense
            fallback={
              <p role="status" className="text-muted-foreground">
                {t('update:loadingNotes')}
              </p>
            }
          >
            <Markdown
              skipHtml
              components={{
                a: ({ children, href, title }) => (
                  <a
                    href={href}
                    title={title}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={openExternalLink}
                  >
                    {children}
                  </a>
                ),
              }}
            >
              {update.notes}
            </Markdown>
          </Suspense>
        ) : (
          <p className="text-muted-foreground">{t('update:noNotes')}</p>
        )}
      </section>
      {update.error && (
        <p role="alert" className="text-sm text-destructive">
          {update.error}
        </p>
      )}
      {update.url && (
        <a
          href={update.url}
          target="_blank"
          rel="noreferrer"
          className="text-sm underline"
          onClick={openExternalLink}
        >
          {t('update:download')}
        </a>
      )}
    </DialogFrame>
  );
}
