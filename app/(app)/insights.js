import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '../../src/lib/session';
import { useQuery } from '../../src/lib/query';
import { api, key } from '../../src/data/api';
import { C, F, R, S } from '../../src/theme/tokens';
import { T } from '../../src/ui/Text';
import { Icon } from '../../src/ui/Icon';
import { Screen } from '../../src/ui/Screen';
import { Button, Grid } from '../../src/ui/primitives';
import { Denied, EmptyState, Load, SkeletonRows } from '../../src/ui/States';
import { openLink } from '../../src/lib/links';

const TONE = {
  risk: { label: 'Needs attention', color: C.bad, bg: C.badA },
  opportunity: { label: 'Opportunity', color: C.ok, bg: C.okA },
  info: { label: 'Pattern', color: C.gold300, bg: C.goldA12 },
};

// Insights are rules computed from live data on the server. Each count is exactly the
// size of the list its button opens.
export default function Insights() {
  const { can } = useSession();
  const q = useQuery(key('insights'), () => api.insights(), { enabled: can('insights.view'), staleTime: 60_000 });
  if (!can('insights.view')) return <Screen back title="Insights"><Denied /></Screen>;
  return (
    <Screen back title="Insights" sub="What the data says needs doing" onRefresh={q.refetch} refreshing={q.refreshing}>
      <Load q={q} skeleton={<SkeletonRows rows={5} />}>
        {(items) => (!items.length ? (
          <EmptyState kind="done" title="Nothing needs attention" body="Every new lead has been called, follow-ups are on time and no source is underperforming." />
        ) : (
          <View style={{ gap: S[4] }}>
            <T v="sm">Rules run on your live data. Each card opens exactly the leads it counts.</T>
            <Grid cols={1} wideCols={2}>
              {items.map((i) => {
                const t = TONE[i.tone] || TONE.info;
                return (
                  <View key={i.id} style={st.card}>
                    <View style={st.head}>
                      <View style={[st.icon, { backgroundColor: t.bg }]}><Icon name={i.icon} size={20} color={t.color} /></View>
                      <T v="xs" color={t.color} style={{ fontFamily: F.uiS, flex: 1 }}>{t.label}</T>
                      <T style={st.metric}>{String(i.metric)}</T>
                    </View>
                    <T v="h3">{i.title}</T>
                    <T v="sm">{i.body}</T>
                    <Button size="sm" variant={i.tone === 'risk' ? 'primary' : 'secondary'} label={i.cta} onPress={() => openLink(i.href, i.title)} style={{ alignSelf: 'flex-start', marginTop: S[1] }} />
                  </View>
                );
              })}
            </Grid>
          </View>
        ))}
      </Load>
    </Screen>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: C.ink2, borderRadius: R.md, padding: S[4], gap: S[2], borderWidth: StyleSheet.hairlineWidth, borderColor: C.line1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: S[3], marginBottom: S[1] },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  metric: { fontFamily: F.displayX, fontSize: 24, color: C.text1, fontVariant: ['tabular-nums'] },
});
