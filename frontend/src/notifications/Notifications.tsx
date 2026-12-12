import { t } from '../i18n';
import { useEffect, useSyncExternalStore } from 'react';
import { Toast } from 'radix-ui';
import { X } from 'lucide-react';
import type { State } from '../bridge/api';
import { privateText } from '../accounts/accounts';

type NoticeKind = 'success' | 'info' | 'error';
type Notice = { id: number; kind: NoticeKind; title: string; description?: string };
let sequence = 0;
let notices: Notice[] = [];
const listeners = new Set<() => void>();
function publish(items: Notice[]) {
  notices = items;
  listeners.forEach((update) => update());
}
function subscribe(update: () => void) {
  listeners.add(update);
  return () => {
    listeners.delete(update);
  };
}
export const toast = { clear: () => publish([]) };

export function notify(kind: NoticeKind, title: string, description?: string) {
  if (document.visibilityState !== 'visible') return;
  const message = description || title;
  if (notices.some((item) => (item.description || item.title) === message)) return;
  publish([...notices.slice(-2), { id: ++sequence, kind, title, description }]);
}

export function Notifications({ state }: { state: State | null }) {
  const visible = useSyncExternalStore(subscribe, () => notices);
  const privacy = state?.preferences.privacy ?? false;
  const safeText = (text: string) => privateText(text, privacy, state?.accounts ?? []);

  useEffect(() => {
    toast.clear();
  }, [privacy]);
  useEffect(() => {
    const clearHidden = () => {
      if (document.visibilityState !== 'visible') toast.clear();
    };
    document.addEventListener('visibilitychange', clearHidden);
    return () => {
      document.removeEventListener('visibilitychange', clearHidden);
      toast.clear();
    };
  }, []);
  return (
    <Toast.Provider label={t('common:notifications')}>
      {visible.map((item) => (
        <Toast.Root
          key={item.id}
          duration={item.kind === 'success' ? 5000 : 8000}
          onOpenChange={(open) => {
            if (!open) publish(notices.filter((n) => n.id !== item.id));
          }}
          className="relative rounded-lg border bg-popover p-4 pr-10 text-sm shadow-md wrap-anywhere"
        >
          <Toast.Title className={item.kind === 'error' ? 'text-destructive' : 'font-medium'}>
            {safeText(item.title)}
          </Toast.Title>
          {item.description && <Toast.Description>{safeText(item.description)}</Toast.Description>}
          <Toast.Close
            className="absolute top-4 right-4"
            aria-label={t('common:closeNotification')}
          >
            <X size={15} />
          </Toast.Close>
        </Toast.Root>
      ))}
      <Toast.Viewport
        label={t('common:notifications')}
        className="fixed bottom-4 right-4 z-[80] grid w-90 gap-2 outline-none"
      />
    </Toast.Provider>
  );
}
