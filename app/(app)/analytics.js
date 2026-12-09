import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '../../src/lib/session';
import { useQuery } from '../../src/lib/query';
import { api, key } from '../../src/data/api';
import { SLA_FIRST_RESPONSE_MIN } from '../../src/config/vocabulary';
import { S } from '../../src/theme/tokens';
import { T } from '../../src/ui/Text';
import { Screen } from '../../src/ui/Screen';
import { Chip, Columns, Grid, Kpi, Panel, Segmented } from '../../src/ui/primitives';
import { Denied, Load, SkeletonDash } from '../../src/ui/States';
import { BarList, Heatmap, LineChart } from '../../src/ui/charts';
import { openMenu } from '../../src/ui/Sheet';
import { showLeads } from '../../src/lib/links';
import { date, duration, money, num, pct, plural } from '../../src/lib/format';

export default function Analytics() {
  const { can, branches, clients } = useSession();
  const [days, setDays] = useState(30);
  const [branch, setBranch] = useState(null);
  const params = { days, branch: branch || undefined };
  const q = useQuery(key('analytics', params), () => api.analytics(params), { enabled: can('analytics.view') });
  if (!can('analytics.view')) return <Screen back title="Analytics"><Denied /></Screen>;
  const multiClient = clients.length > 1;
  const bName = (id) => { const b = branches.find((x) => x.id === id); return b ? (multiClient ? `${clients.find((c) => c.id === b.clientId)?.code} ${b.city}` : b.city) : 'All branches'; };
  const scope = { created: `${days}d`, branch: branch || undefined };

  return (
    <Screen back title="Analytics" sub="Lead flow, speed and conversion" onRefresh={q.refetch} refreshing={q.refreshing}
      headerBelow={(
        <View style={{ gap: S[3] }}>
          <Segmented value={days} onChange={setDays} options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }]} />
          {branches.length > 1 ? (
            <View style={{ flexDirection: 'row' }}>
              <Chip icon="pin" label={bName(branch)} active={!!branch} onPress={() => openMenu({
                title: 'Branch', value: branch || '', options: [{ value: '', label: 'All branches' }, ...branches.map((b) => ({ value: b.id, label: bName(b.id) }))], onPick: (v) => setBranch(v || null),
              })} />
            </View>
          ) : null}
        </View>
      )}
    >
      <Load q={q} skeleton={<SkeletonDash />}>
        {(a) => {
          const t = a.totals;
          return (
            <View style={{ gap: S[4] }}>
              <Grid cols={2} wideCols={3}>
                <Kpi label="New leads" value={num(t.leads)} foot={`Last ${days} days`} onPress={() => showLeads(scope, `New in ${days} days`)} />
                <Kpi label="Reached" value={pct(t.reachRate)} foot={`${num(t.reached)} had a first call or message`} onPress={() => showLeads({ ...scope, reached: '1' }, 'Reached')} />
                <Kpi label="Never reached" value={num(t.never)} foot="No call, message or status change yet" tone={t.never ? 'warn' : undefined} onPress={() => showLeads({ ...scope, reached: '0', sort: 'oldest' }, 'Never reached')} />
                <Kpi label="Converted" value={pct(t.rate)} foot={`${num(t.converted)} leads, ${money(t.revenue)}`} onPress={() => showLeads({ ...scope, status: 'converted' }, 'Converted from this period')} />
                <Kpi label="Median first call" value={duration(t.response)} foot={`Target ${SLA_FIRST_RESPONSE_MIN}m, half were called faster`} tone={t.response == null ? undefined : t.response <= SLA_FIRST_RESPONSE_MIN ? 'ok' : 'warn'} />
                <Kpi label="Cost per lead" value={money(t.cpl)} foot={`${money(t.spend)} estimated spend`} onPress={can('campaigns.view') ? () => router.push('/campaigns') : undefined} />
              </Grid>
              <Columns>
                <View style={{ gap: S[4] }}>
                  <Panel title="New leads per day">
                    <LineChart points={a.series.map((p) => ({ t: p.t, v: p.leads, label: date(p.t) }))} summary={`${num(t.leads)} in ${days} days`} format={(v) => plural(v, 'lead')} accessibilityLabel={`New leads per day, ${t.leads} in total`} />
                  </Panel>
                  <Panel title="Sources" sub="Volume, reach and conversion for each source">
                    <BarList rows={a.sources.map((s) => ({
                      key: s.key, label: s.label, value: s.leads,
                      sub: `${pct(s.reachRate)} reached, ${pct(s.rate)} converted, first call ${duration(s.response)}${s.junkRate > 0.12 ? `, ${pct(s.junkRate)} junk` : ''}`,
                      onPress: () => showLeads({ ...scope, source: s.key }, s.label),
                    }))} />
                  </Panel>
                  <Panel title="Time to first call" sub={`How fast new leads were reached. Target ${SLA_FIRST_RESPONSE_MIN} minutes.`}>
                    <BarList rows={a.buckets.map((b) => ({ key: b.label, label: b.label, value: b.n, display: `${num(b.n)}`, sub: t.reached ? `${pct(b.n / t.reached)} of reached leads` : undefined }))} />
                  </Panel>
                </View>
                <View style={{ gap: S[4] }}>
                  <Panel title="When leads arrive" sub="Day of week by hour of day">
                    <Heatmap grid={a.heat} accessibilityLabel="Heatmap of lead arrivals by weekday and hour" />
                  </Panel>
                  <Panel title="Why leads are lost" sub="Leads from this period marked lost">
                    {a.lost.length ? (
                      <BarList rows={a.lost.map((l) => ({ key: l.label, label: l.label, value: l.value, onPress: () => showLeads({ ...scope, status: 'lost', lostReason: l.label }, l.label) }))} />
                    ) : <T v="sm">No lost leads in this period.</T>}
                  </Panel>
                </View>
              </Columns>
            </View>
          );
        }}
      </Load>
    </Screen>
  );
}
