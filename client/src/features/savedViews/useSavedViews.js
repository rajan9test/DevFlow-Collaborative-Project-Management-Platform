import { useEffect, useRef, useState } from 'react';
import { errorMessage } from './savedViewsApi.js';

export function useSavedViews(api, onSessionExpired) {
  const [views, setViews] = useState([]);
  const [loading, setLoading] = useState(Boolean(api));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const active = useRef(null);
  const mutation = useRef(null);
  const sessionCallback = useRef(onSessionExpired);
  useEffect(() => { sessionCallback.current = onSessionExpired; }, [onSessionExpired]);

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    setViews([]);
    setError('');
    setBusy(false);
    setLoading(Boolean(api));
    if (api) {
      Promise.resolve().then(() => api.list(controller.signal)).then(data => {
        if (!controller.signal.aborted) setViews(data);
      }).catch(err => {
        if (!controller.signal.aborted) {
          setError(errorMessage(err));
          if (err?.status === 401) sessionCallback.current?.();
        }
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    }
    return () => {
      controller.abort();
      mutation.current?.abort();
      mutation.current = null;
    };
  }, [api, refresh]);

  async function mutate(action) {
    if (!api || mutation.current || loading || !active.current || active.current.signal.aborted) return false;
    const controller = new AbortController();
    mutation.current = controller;
    setBusy(true);
    setError('');
    try {
      await action(api, controller.signal);
      if (controller.signal.aborted) return false;
      // Re-fetch the authoritative list instead of trusting local permissions or guessed response shapes.
      try {
        const next = await api.list(controller.signal);
        if (controller.signal.aborted) return false;
        setViews(next);
      } catch (err) {
        if (controller.signal.aborted) return false;
        setViews([]);
        setError('Change saved, but the list could not be refreshed. Retry loading views.');
        if (err?.status === 401) sessionCallback.current?.();
      }
      return true;
    } catch (err) {
      if (!controller.signal.aborted) {
        if (err?.status === 401) {
          setViews([]);
          sessionCallback.current?.();
        }
        setError(errorMessage(err));
      }
      return false;
    } finally {
      if (mutation.current === controller) {
        mutation.current = null;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }
  return {
    views, loading, busy, error,
    reload: () => { if (!mutation.current) setRefresh(n => n + 1); },
    create: input => mutate((service, signal) => service.create(input, signal)),
    update: (id, input) => mutate((service, signal) => service.update(id, input, signal)),
    remove: id => mutate((service, signal) => service.remove(id, signal))
  };
}
