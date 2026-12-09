import React, { useEffect, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSession } from '../../src/lib/session';
import { useQuery } from '../../src/lib/query';
import { api, afterWrite, key } from '../../src/data/api';
import { ROLES, assignableRoles } from '../../src/config/roles';
import { SLA_FIRST_RESPONSE_MIN } from '../../src/config/vocabulary';
import { C, R, S } from '../../src/theme/tokens';
import { T } from '../../src/ui/Text';
import { Icon } from '../../src/ui/Icon';
import { Screen } from '../../src/ui/Screen';
import { AvailTag, Avatar, Button, Chip, ChoiceChips, Field, Grid, IconButton, Kpi, ListRow } from '../../src/ui/primitives';
import { Denied, EmptyState, ErrorState, SkeletonRows } from '../../src/ui/States';
import { closeSheet, confirmSheet, openMenu, openSheet } from '../../src/ui/Sheet';
import { toast, toastError } from '../../src/ui/Toast';
import { changeAvailability } from '../../src/flows/leadActions';
import { showFollowups, showLeads } from '../../src/lib/links';
import { haptic } from '../../src/lib/prefs';
import { duration, num, pct } from '../../src/lib/format';

export default function Team() {
  const { can, branches, clients } = useSession();
  const [text, setText] = useState('');
  const [qs, setQs] = useState('');
  const [branch, setBranch] = useState(null);
  const [availFilter, setAvailFilter] = useState(null);
  useEffect(() => { const t = setTimeout(() => setQs(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const params = { q: qs || undefined, branch: branch || undefined };
  const q = useQuery(key('team', params), () => api.team(params), { enabled: can('staff.view') });
  if (!can('staff.view')) return <Screen back title="Team"><Denied /></Screen>;
  const multiClient = clients.length > 1;
  const bName = (id) => { const b = branches.find((x) => x.id === id); return b ? (multiClient ? `${clients.find((c) => c.id === b.clientId)?.code} ${b.city}` : b.city) : 'All branches'; };
  const isCaller = (p) => p.role === 'telecaller' || p.role === 'head_telecaller';
  const callers = (q.data || []).filter(isCaller);
  const avail = (v) => callers.filter((p) => p.availability === v).length;
  const people = availFilter ? callers.filter((p) => p.availability === availFilter) : q.data;
  const toggleAvail = (v) => setAvailFilter((x) => (x === v ? null : v));

  const header = (
    <View style={{ gap: S[3] }}>
      <Field value={text} onChangeText={setText} placeholder="Search name or role" style={{ gap: 0 }} inputStyle={{ paddingVertical: 9 }} accessibilityLabel="Search the team"
        right={<Icon name="search" size={18} color={C.text3} />} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S[2] }}>
        {branches.length > 1 ? <Chip icon="pin" label={bName(branch)} active={!!branch} onPress={() => openMenu({
          title: 'Branch', value: branch || '', options: [{ value: '', label: 'All branches' }, ...branches.map((b) => ({ value: b.id, label: bName(b.id) }))], onPick: (v) => setBranch(v || null),
        })} /> : null}
        {q.data ? (
          <>
            <Chip label="Available" count={avail('available')} active={availFilter === 'available'} onPress={() => toggleAvail('available')} />
            <Chip label="On a break" count={avail('break')} active={availFilter === 'break'} onPress={() => toggleAvail('break')} />
            <Chip label="Offline" count={avail('offline')} active={availFilter === 'offline'} onPress={() => toggleAvail('offline')} />
          </>
        ) : null}
      </ScrollView>
    </View>
  );

  return (
    <Screen
      back title="Team" scroll={false} headerBelow={header}
      sub={q.data ? `${num(q.data.length)} people, ${num(avail('available'))} callers taking leads` : 'Loading…'}
      right={can('staff.manage') ? <IconButton icon="userPlus" label="Add a team member" onPress={() => openSheet(<StaffForm />, { title: 'Add a team member' })} /> : null}
    >
      {q.data === undefined ? (q.error ? <ErrorState error={q.error} onRetry={q.retry} /> : <View style={{ paddingHorizontal: S[4] }}><SkeletonRows /></View>) : (
        <FlatList
          data={people} keyExtractor={(p) => p.id} initialNumToRender={14}
          refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refetch} tintColor={C.gold400} colors={[C.gold400]} progressBackgroundColor={C.ink3} />}
          contentContainerStyle={{ paddingBottom: S[8] }}
          ListEmptyComponent={availFilter
            ? <EmptyState kind="empty" title="No callers here" body="Nobody in this view has that availability right now." />
            : <EmptyState kind="search" title="Nobody matches" body="Try another name or branch." />}
          renderItem={({ item: p }) => (
            <ListRow
              style={st.row} onPress={() => openSheet(<Person p={p} />, { title: p.name, sub: `${ROLES[p.role].label}, ${p.branchName}` })}
              left={<Avatar name={p.name} size={42} />}
              title={p.name}
              sub={`${ROLES[p.role].label}, ${p.branchName}`}
              meta={['telecaller', 'head_telecaller'].includes(p.role) ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: S[2], marginTop: 4, flexWrap: 'wrap' }}>
                  <AvailTag value={p.availability} onPress={p.canSetAvailability ? () => changeAvailability(p) : undefined} />
                  <T v="xs">{num(p.open)} open</T>
                  {p.overdue ? <T v="xs" color={C.bad}>{num(p.overdue)} overdue</T> : null}
                </View>
              ) : null}
              right={<Icon name="chevRight" size={18} color={C.text4} />}
              accessibilityLabel={`${p.name}, ${ROLES[p.role].label}, ${p.branchName}${p.availability ? `, ${p.availability}` : ''}, ${p.open} open leads${p.overdue ? `, ${p.overdue} overdue follow-ups` : ''}`}
            />
          )}
        />
      )}
    </Screen>
  );
}

