import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { C, R, S } from '../theme/tokens';
import { T } from './Text';
import { Button } from './primitives';
import { runtime } from '../lib/prefs';

// Brandvaro spot illustrations: gold line work on midnight, one idea each.
const g = C.gold400, g2 = C.gold600, g3 = C.gold300, ink = C.ink3, ink2 = C.ink4, wash = 'rgba(209,166,74,0.08)';
const ILL = {
  empty: `<svg viewBox="0 0 132 104" fill="none"><ellipse cx="66" cy="96" rx="46" ry="5" fill="${wash}"/><rect x="44" y="10" width="44" height="34" rx="6" fill="${ink2}" stroke="${g2}" stroke-width="1.5"/><path d="M52 22h28M52 30h17" stroke="${g}" stroke-width="2.2" stroke-linecap="round"/><path d="M20 50h25l6 12h30l6-12h25v28a6 6 0 0 1-6 6H26a6 6 0 0 1-6-6z" fill="${ink}" stroke="${g}" stroke-width="1.6" stroke-linejoin="round"/><circle cx="101" cy="16" r="3" fill="${g3}"/><circle cx="31" cy="30" r="2" fill="${g2}"/></svg>`,
  search: `<svg viewBox="0 0 132 104" fill="none"><ellipse cx="66" cy="96" rx="46" ry="5" fill="${wash}"/><rect x="18" y="20" width="70" height="10" rx="5" fill="${ink2}"/><rect x="18" y="40" width="52" height="10" rx="5" fill="${ink2}"/><rect x="18" y="60" width="62" height="10" rx="5" fill="${ink2}"/><circle cx="86" cy="52" r="20" fill="${C.ink1}" stroke="${g}" stroke-width="3"/><path d="m100 66 14 14" stroke="${g}" stroke-width="5" stroke-linecap="round"/><path d="M79 52h14" stroke="${g3}" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  error: `<svg viewBox="0 0 132 104" fill="none"><ellipse cx="66" cy="96" rx="46" ry="5" fill="${wash}"/><path d="M16 56h22" stroke="${g2}" stroke-width="3" stroke-linecap="round"/><rect x="36" y="42" width="20" height="28" rx="5" fill="${ink}" stroke="${g}" stroke-width="1.6"/><path d="M56 50h6M56 62h6" stroke="${g}" stroke-width="3" stroke-linecap="round"/><rect x="76" y="42" width="20" height="28" rx="5" fill="${ink}" stroke="${g}" stroke-width="1.6"/><path d="M96 56h20" stroke="${g2}" stroke-width="3" stroke-linecap="round"/><path d="m66 30-4 9h7l-4 9" stroke="${g3}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  offline: `<svg viewBox="0 0 132 104" fill="none"><ellipse cx="66" cy="96" rx="46" ry="5" fill="${wash}"/><path d="M38 74a16 16 0 0 1 2-32 22 22 0 0 1 42-6 16 16 0 0 1 12 38z" fill="${ink}" stroke="${g}" stroke-width="1.8" stroke-linejoin="round"/><path d="m34 22 66 62" stroke="${g3}" stroke-width="3" stroke-linecap="round"/></svg>`,
  denied: `<svg viewBox="0 0 132 104" fill="none"><ellipse cx="66" cy="96" rx="46" ry="5" fill="${wash}"/><path d="M66 10 38 21v20c0 19 12 33 28 39 16-6 28-20 28-39V21z" fill="${ink}" stroke="${g}" stroke-width="1.8" stroke-linejoin="round"/><circle cx="66" cy="42" r="7" fill="${g}"/><path d="M66 47v13" stroke="${g}" stroke-width="5" stroke-linecap="round"/></svg>`,
  done: `<svg viewBox="0 0 132 104" fill="none"><ellipse cx="66" cy="96" rx="46" ry="5" fill="${wash}"/><circle cx="66" cy="48" r="30" fill="${ink}" stroke="${g}" stroke-width="1.8"/><path d="m52 49 10 10 19-21" stroke="${g3}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M106 18v10M101 23h10M24 64v8M20 68h8" stroke="${g2}" stroke-width="2" stroke-linecap="round"/></svg>`,
};

