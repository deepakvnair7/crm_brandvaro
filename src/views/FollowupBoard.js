// Follow-up workboard: overdue, today, upcoming and recently done, with owner and type filters.
import React, { useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { api, key } from '../data/api';
import { useQuery } from '../lib/query';
import { useSession } from '../lib/session';
import { C, R, S } from '../theme/tokens';
import { T } from '../ui/Text';
import { Icon } from '../ui/Icon';
import { Screen } from '../ui/Screen';
import { Button, Chip, ClientBadge, Press, Segmented, StatusPill } from '../ui/primitives';
import { EmptyState, ErrorState, SkeletonRows } from '../ui/States';
import { openMenu } from '../ui/Sheet';
import { completeFollowup, rescheduleFollowup } from '../flows/leadActions';
import { showLead } from '../lib/links';
import { FOLLOWUP_TYPE, FOLLOWUP_TYPES } from '../config/vocabulary';
import { ROLES } from '../config/roles';
import { duration, num, relDay, time } from '../lib/format';

const EMPTY = {
  overdue: { kind: 'done', title: 'Nothing overdue', body: 'Every follow-up is on time.' },
  today: { kind: 'done', title: 'Nothing else due today', body: 'Follow-ups booked for today show up here.' },
  upcoming: { kind: 'empty', title: 'Nothing scheduled ahead', body: 'Book follow-ups from a lead’s page or after a call.' },
  done: { kind: 'empty', title: 'Nothing completed this week', body: 'Completed and missed follow-ups from the last 7 days appear here.' },
};

export function FollowupBoard({ initial = {}, title = 'Follow-ups', large, back }) {
  const { user, can, clients } = useSession();
  const [bucket, setBucket] = useState(initial.bucket || 'today');
  const [owner, setOwner] = useState(initial.owner || null);
  const [type, setType] = useState(initial.type || null);
  const params = { bucket, owner: owner || undefined, type: type || undefined };
  const q = useQuery(key('fups', params), () => api.followups(params));
  const people = useQuery(key('people', { for: 'filter' }), () => api.people(), { enabled: user.role !== 'telecaller', staleTime: 120_000 });
  const counts = q.data?.counts;
  const manage = can('followup.manage');
  const multiClient = clients.length > 1;
  const ownerLabel = owner === 'me' ? 'Mine' : owner ? people.data?.find((p) => p.id === owner)?.name || 'One person' : 'Everyone';

  const pickOwner = () => openMenu({
    title: 'Whose follow-ups', value: owner || '',
    options: [{ value: '', label: 'Everyone' }, { value: 'me', label: 'Mine' },
      ...(people.data || []).filter((p) => p.role === 'telecaller' || p.role === 'head_telecaller').map((p) => ({ value: p.id, label: p.name, hint: ROLES[p.role].label }))],
    onPick: (v) => setOwner(v || null),
  });
  const pickType = () => openMenu({
    title: 'Type', value: type || '',
    options: [{ value: '', label: 'All types' }, ...FOLLOWUP_TYPES.map((t) => ({ value: t.key, label: t.label, icon: t.icon }))],
    onPick: (v) => setType(v || null),
  });

  const rowMenu = (f) => openMenu({
    title: f.lead.name,
    options: [
      { value: 'open', label: 'Open lead', icon: 'user' },
      manage && f.status === 'scheduled' ? { value: 'done', label: 'Mark done', icon: 'check' } : null,
      manage && f.status === 'scheduled' ? { value: 'move', label: 'Move or cancel', icon: 'calendar' } : null,
    ].filter(Boolean),
    onPick: (v) => (v === 'open' ? showLead(f.lead.id) : v === 'done' ? completeFollowup(f, f.lead) : rescheduleFollowup(f, f.lead.name)),
  });

  const header = (
    <View style={{ gap: S[3] }}>
      <Segmented
        value={bucket} onChange={setBucket}
        options={[
          { value: 'overdue', label: 'Overdue', count: counts?.overdue, alert: true },
          { value: 'today', label: 'Today', count: counts?.today },
          { value: 'upcoming', label: 'Later', count: counts?.upcoming },
          { value: 'done', label: 'Done', count: counts?.done },
        ]}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S[2] }}>
        {user.role !== 'telecaller' ? <Chip icon="users" label={ownerLabel} active={!!owner} onPress={pickOwner} /> : null}
        <Chip icon="filter" label={type ? FOLLOWUP_TYPE[type].label : 'All types'} active={!!type} onPress={pickType} />
      </ScrollView>
    </View>
  );

  const now = Date.now();
  const renderItem = ({ item: f }) => {
    const late = f.status === 'scheduled' && f.dueAt < now;
    const doneish = f.status !== 'scheduled';
    const lead = f.lead;
    return (
      <Press onPress={() => showLead(lead.id)} onLongPress={() => rowMenu(f)} delayLongPress={300} accessibilityRole="button"
        accessibilityLabel={`${FOLLOWUP_TYPE[f.type].label} with ${lead.name}, ${late ? `overdue by ${duration((now - f.dueAt) / 6e4)}` : `${relDay(f.dueAt)} at ${time(f.dueAt)}`}${f.note ? `. ${f.note}` : ''}`}
        accessibilityHint="Opens the lead. Long press for more actions."
        style={st.row}
      >
        <View style={[st.when, late && { backgroundColor: C.badA }, doneish && { backgroundColor: C.ink3 }]}>
          <T v="smS" color={late ? C.bad : doneish ? C.text3 : C.gold200}>{late ? duration((now - f.dueAt) / 6e4) : time(f.dueAt)}</T>
          <T v="xs" color={late ? C.bad : C.text3}>{late ? 'late' : relDay(f.dueAt)}</T>
        </View>
        <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
          <View style={st.line}>
            <Icon name={FOLLOWUP_TYPE[f.type].icon} size={15} color={C.text3} />
            <T v="strong" numberOfLines={1} style={{ flex: 1 }}>{lead.name}</T>
          </View>
          <View style={st.line}>
            <StatusPill status={lead.status} />
            {multiClient ? <ClientBadge code={lead.clientCode} name={lead.clientName} /> : null}
            <T v="xs" numberOfLines={1} style={{ flex: 1 }}>{lead.branchName}{f.ownerName && owner !== 'me' && user.role !== 'telecaller' ? `, ${f.ownerName}` : ''}</T>
          </View>
          {f.outcome || f.note ? <T v="sm" numberOfLines={1}>{doneish ? (f.status === 'missed' ? 'Missed' : f.outcome) : f.note}</T> : null}
        </View>
        {manage && !doneish ? (
          <Button size="sm" variant="quiet" label="Done" onPress={() => completeFollowup(f, lead)} accessibilityLabel={`Mark ${FOLLOWUP_TYPE[f.type].label.toLowerCase()} with ${lead.name} done`} />
        ) : null}
      </Press>
    );
  };

  let body;
  if (q.data === undefined) body = q.error ? <ErrorState error={q.error} onRetry={q.retry} /> : <View style={{ paddingHorizontal: S[4] }}><SkeletonRows rows={7} /></View>;
  else body = (
    <FlatList
      data={q.data.rows} keyExtractor={(f) => f.id} renderItem={renderItem}
      initialNumToRender={12} windowSize={9} removeClippedSubviews
      refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refetch} tintColor={C.gold400} colors={[C.gold400]} progressBackgroundColor={C.ink3} />}
      ListEmptyComponent={<EmptyState {...EMPTY[bucket]} />}
      ListFooterComponent={q.data.total > q.data.rows.length ? (
        <T v="xs" style={{ textAlign: 'center', padding: S[5] }}>Showing the first {num(q.data.rows.length)} of {num(q.data.total)}. Filter by person or type to narrow it down.</T>
      ) : null}
      contentContainerStyle={{ paddingBottom: S[8] }}
    />
  );

  return (
    <Screen
      title={title} large={large} back={back} scroll={false} headerBelow={header}
      sub={counts ? `${num(counts.overdue)} overdue, ${num(counts.today)} still due today` : 'Loading…'}
    >
      {body}
    </Screen>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: S[3], paddingHorizontal: S[4], paddingVertical: S[3], borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line1, overflow: 'hidden' },
  when: { width: 74, paddingVertical: S[2], borderRadius: R.sm, backgroundColor: C.goldA12, alignItems: 'center', gap: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: S[2] },
});
