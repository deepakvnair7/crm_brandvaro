import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSession } from '../../src/lib/session';
import { useQuery } from '../../src/lib/query';
import { api, key } from '../../src/data/api';
import { C, R, S } from '../../src/theme/tokens';
import { T } from '../../src/ui/Text';
import { Icon } from '../../src/ui/Icon';
import { Screen } from '../../src/ui/Screen';
import { Chip, IconButton, Press, Segmented } from '../../src/ui/primitives';
import { Denied, EmptyState, Load, SkeletonRows } from '../../src/ui/States';
import { toast, toastError } from '../../src/ui/Toast';
import { openLink } from '../../src/lib/links';
import { shareCSV, stamp, toCSV } from '../../src/lib/csv';
import { duration, money, num, pct } from '../../src/lib/format';

const TYPES = [
  { value: 'source', label: 'Sources', blurb: 'Which sources bring leads that get reached and convert.' },
  { value: 'team', label: 'Team', blurb: 'Leads, conversion, speed and follow-up discipline per person.' },
  { value: 'followup', label: 'Follow-ups', blurb: 'On-time, late, missed and still-overdue follow-ups per person.' },
  { value: 'branch', label: 'Branches', blurb: 'Volume, conversion and first-call speed per branch.' },
  { value: 'lost', label: 'Lost reasons', blurb: 'Why leads were lost in this period.' },
  { value: 'campaign', label: 'Campaigns', blurb: 'Spend, leads, cost per lead and return per campaign.', perm: 'campaigns.view' },
];
const fmt = (type, v) => {
  if (v == null) return '—';
  if (type === 'num') return num(v);
  if (type === 'pct') return pct(v);
  if (type === 'money') return money(v);
  if (type === 'dur') return duration(v);
  if (type === 'x') return `${v.toFixed(1)}×`;
  return String(v);
};

export default function Reports() {
  const { can } = useSession();
  const [type, setType] = useState('source');
  const [days, setDays] = useState(30);
  const [sort, setSort] = useState(null);
  const q = useQuery(key('report', { type, days }), () => api.report({ type, days }), { enabled: can('reports.view') });
  const types = TYPES.filter((t) => !t.perm || can(t.perm));
  const def = types.find((t) => t.value === type) || types[0];

  const rows = useMemo(() => {
    const r = q.data?.rows || [];
    if (!sort) return r;
    return [...r].sort((a, b) => {
      const x = a[sort.key], y = b[sort.key];
      const c = typeof x === 'string' ? String(x).localeCompare(String(y)) : (x ?? -Infinity) - (y ?? -Infinity);
      return sort.dir * c;
    });
  }, [q.data, sort]);

  if (!can('reports.view')) return <Screen back title="Reports"><Denied /></Screen>;

  const exportCsv = async () => {
    try {
      const cols = q.data.columns;
      await shareCSV(`brandvaro-${type}-report-${days}d-${stamp()}.csv`, toCSV(cols.map((c) => c[1]), rows.map((r) => cols.map(([k, , t]) => (t === 'pct' && r[k] != null ? Math.round(r[k] * 1000) / 10 : r[k] ?? '')))));
      toast('Report exported', { detail: `${def.label}, last ${days} days` });
    } catch (e) { toastError(e); }
  };

  return (
    <Screen
      back title="Reports" sub={def.blurb} onRefresh={q.refetch} refreshing={q.refreshing}
      right={can('reports.export') ? <IconButton icon="share" label="Export as CSV" onPress={exportCsv} disabled={!q.data?.rows.length} /> : null}
      headerBelow={(
        <View style={{ gap: S[3] }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S[2] }}>
            {types.map((t) => <Chip key={t.value} label={t.label} active={t.value === type} onPress={() => { setType(t.value); setSort(null); }} />)}
          </ScrollView>
          <Segmented value={days} onChange={setDays} options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }]} />
        </View>
      )}
    >
      <Load q={q} skeleton={<SkeletonRows rows={8} />}>
        {(rep) => (!rep.rows.length ? <EmptyState kind="empty" title="Nothing to report yet" body="There’s no activity for this report in the selected period." /> : (
          <View style={{ gap: S[2] }}>
            <T v="xs">Tap a column to sort. Tap a row to open the records behind it.{can('reports.export') ? ' Export shares the table as a CSV.' : ''}</T>
            <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ paddingBottom: S[2] }}>
              <View style={st.table}>
                <View style={[st.tr, st.thead]}>
                  {rep.columns.map(([k, label], i) => {
                    const on = sort?.key === k;
                    return (
                      <Press key={k} onPress={() => setSort(on ? (sort.dir === -1 ? { key: k, dir: 1 } : null) : { key: k, dir: -1 })}
                        accessibilityRole="button" accessibilityLabel={`Sort by ${label}${on ? (sort.dir === -1 ? ', sorted high to low' : ', sorted low to high') : ''}`}
                        style={[st.th, i === 0 ? st.first : st.cell]}
                      >
                        <T v="xs" color={on ? C.gold300 : C.text3} style={{ flex: 1, textAlign: i ? 'right' : 'left' }} numberOfLines={2}>{label}</T>
                        {on ? <Icon name={sort.dir === -1 ? 'arrowDown' : 'arrowUp'} size={12} color={C.gold300} /> : null}
                      </Press>
                    );
                  })}
                </View>
                {rows.map((r, n) => (
                  <Press key={`${r.label}-${n}`} onPress={r.href ? () => openLink(r.href, r.label) : undefined} accessibilityRole={r.href ? 'link' : undefined}
                    accessibilityLabel={rep.columns.map(([k, label, t]) => `${label}: ${t ? fmt(t, r[k]) : r[k]}`).join(', ')}
                    style={[st.tr, n % 2 ? { backgroundColor: C.ink1 } : null]}
                  >
                    {rep.columns.map(([k, , t], i) => (
                      <View key={k} style={i === 0 ? st.first : st.cell}>
                        <T v={i === 0 ? 'smS' : 'sm'} color={i === 0 ? C.text1 : C.text2} numberOfLines={1} style={{ textAlign: i ? 'right' : 'left', fontVariant: ['tabular-nums'] }}>
                          {t ? fmt(t, r[k]) : r[k]}
                        </T>
                      </View>
                    ))}
                  </Press>
                ))}
              </View>
            </ScrollView>
          </View>
        ))}
      </Load>
    </Screen>
  );
}

const st = StyleSheet.create({
  table: { borderRadius: R.md, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line2, overflow: 'hidden', backgroundColor: C.ink2 },
  tr: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  thead: { backgroundColor: C.ink3 },
  th: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: S[2] },
  first: { width: 168, paddingHorizontal: S[3] },
  cell: { width: 112, paddingHorizontal: S[3] },
});
