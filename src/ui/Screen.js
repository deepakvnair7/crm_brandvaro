import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { C, S } from '../theme/tokens';
import { T } from './Text';
import { Icon } from './Icon';
import { IconButton, useWide } from './primitives';
import { useSession } from '../lib/session';

export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export function OfflineBanner() {
  return (
    <View style={st.offline} accessibilityRole="alert">
      <Icon name="wifiOff" size={16} color={C.warn} />
      <T v="sm" color={C.text2} style={{ flex: 1 }}>You’re offline. Saved data is shown and changes are paused until you reconnect.</T>
    </View>
  );
}

/**
 * Screen frame: header, offline banner, scrolling body with pull-to-refresh, optional sticky footer.
 * scroll={false} hands the body to a list (FlatList) that scrolls itself.
 */
export function Screen({ title, sub, back, large, right, headerBelow, children, scroll = true, onRefresh, refreshing, footer, contentStyle }) {
  const insets = useSafeAreaInsets();
  const { online } = useSession();
  const wide = useWide();
  return (
    <View style={st.root}>
      <View style={[st.header, { paddingTop: insets.top + (large ? S[3] : S[1]) }]}>
        <View style={[st.headRow, wide && st.wideInner]}>
          {back ? <IconButton icon="chevLeft" label="Back" onPress={goBack} color={C.text1} style={{ marginLeft: -S[2] }} /> : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v={large ? 'h1' : 'h2'} numberOfLines={1} accessibilityRole="header">{title}</T>
            {sub ? <T v="sm" numberOfLines={1}>{sub}</T> : null}
          </View>
          {right ? <View style={st.right}>{right}</View> : null}
        </View>
        {headerBelow ? <View style={wide && st.wideInner}>{headerBelow}</View> : null}
      </View>
      {!online ? <OfflineBanner /> : null}
      {scroll ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[st.content, wide && st.wideInner, { paddingBottom: footer ? S[6] : insets.bottom + S[8] }, contentStyle]}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? (
            <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={C.gold400} colors={[C.gold400]} progressBackgroundColor={C.ink3} />
          ) : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
      {footer ? <View style={[st.footer, { paddingBottom: insets.bottom + S[3] }]}><View style={wide && st.wideInner}>{footer}</View></View> : null}
    </View>
  );
}

export const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.ink0 },
  header: { paddingHorizontal: S[4], paddingBottom: S[3], backgroundColor: C.ink0, gap: S[3] },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: S[2], minHeight: 48 },
  right: { flexDirection: 'row', alignItems: 'center', marginRight: -S[2] },
  wideInner: { width: '100%', maxWidth: 1080, alignSelf: 'center' },
  content: { paddingHorizontal: S[4], paddingTop: S[1], gap: S[4] },
  offline: { flexDirection: 'row', alignItems: 'center', gap: S[2], paddingHorizontal: S[4], paddingVertical: S[2], backgroundColor: C.warnA },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line2, backgroundColor: C.ink1, paddingHorizontal: S[4], paddingTop: S[3] },
});
