import { SessionList } from './SessionList';
import { SessionDetail } from './SessionDetail';
import type { SessionBrowserController } from './useSessionBrowser';
import type { SessionSummary } from '../bridge/api';
import './sessions.css';
import { Group, Panel, Separator } from 'react-resizable-panels';

export function SessionBrowser({
  browser,
  active,
  safeText,
  keyboardEnabled = true,
  onResume,
}: {
  browser: SessionBrowserController;
  active: boolean;
  safeText: (text: string) => string;
  keyboardEnabled?: boolean;
  onResume?: (session: SessionSummary) => void;
}) {
  return (
    <div className="session-area" hidden={!active}>
      <Group
        orientation="horizontal"
        style={{ height: 'max(320px, calc(100dvh - 84px))' }}
        className={`session-workspace ${browser.mobileDetail && browser.selected ? 'show-detail' : ''}`}
      >
        <Panel
          id="session-list"
          panelRef={browser.panel}
          collapsible={!!browser.selected}
          defaultSize="300px"
          minSize="240px"
          maxSize="42%"
          onResize={(size) => browser.setCollapsed(size.inPixels === 0)}
        >
          <SessionList
            browser={browser}
            safeText={safeText}
            keyboardEnabled={active && keyboardEnabled}
          />
        </Panel>
        <Separator className="session-divider" />
        <Panel id="session-detail" minSize="52%">
          <SessionDetail
            browser={browser}
            active={active}
            safeText={safeText}
            keyboardEnabled={keyboardEnabled}
            onResume={onResume}
          />
        </Panel>
      </Group>
    </div>
  );
}
