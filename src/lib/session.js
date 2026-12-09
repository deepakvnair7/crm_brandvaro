import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, AccessibilityInfo } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { api, initBackend, setApiContext, invalidateAll } from '../data/api';
import { clearCache, invalidate } from './query';
import { can as canRole } from '../config/roles';
import { toast } from '../ui/Toast';
import { setRuntime } from './prefs';

const SESSION_KEY = 'bv.session';
const PREFS_KEY = 'bv.prefs';
const Ctx = createContext(null);

export function SessionProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [s, setS] = useState({ user: null, clients: [], branches: [], workspace: 'all' });
  const [online, setOnline] = useState(true);
  const [prefs, setPrefsState] = useState({ reduceMotion: false, haptics: true });
  const wasOnline = useRef(true);

  const applySession = useCallback(async (userId, preferredWs) => {
    const res = await api.signIn(userId);
    const ws = preferredWs && (preferredWs === 'all' ? res.clients.length > 1 : res.clients.some((c) => c.id === preferredWs))
      ? preferredWs : res.clients.length > 1 ? 'all' : res.clients[0]?.id || 'all';
    setApiContext({ userId, workspace: ws });
    setS({ user: res.user, clients: res.clients, branches: res.branches, workspace: ws });
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify({ userId, workspace: ws }));
    return res;
  }, []);

  // Boot: start the data layer, restore preferences and the last session.
  useEffect(() => {
    (async () => {
      await initBackend();
      try {
        const p = JSON.parse(await AsyncStorage.getItem(PREFS_KEY));
        const sysReduce = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
        setPrefsState((x) => {
          const n = { ...x, ...(p || {}), reduceMotion: p?.reduceMotion ?? sysReduce };
          setRuntime(n);
          return n;
        });
      } catch { /* defaults */ }
      try {
        const saved = JSON.parse(await AsyncStorage.getItem(SESSION_KEY));
        if (saved?.userId) await applySession(saved.userId, saved.workspace);
      } catch { await AsyncStorage.removeItem(SESSION_KEY); }
      setReady(true);
    })();
  }, [applySession]);

  // Connectivity: drives the offline banner and blocks writes while offline.
  useEffect(() => NetInfo.addEventListener((st) => {
    const on = st.isConnected !== false && st.isInternetReachable !== false;
    setOnline(on);
    api.setOnline(on);
    if (on && !wasOnline.current) { invalidateAll(); toast('Back online', { detail: 'Refreshing your data.' }); }
    wasOnline.current = on;
  }), []);

  // Foreground/background: pause realtime work in the background, refresh on return.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      const fg = st === 'active';
      api.setForeground(fg);
      if (fg) invalidate('nav', 'notif', 'dash');
    });
    return () => sub.remove();
  }, []);

  // Realtime: one controlled subscription; bursts collapse into one quiet refresh every few seconds.
  useEffect(() => {
    if (!s.user) return undefined;
    let timer = null;
    const schedule = () => { if (!timer) timer = setTimeout(() => { timer = null; invalidate('leads', 'dash', 'nav', 'pipe', 'notif', 'fups'); }, 4000); };
    const offLead = api.on('lead', (e) => {
      if (e.ownerId === s.user.id) toast(`New lead assigned to you: ${e.lead.name}`, { type: 'info', action: { label: 'Open', href: `/lead/${e.lead.id}` } });
      schedule();
    });
    const offNotif = api.on('notification', schedule);
    return () => { offLead(); offNotif(); clearTimeout(timer); };
  }, [s.user]);

  const value = useMemo(() => ({
    ready, online, prefs, ...s,
    can: (perm) => canRole(s.user, perm),
    async signIn(userId) { clearCache(); return applySession(userId); },
    async signOut() {
      await AsyncStorage.removeItem(SESSION_KEY);
      clearCache();
      setApiContext({ userId: null, workspace: 'all' });
      setS({ user: null, clients: [], branches: [], workspace: 'all' });
    },
    setWorkspace(ws) {
      setApiContext({ workspace: ws });
      setS((x) => ({ ...x, workspace: ws }));
      AsyncStorage.setItem(SESSION_KEY, JSON.stringify({ userId: s.user?.id, workspace: ws })).catch(() => {});
    },
    updateUser(patch) { setS((x) => ({ ...x, user: { ...x.user, ...patch } })); },
    setPrefs(patch) {
      setPrefsState((x) => {
        const n = { ...x, ...patch };
        setRuntime(n);
        AsyncStorage.setItem(PREFS_KEY, JSON.stringify(n)).catch(() => {});
        return n;
      });
    },
  }), [ready, online, prefs, s, applySession]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);
