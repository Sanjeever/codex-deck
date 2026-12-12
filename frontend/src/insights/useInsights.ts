import { useEffect, useRef, useState } from 'react';
import { backend, type SessionInsights } from '../bridge/api';
import { errorText } from '../i18n';
import { nextSessionRequest } from '../sessions/useSessionBrowser';

export function useInsights(active: boolean) {
  const search = useRef<HTMLInputElement>(null);
  const [report, setReport] = useState<SessionInsights | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const loaded = useRef(-1);
  useEffect(() => {
    if (!active || loaded.current === revision) return;
    const request = nextSessionRequest();
    let pending = true;
    setLoading(true);
    setError('');
    const read = async () => {
      try {
        const result = await backend().SessionInsights(request);
        if (pending) {
          loaded.current = revision;
          setReport(result);
        }
      } catch (e) {
        if (pending) setError(errorText(e));
      } finally {
        if (pending) setLoading(false);
        pending = false;
      }
    };
    void read();
    return () => {
      if (pending) {
        pending = false;
        void backend()
          .CancelSessionRequest('insights', request)
          .catch((e) => setError(errorText(e)));
      }
    };
  }, [revision, active]);
  return { search, report, error, loading, refresh: () => setRevision((n) => n + 1) };
}
