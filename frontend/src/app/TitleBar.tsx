import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '../components/ui/button';
import { backend } from '../bridge/api';
import { t, errorText } from '../i18n';
import { notify } from '../notifications/Notifications';

function windowError(error: unknown) {
  notify('error', t('common:desktopError'), errorText(error));
}

export function TitleBar({ children }: { children: ReactNode }) {
  const runtime = window.runtime;
  const [platform, setPlatform] = useState('');
  const [maximized, setMaximized] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    if (!runtime?.Environment) return;
    let disposed = false;
    let frame = 0;
    let revision = 0;
    const sync = () => {
      const request = ++revision;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        Promise.all([runtime.WindowIsMaximised(), runtime.WindowIsFullscreen()])
          .then(([max, full]) => {
            if (disposed || request !== revision) return;
            setMaximized(max);
            setFullscreen(full);
          })
          .catch(windowError);
      });
    };
    runtime
      .Environment()
      .then(({ platform }) => {
        if (!disposed) setPlatform(platform);
      })
      .catch(windowError);
    sync();
    window.addEventListener('resize', sync);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', sync);
    };
  }, [runtime]);

  const mac = platform === 'darwin';
  const controls = platform === 'windows' || platform === 'linux';
  const maximizeLabel = maximized ? t('common:restoreWindow') : t('common:maximize');
  return (
    <header
      className="deck-header"
      data-platform={platform}
      data-fullscreen={fullscreen}
      onDoubleClick={(event) => {
        if (
          fullscreen ||
          !(event.target instanceof Element) ||
          event.target.closest('nav, .deck-tools, .window-controls')
        )
          return;
        if (mac) void backend().TitlebarDoubleClick().catch(windowError);
        else if (controls) runtime?.WindowToggleMaximise();
      }}
    >
      {children}
      {runtime && controls && !fullscreen && (
        <div className="window-controls" role="group" aria-label={t('common:windowControls')}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('common:minimize')}
            onClick={() => runtime.WindowMinimise()}
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M1 6.5h10" />
            </svg>
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={maximizeLabel}
            onClick={() => runtime.WindowToggleMaximise()}
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d={maximized ? 'M1.5 3.5h7v7h-7z M3.5 3.5v-2h7v7h-2' : 'M1.5 1.5h9v9h-9z'} />
            </svg>
          </Button>
          <Button
            className="window-close"
            variant="ghost"
            size="icon-sm"
            aria-label={t('common:closeWindow')}
            onClick={() => runtime.Quit()}
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="m1.5 1.5 9 9m0-9-9 9" />
            </svg>
          </Button>
        </div>
      )}
    </header>
  );
}
