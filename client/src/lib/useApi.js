import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

export function useApi(path, options = {}) {
  const { every = 0, real = false } = options;
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [error, setError] = useState(null);
  const activeRef = useRef(0);

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (!path) {
        setData(null);
        setLoading(false);
        setError(null);
        return null;
      }

      const reqId = ++activeRef.current;
      if (!silent) setLoading(true);
      setError(null);

      try {
        const result = await api('GET', path, undefined, { real });
        if (reqId === activeRef.current) {
          setData(result);
          setLoading(false);
        }
        return result;
      } catch (err) {
        if (reqId === activeRef.current) {
          setError(err?.message ? err : { status: 0, message: 'Could not load data' });
          setLoading(false);
        }
        return null;
      }
    },
    [path, real]
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!path || !every || every <= 0) return undefined;
    const id = window.setInterval(() => {
      load({ silent: true });
    }, every);
    return () => window.clearInterval(id);
  }, [path, every, load]);

  return {
    data,
    loading,
    error,
    reload: () => load({ silent: false }),
  };
}