export function Illustration({ kind = 'empty', size = 132 }) {
  return <SvgXml xml={ILL[kind] || ILL.empty} width={size} height={size * (104 / 132)} accessibilityElementsHidden importantForAccessibility="no" />;
}

/** Empty and outcome states: say what happened and offer the next step. */
export function EmptyState({ kind = 'empty', title, body, action, secondary, compact }) {
  return (
    <View style={[st.empty, compact && { paddingVertical: S[5] }]} accessibilityRole="summary">
      {!compact ? <Illustration kind={kind} /> : null}
      <T v="h3" style={{ textAlign: 'center' }}>{title}</T>
      {body ? <T v="sm" style={{ textAlign: 'center', maxWidth: 360 }}>{body}</T> : null}
      {action || secondary ? (
        <View style={{ flexDirection: 'row', gap: S[3], marginTop: S[2] }}>
          {secondary ? <Button variant="secondary" size="sm" {...secondary} /> : null}
          {action ? <Button size="sm" {...action} /> : null}
        </View>
      ) : null}
    </View>
  );
}

export function ErrorState({ error, onRetry, compact }) {
  const code = error?.code;
  if (code === 'offline') {
    return <EmptyState compact={compact} kind="offline" title="You’re offline" body="This hasn’t been saved on this device yet. Reconnect and try again." action={onRetry ? { label: 'Try again', icon: 'refresh', onPress: onRetry } : null} />;
  }
  if (code === 'forbidden') return <Denied body={error.message} compact={compact} />;
  if (code === 'not_found') return <EmptyState compact={compact} kind="search" title="Not found" body={error.message || 'It may have been removed, or moved outside what you can see.'} />;
  return (
    <EmptyState
      compact={compact} kind="error" title="Couldn’t load this"
      body={error?.message || 'The server didn’t respond.'}
      action={onRetry ? { label: 'Try again', icon: 'refresh', onPress: onRetry } : null}
    />
  );
}

export function Denied({ title = 'This isn’t available for your role', body = 'Ask your manager or a Super Admin if you need access.', compact }) {
  return <EmptyState compact={compact} kind="denied" title={title} body={body} />;
}

export function Skeleton({ h = 16, w = '100%', r = R.xs, style }) {
  const a = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    if (runtime.reduceMotion) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 0.9, duration: 700, useNativeDriver: true }),
      Animated.timing(a, { toValue: 0.5, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [a]);
  return <Animated.View style={[{ height: h, width: w, borderRadius: r, backgroundColor: C.ink3, opacity: a }, style]} />;
}

export function SkeletonRows({ rows = 6 }) {
  return (
    <View style={{ gap: S[4], paddingVertical: S[2] }} accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: S[3], alignItems: 'center' }}>
          <Skeleton h={40} w={40} r={20} />
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton h={14} w={`${60 + ((i * 13) % 30)}%`} />
            <Skeleton h={11} w={`${35 + ((i * 17) % 25)}%`} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function SkeletonDash() {
  return (
    <View style={{ gap: S[4] }} accessibilityLabel="Loading" accessibilityRole="progressbar">
      <Skeleton h={168} r={R.lg} />
      <View style={{ flexDirection: 'row', gap: S[3] }}><Skeleton h={112} r={R.md} style={{ flex: 1 }} w={undefined} /><Skeleton h={112} r={R.md} style={{ flex: 1 }} w={undefined} /></View>
      <View style={{ flexDirection: 'row', gap: S[3] }}><Skeleton h={112} r={R.md} style={{ flex: 1 }} w={undefined} /><Skeleton h={112} r={R.md} style={{ flex: 1 }} w={undefined} /></View>
      <Skeleton h={200} r={R.md} />
    </View>
  );
}

/** Renders a useQuery result: skeleton on first load, error with retry, then the data. */
export function Load({ q, skeleton, children }) {
  if (q.data === undefined) {
    if (q.error) return <ErrorState error={q.error} onRetry={q.retry} />;
    return skeleton || <SkeletonRows />;
  }
  return children(q.data);
}

const st = StyleSheet.create({
  empty: { alignItems: 'center', justifyContent: 'center', gap: S[2], paddingVertical: S[8], paddingHorizontal: S[5] },
});
