import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { C, R, S } from '../theme/tokens';
import { T } from './Text';
import { Icon } from './Icon';
import { ms } from '../lib/prefs';

let pushFn = null;
const pending = [];
let seq = 0;

/** toast('Lead saved', { type: 'success'|'error'|'info'|'warn', detail, action: { label, fn | href } }) */
export function toast(message, opts = {}) {
  const item = {
    id: ++seq, message, type: opts.type || 'success', detail: opts.detail, action: opts.action,
    duration: opts.duration || (opts.action ? 6500 : 3800),
  };
  AccessibilityInfo.announceForAccessibility([message, opts.detail].filter(Boolean).join('. '));
  if (pushFn) pushFn(item); else pending.push(item);
  return item.id;
}

export function toastError(e, fallback = 'That didn’t work. Try again.') {
  const msg = e?.code === 'offline' ? 'You’re offline. Connect to the internet and try again.' : e?.message || fallback;
  return toast(msg, { type: 'error' });
}

const TONE = {
  success: { icon: 'checkCircle', color: C.ok },
  error: { icon: 'alertCircle', color: C.bad },
  info: { icon: 'info', color: C.gold300 },
  warn: { icon: 'alert', color: C.warn },
};

export function ToastHost() {
  const [items, setItems] = useState([]);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    pushFn = (item) => setItems((xs) => [...xs.slice(-1), item]);
    pending.splice(0).forEach(pushFn);
    return () => { pushFn = null; };
  }, []);
  const remove = (id) => setItems((xs) => xs.filter((x) => x.id !== id));
  return (
    <View pointerEvents="box-none" style={[st.host, { bottom: insets.bottom + 92 }]}>
      {items.map((it) => <ToastCard key={it.id} item={it} onDone={() => remove(it.id)} />)}
    </View>
  );
}

function ToastCard({ item, onDone }) {
  const a = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    Animated.timing(a, { toValue: 0, duration: ms(160), useNativeDriver: true }).start(() => onDone());
  };
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: ms(220), useNativeDriver: true }).start();
    const t = setTimeout(close, item.duration);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const tone = TONE[item.type] || TONE.success;
  const act = item.action;
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[st.card, { opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}
    >
      <Icon name={tone.icon} color={tone.color} size={20} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="strong">{item.message}</T>
        {item.detail ? <T v="sm">{item.detail}</T> : null}
      </View>
      {act ? (
        <Pressable
          onPress={() => { close(); if (act.fn) act.fn(); else if (act.href) router.push(act.href); }}
          hitSlop={10} accessibilityRole="button" style={st.action}
        >
          <T v="smS" color={C.gold300}>{act.label}</T>
        </Pressable>
      ) : null}
      <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel="Dismiss" style={st.x}>
        <Icon name="x" size={16} color={C.text4} />
      </Pressable>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  host: { position: 'absolute', left: S[4], right: S[4], gap: S[2], alignItems: 'center' },
  card: {
    width: '100%', maxWidth: 520, flexDirection: 'row', alignItems: 'center', gap: S[3],
    backgroundColor: C.ink3, borderColor: C.line2, borderWidth: StyleSheet.hairlineWidth, borderRadius: R.md,
    paddingVertical: S[3], paddingLeft: S[4], paddingRight: S[2],
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 10,
  },
  action: { paddingHorizontal: S[3], paddingVertical: S[2], borderRadius: R.sm, backgroundColor: C.goldA12 },
  x: { padding: S[2] },
});
