// Query cache + React hook: stale-while-revalidate, in-flight de-duplication,
// prefix invalidation (mounted screens refetch quietly) and an LRU cap.
import { useCallback, useEffect, useRef, useState } from 'react';

const cache = new Map();
const subs = new Set();
const MAX = 250;

function touch(key, entry) {
  cache.delete(key);
  cache.set(key, entry);
  if (cache.size > MAX) cache.delete(cache.keys().next().value);
}

export const peek = (key) => cache.get(key)?.data;

export function fetchQuery(key, fn, { staleTime = 30_000, force = false } = {}) {
  const hit = cache.get(key);
  if (hit && !force) {
    if (hit.promise) return hit.promise;
    if (hit.data !== undefined && !hit.stale && Date.now() - hit.at < staleTime) return Promise.resolve(hit.data);
  }
  const entry = hit || {};
  entry.promise = Promise.resolve()
    .then(fn)
    .then((data) => { Object.assign(entry, { data, at: Date.now(), stale: false, promise: null }); touch(key, entry); return data; })
    .catch((err) => { entry.promise = null; throw err; });
  touch(key, entry);
  return entry.promise;
}

export function invalidate(...prefixes) {
  for (const [k, v] of cache) if (prefixes.some((p) => k.startsWith(p))) v.stale = true;
  subs.forEach((s) => { if (prefixes.some((p) => s.key.startsWith(p))) s.cb(); });
}

export function watch(key, cb) {
  const s = { key, cb };
  subs.add(s);
  return () => subs.delete(s);
}

export function clearCache() { cache.clear(); }

/**
 * useQuery(key, fetcher, { staleTime, enabled })
 * → { data, error, loading (first load), refreshing (pull to refresh), refetch }
 * Background refreshes after invalidation keep the last good data on screen.
 */
export function useQuery(key, fn, { staleTime = 30_000, enabled = true } = {}) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const alive = useRef(true);
  const [state, setState] = useState(() => ({ data: peek(key), error: null, loading: peek(key) === undefined, refreshing: false }));

  const load = useCallback(async ({ force = false, mode = 'load' } = {}) => {
    if (mode === 'refresh') setState((s) => ({ ...s, refreshing: true }));
    if (mode === 'load' && peek(key) === undefined) setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await fetchQuery(key, () => fnRef.current(), { staleTime, force });
      if (alive.current) setState({ data, error: null, loading: false, refreshing: false });
    } catch (error) {
      if (!alive.current) return;
      // A failed background refresh keeps the last good data; a failed first load shows the error.
      setState((s) => (mode === 'silent' && s.data !== undefined ? s : { ...s, error, loading: false, refreshing: false }));
    }
  }, [key, staleTime]);

  useEffect(() => {
    alive.current = true;
    if (!enabled) return undefined;
    const cached = peek(key);
    setState({ data: cached, error: null, loading: cached === undefined, refreshing: false });
    load();
    const unsub = watch(key, () => load({ force: true, mode: 'silent' }));
    return () => { alive.current = false; unsub(); };
  }, [key, enabled, load]);

  return { ...state, refetch: () => load({ force: true, mode: 'refresh' }), retry: () => load({ force: true, mode: 'load' }) };
}
