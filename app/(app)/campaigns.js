import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '../../src/lib/session';
import { useQuery } from '../../src/lib/query';
import { api, key } from '../../src/data/api';
import { C, R, S } from '../../src/theme/tokens';
import { T } from '../../src/ui/Text';
import { Icon } from '../../src/ui/Icon';
import { Screen } from '../../src/ui/Screen';
import { Chip, ClientBadge, Grid, Kpi, Press, Segmented } from '../../src/ui/primitives';
import { Denied, EmptyState, Load, SkeletonDash } from '../../src/ui/States';
import { Sparkline } from '../../src/ui/charts';
import { showLeads } from '../../src/lib/links';
import { money, num, pct } from '../../src/lib/format';

const PLATFORM = { meta: 'Meta', google: 'Google Ads', instagram: 'Instagram', portal: 'Listing portals' };
const STATE = { active: ['Active', C.ok], paused: ['Paused', C.warn], ended: ['Ended', C.text4] };
const x = (v) => (v == null ? 'No spend' : `${v.toFixed(1)}×`);

export default function Campaigns() {
  const { can, clients } = useSession();
  const [days, setDays] = useState(30);
  const [state, setState] = useState('');
  const q = useQuery(key('camps', { days }), () => api.campaigns({ days }), { enabled: can('campaigns.view') });
  if (!can('campaigns.view')) return <Screen back title="Campaigns"><Denied /></Screen>;
  const multiClient = clients.length > 1;

  return (
    <Screen back title="Campaigns" sub="Spend, leads and return for each campaign" onRefresh={q.refetch} refreshing={q.refreshing}
      headerBelow={<Segmented value={days} onChange={setDays} options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }]} />}
    >
      <Load q={q} skeleton={<SkeletonDash />}>
        {(list) => {
          const spend = list.reduce((a, k) => a + k.spendRange, 0);
          const leads = list.reduce((a, k) => a + k.leads, 0);
          const revenue = list.reduce((a, k) => a + k.revenue, 0);
          const converted = list.reduce((a, k) => a + k.converted, 0);
          const shown = list.filter((k) => !state || k.status === state);
          const count = (s) => list.filter((k) => k.status === s).length;
          return (
            <View style={{ gap: S[4] }}>
              <Grid cols={2} wideCols={4}>
                <Kpi label="Spend" value={money(spend)} foot={`Across ${num(list.length)} campaigns`} />
                <Kpi label="Leads from campaigns" value={num(leads)} foot={`${num(converted)} converted`} />
                <Kpi label="Cost per lead" value={leads ? money(spend / leads) : '—'} foot="Spend divided by leads" />
                <Kpi label="Return on spend" value={spend ? x(revenue / spend) : '—'} foot={`${money(revenue)} won`} tone={spend && revenue / spend >= 1 ? 'ok' : undefined} />
              </Grid>
              <View style={{ flexDirection: 'row', gap: S[2], flexWrap: 'wrap' }}>
                <Chip label="All" count={list.length} active={!state} onPress={() => setState('')} />
                {Object.entries(STATE).map(([k, [label]]) => <Chip key={k} label={label} count={count(k)} active={state === k} onPress={() => setState(k)} />)}
              </View>
              {!shown.length ? <EmptyState compact title="No campaigns here" body="Try another status." /> : (
                <Grid cols={1} wideCols={2}>
                  {shown.map((k) => {
                    const [stLabel, stColor] = STATE[k.status] || STATE.active;
                    return (
                      <Press key={k.id} onPress={() => showLeads({ campaign: k.id, created: `${days}d` }, k.name)} accessibilityRole="link"
                        accessibilityLabel={`${k.name}, ${stLabel}. ${k.leads} leads, cost per lead ${k.cpl != null ? money(k.cpl) : 'not available'}, ${pct(k.rate)} converted. Opens its leads.`}
                        style={st.card}
                      >
                        <View style={st.head}>
                          <View style={{ flex: 1, gap: 4 }}>
                            <T v="h3" numberOfLines={2}>{k.name}</T>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: S[2] }}>
                              {multiClient ? <ClientBadge code={k.clientCode} name={k.clientName} /> : null}
                              <T v="xs">{PLATFORM[k.platform] || k.platform}</T>
                              <View style={[st.dot, { backgroundColor: stColor }]} />
                              <T v="xs" color={C.text2}>{stLabel}</T>
                            </View>
                          </View>
                          <View style={{ alignItems: 'flex-end', gap: 2 }}>
                            <Sparkline data={k.daily} />
                            <T v="xs">Leads, 14 days</T>
                          </View>
                        </View>
                        <View style={st.metrics}>
                          <Metric label="Spend" value={money(k.spendRange)} />
                          <Metric label="Leads" value={num(k.leads)} />
                          <Metric label="Per lead" value={k.cpl != null ? money(k.cpl) : '—'} />
                          <Metric label="Converted" value={pct(k.rate)} />
                          <Metric label="Return" value={x(k.roas)} good={k.roas != null && k.roas >= 1} />
                        </View>
                        <View style={st.go}><T v="smS" color={C.gold300}>See its leads</T><Icon name="chevRight" size={14} color={C.gold300} /></View>
                      </Press>
                    );
                  })}
                </Grid>
              )}
              <T v="xs">When a date range cuts through a campaign, its spend is counted pro rata for the days inside the range.</T>
            </View>
          );
        }}
      </Load>
    </Screen>
  );
}

function Metric({ label, value, good }) {
  return (
    <View style={{ flex: 1, gap: 2, minWidth: 56 }}>
      <T v="xs">{label}</T>
      <T v="smS" color={good ? C.ok : C.text1} numberOfLines={1} adjustsFontSizeToFit>{value}</T>
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: C.ink2, borderRadius: R.md, padding: S[4], gap: S[3], borderWidth: StyleSheet.hairlineWidth, borderColor: C.line1, overflow: 'hidden' },
  head: { flexDirection: 'row', gap: S[3] },
  dot: { width: 7, height: 7, borderRadius: 4 },
  metrics: { flexDirection: 'row', gap: S[2], paddingTop: S[3], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line1 },
  go: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
