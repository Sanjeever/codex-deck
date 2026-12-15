import type { MouseEvent } from 'react';

export function openExternalLink(event: MouseEvent<HTMLAnchorElement>) {
  event.preventDefault();
  const url = event.currentTarget.getAttribute('href');
  if (url) window.runtime!.BrowserOpenURL(url);
}
