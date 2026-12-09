import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '../../src/lib/session';
import { useQuery } from '../../src/lib/query';
import { api, key } from '../../src/data/api';
import { SLA_FIRST_RESPONSE_MIN } from '../../src/config/vocabulary';
import { C, F, R, S } from '../../src/theme/tokens';
import { T } from '../../src/ui/Text';
import { Screen } from '../../src/ui/Screen';
import { Button, Chip, Grid } from '../../src/ui/primitives';
import { Denied, EmptyState, Load, SkeletonDash } from '../../src/ui/States';
import { toast } from '../../src/ui/Toast';
import { showLeads } from '../../src/lib/links';
import { duration, money, num, pct } from '../../src/lib/format';

export default function Clients() {
  const { can, clients, workspace, setWorkspace } = useSession();
  // Aggregates across every client this person can see, whatever workspace is selected.
  const q = useQuery(key('dash', { clients: true }), () => api.dashboard({ client: 'all', days: 30 }), { enabled: can('clients.view') });
  if (!can('clients.view')) return <Screen back title="Clients"><Denied /></Screen>;

  return (
    <Screen back title="Clients" sub="Every client you work with, last 30 days" onRefresh={q.refetch} refreshing={q.refreshing}>
      <Load q={q} skeleton={<SkeletonDash />}>
        {(d) => {
          const stats = Object.fromEntries(d.clients.map((c) => [c.id, c]));
          if (!clients.length) return <EmptyState title="No clients yet" body="Clients you’re given access to appear here." />;
          return (
            <Grid cols={1} wideCols={2}>
              {clients.map((c) => {
                const s = stats[c.id] || { leads: 0, converted: 0, rate: 0, revenue: 0, response: null, untouched: 0 };
                const branches = d.branches.filter((b) => b.client === c.code);
                return (
                  <View key={c.id} style={st.card}>
                    <View style={st.head}>
                      <View style={st.mono}><T style={st.code}>{c.code}</T></View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <T v="h3">{c.name}</T>
                        <T v="sm">{c.industry}, typical deal {money(c.deal)}</T>
                      </View>
                    </View>
                    <View style={st.metrics}>
                      <Metric label="New leads" value={num(s.leads)} />
                      <Metric label="Converted" value={pct(s.rate)} />
                      <Metric label="Revenue" value={money(s.revenue)} />
                      <Metric label="First call" value={duration(s.response)} tone={s.response != null && s.response > SLA_FIRST_RESPONSE_MIN ? C.warn : undefined} />
                    </View>
                    {s.untouched ? (
                      <Chip label={`${num(s.untouched)} waiting for a first call`} onPress={() => showLeads({ client: c.id, untouched: '1', sort: 'oldest' }, `${c.name}: waiting`)} style={{ alignSelf: 'flex-start', borderColor: C.bad }} />
                    ) : null}
                    {branches.length ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S[2] }}>
                        {branches.map((b) => <Chip key={b.id} label={b.name} count={b.leads} onPress={() => showLeads({ client: c.id, branch: b.id, created: '30d' }, `${c.name}, ${b.name}`)} />)}
                      </View>
                    ) : null}
                    <View style={{ flexDirection: 'row', gap: S[2] }}>
                      <Button size="sm" variant="secondary" label="See leads" onPress={() => showLeads({ client: c.id, created: '30d' }, c.name)} style={{ flex: 1 }} />
                      {clients.length > 1 ? (
                        <Button size="sm" variant={workspace === c.id ? 'quiet' : 'primary'} label={workspace === c.id ? 'Current workspace' : 'Work in this client'} disabled={workspace === c.id}
                          onPress={() => { setWorkspace(c.id); toast(`Now working in ${c.name}`, { detail: 'Every screen shows this client only. Switch back from Home or More.' }); router.navigate('/'); }}
                          style={{ flex: 1.2 }} />
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </Grid>
          );
        }}
      </Load>
    </Screen>
  );
}

function Metric({ label, value, tone }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T v="xs">{label}</T>
      <T v="smS" color={tone || C.text1} numberOfLines={1} adjustsFontSizeToFit>{value}</T>
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: C.ink2, borderRadius: R.md, padding: S[4], gap: S[3], borderWidth: StyleSheet.hairlineWidth, borderColor: C.line1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: S[3] },
  mono: { width: 44, height: 44, borderRadius: R.sm, backgroundColor: C.gold400, alignItems: 'center', justifyContent: 'center' },
  code: { fontFamily: F.displayX, fontSize: 16, color: C.goldInk, letterSpacing: 0.5 },
  metrics: { flexDirection: 'row', gap: S[2], paddingVertical: S[3], borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: C.line1 },
});