function Person({ p }) {
  const caller = ['telecaller', 'head_telecaller'].includes(p.role);
  const deactivate = async () => {
    try {
      const impact = await api.impactOfDeactivation(p.id);
      confirmSheet({
        title: `Deactivate ${p.name}?`,
        body: `${p.name} won’t be able to sign in or receive leads. ${impact.open ? `Their ${num(impact.open)} open leads move to the branch queue` : 'They have no open leads'}${impact.followups ? ` and ${num(impact.followups)} scheduled follow-ups go to ${impact.head || 'the head telecaller'}` : ''}. Their history stays on every lead.`,
        confirmLabel: 'Deactivate',
        onConfirm: async () => {
          try {
            const res = await api.deactivateStaff(p.id);
            haptic.success(); afterWrite();
            toast(`${p.name} deactivated`, { detail: res.moved ? `${num(res.moved)} open leads are waiting in the branch queue.` : undefined, action: res.moved ? { label: 'Assign them', fn: () => showLeads({ owner: 'unassigned', open: '1' }, 'No owner yet') } : undefined });
            return true;
          } catch (e) { toastError(e); return false; }
        },
      });
    } catch (e) { toastError(e); }
  };
  return (
    <>
      <Grid cols={2}>
        <Kpi label="Open leads" value={num(p.open)} foot={`${num(p.todayNew)} new today`} onPress={() => { closeSheet(); showLeads({ owner: p.id, open: '1', sort: 'followup' }, `${p.name}’s open leads`); }} />
        <Kpi label="Overdue follow-ups" value={num(p.overdue)} foot={`${num(p.dueToday)} more due today`} tone={p.overdue ? 'bad' : undefined} onPress={() => { closeSheet(); showFollowups({ bucket: 'overdue', owner: p.id }, `${p.name}: overdue`); }} />
        <Kpi label="Converted, 30 days" value={p.rate == null ? '—' : pct(p.rate)} foot={`${num(p.converted)} of ${num(p.created)} leads`} onPress={() => { closeSheet(); showLeads({ owner: p.id, status: 'converted', created: '30d' }, `${p.name}’s conversions`); }} />
        <Kpi label="Median first call" value={duration(p.response)} foot={`Target ${SLA_FIRST_RESPONSE_MIN}m`} tone={p.response == null ? undefined : p.response <= SLA_FIRST_RESPONSE_MIN ? 'ok' : 'warn'} />
      </Grid>
      {caller ? (
        <View style={st.availRow}>
          <T v="strong" style={{ flex: 1 }}>Availability</T>
          <AvailTag value={p.availability} />
          {p.canSetAvailability ? <Button size="sm" variant="secondary" label="Change" onPress={() => changeAvailability(p)} /> : null}
        </View>
      ) : null}
      <T v="sm">{p.email}</T>
      {p.canManage ? (
        <View style={{ flexDirection: 'row', gap: S[2] }}>
          <Button variant="secondary" icon="edit" label="Edit" onPress={() => openSheet(<StaffForm p={p} />, { title: `Edit ${p.name}` })} style={{ flex: 1 }} />
          <Button variant="danger" label="Deactivate" onPress={deactivate} style={{ flex: 1 }} />
        </View>
      ) : null}
    </>
  );
}

