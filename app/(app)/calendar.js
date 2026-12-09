import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '../../src/lib/session';
import { useQuery } from '../../src/lib/query';
import { api, key } from '../../src/data/api';
import { FOLLOWUP_TYPE } from '../../src/config/vocabulary';
import { C, R, S } from '../../src/theme/tokens';
import { T } from '../../src/ui/Text';
import { Icon } from '../../src/ui/Icon';
import { Screen } from '../../src/ui/Screen';
import { Chip, ClientBadge, Columns, IconButton, ListRow, Panel, Press } from '../../src/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../../src/ui/States';
import { showLead } from '../../src/lib/links';
import { monthTitle, num, plural, relDay, startOfDay, time } from '../../src/lib/format';

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const STATE = { done: ['Done', C.ok], missed: ['Missed', C.bad], scheduled: ['Scheduled', C.gold300] };

function gridFor(month) {
  const first = new Date(month);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7)); // back to Monday
  const days = [];
  for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); days.push(d.getTime()); }
  return days;
}

export default function Calendar() {
  const { user, clients } = useSession();
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d.getTime(); });
  const [selected, setSelected] = useState(() => startOfDay());
  const [owner, setOwner] = useState(undefined);
  const days = useMemo(() => gridFor(month), [month]);
  const from = days[0];
  const to = days[41] + 864e5;
  const q = useQuery(key('cal', { from, owner }), () => api.calendar({ from, to, owner }));
  const shift = (n) => { const d = new Date(month); d.setMonth(d.getMonth() + n); setMonth(d.getTime()); };
  const today = startOfDay();
  const m = new Date(month).getMonth();
  const info = q.data?.days || {};
  const sel = info[dayKey(selected)];
  const now = Date.now();
  const multiClient = clients.length > 1;

  return (
    <Screen
      back title="Calendar" sub="Follow-ups, calls and meetings"
      onRefresh={q.refetch} refreshing={q.refreshing}
      headerBelow={user.role !== 'telecaller' ? (
        <View style={{ flexDirection: 'row', gap: S[2] }}>
          <Chip label="Everyone I can see" active={!owner} onPress={() => setOwner(undefined)} />
          <Chip label="Mine" active={owner === 'me'} onPress={() => setOwner('me')} />
        </View>
      ) : null}
    >
      <Columns>
        <Panel>
          <View style={st.monthRow}>
            <IconButton icon="chevLeft" label="Previous month" onPress={() => shift(-1)} />
            <T v="h3" style={{ flex: 1, textAlign: 'center' }} accessibilityRole="header">{monthTitle(month)}</T>
            <IconButton icon="chevRight" label="Next month" onPress={() => shift(1)} />
          </View>
          <View style={st.week}>{WD.map((d) => <T key={d} v="xs" style={st.wd}>{d}</T>)}</View>
          {q.data === undefined && !q.error ? <Skeleton h={260} r={R.sm} /> : q.error && !q.data ? <ErrorState compact error={q.error} onRetry={q.retry} /> : (
            <View style={st.grid}>
              {days.map((t) => {
                const d = info[dayKey(t)];
                const inMonth = new Date(t).getMonth() === m;
                const isSel = t === selected;
                const isToday = t === today;
                return (
                  <Press key={t} onPress={() => setSelected(t)} accessibilityRole="button" accessibilityState={{ selected: isSel }}
                    accessibilityLabel={`${relDay(t)}, ${d ? plural(d.total, 'follow-up') : 'nothing booked'}${d?.overdue ? `, ${d.overdue} overdue` : ''}`}
                    style={[st.cell, isSel && st.cellSel]}
                  >
                    <T v="smS" color={isSel ? C.goldInk : isToday ? C.gold300 : inMonth ? C.text1 : C.text4}>{new Date(t).getDate()}</T>
                    {d ? (
                      <View style={st.dots}>
                        {d.overdue ? <View style={[st.dot, { backgroundColor: isSel ? C.goldInk : C.bad }]} /> : null}
                        {d.meeting ? <View style={[st.dot, { backgroundColor: isSel ? C.goldInk : C.white }]} /> : null}
                        <T v="xs" color={isSel ? C.goldInk : C.text3} style={{ fontSize: 10 }}>{d.total}</T>
                      </View>
                    ) : null}
                  </Press>
                );
              })}
            </View>
          )}
          <View style={st.legend}>
            <View style={st.legItem}><View style={[st.dot, { backgroundColor: C.bad }]} /><T v="xs">Has overdue</T></View>
            <View style={st.legItem}><View style={[st.dot, { backgroundColor: C.white }]} /><T v="xs">Has a meeting</T></View>
            <T v="xs">Number: follow-ups that day</T>
          </View>
        </Panel>

        <Panel title={relDay(selected)} sub={sel ? `${plural(sel.total, 'follow-up')}${sel.meeting ? `, ${plural(sel.meeting, 'meeting')}` : ''}` : undefined} flush>
          {!sel ? <EmptyState compact kind="empty" title="Nothing booked" body="Follow-ups scheduled for this day appear here." /> : sel.items.map((f) => {
            const late = f.status === 'scheduled' && f.dueAt < now;
            const [label, color] = late ? ['Overdue', C.bad] : STATE[f.status] || STATE.scheduled;
            return (
              <ListRow key={f.id} onPress={() => showLead(f.leadId)} chevron
                left={<View style={st.time}><T v="smS" color={C.gold200}>{time(f.dueAt)}</T></View>}
                title={f.leadName}
                meta={(
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: S[2], marginTop: 2 }}>
                    <Icon name={FOLLOWUP_TYPE[f.type].icon} size={14} color={C.text3} />
                    <T v="xs">{FOLLOWUP_TYPE[f.type].label}{f.ownerName && owner !== 'me' ? `, ${f.ownerName}` : ''}</T>
                    {multiClient ? <ClientBadge code={f.clientCode} /> : null}
                    <T v="xs" color={color}>{label}</T>
                  </View>
                )}
              />
            );
          })}
          {sel && sel.total > sel.items.length ? <T v="xs" style={{ padding: S[4] }}>Showing {num(sel.items.length)} of {num(sel.total)}.</T> : null}
        </Panel>
      </Columns>
    </Screen>
  );
}

const st = StyleSheet.create({
  monthRow: { flexDirection: 'row', alignItems: 'center', marginBottom: S[2] },
  week: { flexDirection: 'row', marginBottom: S[1] },
  wd: { flex: 1, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: R.sm, overflow: 'hidden' },
  cellSel: { backgroundColor: C.gold400 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 12 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: S[3], marginTop: S[3] },
  legItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  time: { minWidth: 70, paddingVertical: 6, borderRadius: R.xs, backgroundColor: C.goldA12, alignItems: 'center' },
});
