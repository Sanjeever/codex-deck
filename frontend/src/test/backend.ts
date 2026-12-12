import { vi } from 'vitest';

export function stubBackend(api: object) {
  vi.stubGlobal('go', { app: { App: api } });
}
