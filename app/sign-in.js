import React, { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../src/lib/session';
import { api } from '../src/data/api';
import { ROLES } from '../src/config/roles';
import { C, F, R, S } from '../src/theme/tokens';
import { T } from '../src/ui/Text';
import { BrandMark, Icon } from '../src/ui/Icon';
import { Avatar, Press, useWide } from '../src/ui/primitives';
import { toastError } from '../src/ui/Toast';

export default function SignIn() {
  const { user, signIn, online } = useSession();
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const accounts = useMemo(() => api.demoAccounts(), []);
  const [busy, setBusy] = useState(null);
  if (user) return <Redirect href="/" />;

  const go = async (id) => {
    if (busy) return;
    setBusy(id);
    try { await signIn(id); } catch (e) { setBusy(null); toastError(e); }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.ink0 }} contentContainerStyle={{ paddingBottom: insets.bottom + S[8] }}>
      <View style={[st.brand, { paddingTop: insets.top + S[7] }]}>
        <View style={[st.inner, wide && st.wideInner]}>
          <View style={st.markRow}>
            <BrandMark size={40} inverted />
            <T v="h3" color={C.goldInk} style={{ fontFamily: F.displayX, letterSpacing: 0.2 }}>Brandvaro CRM</T>
          </View>
          <T style={st.tagline} accessibilityRole="header">Every lead.{'\n'}Every opportunity.</T>
          <T v="bodyM" color={C.gold900} style={{ maxWidth: 420 }}>
            Capture, route and follow up every lead across your clients and branches, from one phone.
          </T>
        </View>
      </View>

      <View style={[st.inner, st.body, wide && st.wideInner]}>
        <T v="h2">Choose a demo account</T>
        <T v="sm">Each role opens its own workspace: different data, tools and home screen.</T>
        {!online ? <T v="sm" color={C.warn}>You’re offline. Connect to sign in.</T> : null}
        <View style={{ gap: S[2], marginTop: S[2] }}>
          {accounts.map((a) => (
            <Press
              key={a.id} onPress={() => go(a.id)} disabled={!!busy}
              accessibilityRole="button" accessibilityLabel={`Sign in as ${a.name}, ${ROLES[a.role].label}, ${a.where}`} accessibilityHint={ROLES[a.role].blurb}
              style={st.card}
            >
              <Avatar name={a.name} size={42} />
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: S[2], flexWrap: 'wrap' }}>
                  <T v="strong">{ROLES[a.role].label}</T>
                  <T v="sm" color={C.gold300}>{a.name}</T>
                </View>
                <T v="sm" numberOfLines={2}>{ROLES[a.role].blurb}</T>
                <T v="xs" color={C.text4} numberOfLines={1}>{a.where}</T>
              </View>
              {busy === a.id ? <ActivityIndicator color={C.gold400} /> : <Icon name="chevRight" size={18} color={C.text4} />}
            </Press>
          ))}
        </View>
        <View style={st.note}>
          <Icon name="shield" size={18} color={C.gold300} />
          <T v="sm" style={{ flex: 1 }}>
            This build runs on demo data stored on this device. Connected to the Brandvaro backend, this screen becomes the regular sign-in and these accounts disappear.
          </T>
        </View>
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  brand: { backgroundColor: C.gold400, paddingBottom: S[7], borderBottomLeftRadius: R.lg, borderBottomRightRadius: R.lg },
  inner: { paddingHorizontal: S[5] },
  wideInner: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  markRow: { flexDirection: 'row', alignItems: 'center', gap: S[3], marginBottom: S[6] },
  tagline: { fontFamily: F.displayX, fontSize: 40, lineHeight: 42, letterSpacing: -1.4, color: C.goldInk, marginBottom: S[3] },
  body: { paddingTop: S[6], gap: S[1] },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: S[3], padding: S[4], borderRadius: R.md, overflow: 'hidden',
    backgroundColor: C.ink2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line1,
  },
  note: { flexDirection: 'row', gap: S[3], marginTop: S[5], padding: S[4], borderRadius: R.md, backgroundColor: C.goldA04, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line1 },
});