const NEEDS_BRANCH = ['manager', 'head_telecaller', 'telecaller'];
const NEEDS_CLIENT = ['owner', 'area_manager', 'viewer'];

function StaffForm({ p }) {
  const { user, branches, clients } = useSession();
  const roles = assignableRoles(user);
  const [f, setF] = useState({ name: p?.name || '', email: p?.email || '', role: p?.role || (roles.includes('telecaller') ? 'telecaller' : roles[0]), branchId: p?.branchId || (branches.length === 1 ? branches[0].id : null), clientId: p?.clientId || (clients.length === 1 ? clients[0].id : null) });
  const [errors, setErrors] = useState({});
  const set = (k) => (v) => { setF((x) => ({ ...x, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };
  const multiClient = clients.length > 1;
  const save = async () => {
    try {
      const res = await api.saveStaff({ ...f, id: p?.id, branchId: NEEDS_BRANCH.includes(f.role) ? f.branchId : null });
      haptic.success(); afterWrite('team', 'people', 'dash');
      closeSheet();
      toast(p ? `${res.name} updated` : `${res.name} added to the team`, { detail: p ? undefined : 'They start as offline, so no leads are routed to them until they set themselves available.' });
    } catch (e) {
      haptic.error();
      if (e.code === 'validation' && e.fields) setErrors(e.fields); else toastError(e);
    }
  };
  return (
    <>
      <Field label="Full name" value={f.name} onChangeText={set('name')} error={errors.name} autoCapitalize="words" />
      <Field label="Work email" value={f.email} onChangeText={set('email')} error={errors.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
      <ChoiceChips label="Role" value={f.role} onChange={set('role')} error={errors.role} options={roles.map((r) => ({ value: r, label: ROLES[r].label }))} />
      {f.role ? <T v="sm">{ROLES[f.role].blurb}</T> : null}
      {NEEDS_BRANCH.includes(f.role) ? (
        <ChoiceChips label="Branch" value={f.branchId} onChange={set('branchId')} error={errors.branchId}
          options={branches.map((b) => ({ value: b.id, label: multiClient ? `${clients.find((c) => c.id === b.clientId)?.code} ${b.city}` : b.city }))} />
      ) : null}
      {NEEDS_CLIENT.includes(f.role) && multiClient ? (
        <ChoiceChips label="Client" value={f.clientId} onChange={set('clientId')} error={errors.clientId} options={clients.map((c) => ({ value: c.id, label: c.name }))} />
      ) : null}
      <View style={{ flexDirection: 'row', gap: S[3] }}>
        <Button variant="secondary" label="Cancel" onPress={closeSheet} style={{ flex: 1 }} />
        <Button label={p ? 'Save changes' : 'Add to team'} onPress={save} style={{ flex: 1.5 }} />
      </View>
    </>
  );
}

const st = StyleSheet.create({
  row: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line1 },
  availRow: { flexDirection: 'row', alignItems: 'center', gap: S[2], padding: S[3], borderRadius: R.sm, backgroundColor: C.ink1 },
});
