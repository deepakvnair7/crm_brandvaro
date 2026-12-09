// The lead inbox: search, filters with live counts, paginated virtualized list,
// long-press bulk selection (assign / status with Undo) and CSV export.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, PixelRatio, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { api, afterWrite, key } from '../data/api';
import { fetchQuery, peek, useQuery, watch } from '../lib/query';
import { useSession } from '../lib/session';
import { haptic } from '../lib/prefs';
import { C, R, S } from '../theme/tokens';
import { T } from '../ui/Text';
import { Icon } from '../ui/Icon';
import { Screen } from '../ui/Screen';
import { Avatar, Chip, ClientBadge, Field, IconButton, Press, StatusPill, TempTag, Button } from '../ui/primitives';
import { EmptyState, ErrorState, SkeletonRows } from '../ui/States';
import { confirmSheet, openMenu } from '../ui/Sheet';
import { toast, toastError } from '../ui/Toast';
import { assignLeads, newLead } from '../flows/leadActions';
import { showLead } from '../lib/links';
import { shareCSV, stamp, toCSV } from '../lib/csv';
import { SOURCES, SOURCE, STATUSES, STATUS, TEMPERATURE } from '../config/vocabulary';
import { ROLES } from '../config/roles';
import { ago, dateTime, duration, num, plural, relDay, time } from '../lib/format';

const PAGE = 100;
const SORTS = [
  { value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' },
  { value: 'score', label: 'Highest score' }, { value: 'activity', label: 'Recent activity' },
  { value: 'followup', label: 'Next follow-up' }, { value: 'value', label: 'Deal value' }, { value: 'name', label: 'Name, A to Z' },
];
const CREATED = [{ value: 'today', label: 'Today' }, { value: '7d', label: 'Last 7 days' }, { value: '30d', label: 'Last 30 days' }, { value: '90d', label: 'Last 90 days' }];
const CHANGED = { today: 'today', '7d': 'in 7 days', '30d': 'in 30 days', '90d': 'in 90 days' };
// One-tap work queues. Each is an exact server filter.
const FLAGS = [
  { k: 'untouched', v: '1', label: 'Waiting for a first call', hint: 'New, past the 15-minute target' },
  { k: 'followup', v: 'overdue', label: 'Follow-up overdue' },
  { k: 'followup', v: 'today', label: 'Follow-up due today' },
  { k: 'followup', v: 'none', label: 'No next step booked', hint: 'Open, contacted, nothing scheduled' },
  { k: 'sla', v: 'breached', label: 'Missed the call target' },
  { k: 'stale', v: '72', label: 'Gone quiet, 3+ days' },
  { k: 'stale', v: '120', label: 'Gone quiet, 5+ days' },
  { k: 'reached', v: '0', label: 'Never reached' },
  { k: 'reached', v: '1', label: 'Reached at least once' },
  { k: 'open', v: '1', label: 'Open leads only' },
];
const FLAG_KEYS = ['untouched', 'followup', 'sla', 'stale', 'reached', 'open'];

const fontScale = PixelRatio.getFontScale();
const ROW_H = 94;
const FIXED = fontScale <= 1.15;

export function LeadBrowser({ initial = {}, title = 'Leads', large, back }) {
  const { user, can, branches, clients } = useSession();
  const [filters, setFilters] = useState(() => ({ sort: 'newest', ...initial }));
  const [text, setText] = useState(initial.q || '');
  const [qs, setQs] = useState(initial.q || '');
  const [st8, setSt8] = useState({ rows: [], total: 0, statusCounts: {}, loading: true, refreshing: false, error: null, more: false });
  const [sel, setSel] = useState(null);
  const f = useMemo(() => { const x = { ...filters, q: qs || undefined }; delete x.title; return x; }, [filters, qs]);
  const qkey = key('leads', f);
  const ref = useRef({ f, qkey, rows: [] });
  ref.current.f = f; ref.current.qkey = qkey; ref.current.rows = st8.rows;
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const canBulk = can('lead.bulk') || can('lead.assign');
  const multiClient = clients.length > 1;
  const people = useQuery(key('people', { for: 'filter' }), () => api.people(), { enabled: user.role !== 'telecaller', staleTime: 120_000 });

  useEffect(() => { const t = setTimeout(() => setQs(text.trim()), 300); return () => clearTimeout(t); }, [text]);

  const loadFirst = useCallback(async (mode = 'first') => {
    const k = ref.current.qkey, ff = ref.current.f;
    const cached = peek(k);
    if (mode === 'first') setSt8((s) => (cached ? { ...s, ...cached, rows: cached.rows, loading: false, error: null } : { ...s, rows: [], loading: true, error: null }));
    if (mode === 'refresh') setSt8((s) => ({ ...s, refreshing: true }));
    try {
      let res;
      const loaded = ref.current.rows.length;
      if (mode === 'silent' && loaded > PAGE) res = await api.leads(ff, { offset: 0, limit: Math.min(loaded, 600) });
      else res = await fetchQuery(k, () => api.leads(ff, { offset: 0, limit: PAGE }), { force: mode !== 'first' });
      if (!alive.current || ref.current.qkey !== k) return;
      setSt8({ rows: res.rows, total: res.total, statusCounts: res.statusCounts, loading: false, refreshing: false, error: null, more: false });
    } catch (error) {
      if (!alive.current || ref.current.qkey !== k) return;
      setSt8((s) => (mode === 'silent' && s.rows.length ? s : { ...s, loading: false, refreshing: false, error }));
      if (mode === 'refresh') toastError(error);
    }
  }, []);

  useEffect(() => {
    loadFirst('first');
    return watch(qkey, () => loadFirst('silent'));
  }, [qkey, loadFirst]);

  const loadMore = async () => {
    const s = st8;
    if (s.more || s.loading || s.rows.length >= s.total) return;
    const k = qkey;
    setSt8((x) => ({ ...x, more: true }));
    try {
      const res = await api.leads(f, { offset: s.rows.length, limit: PAGE });
      if (!alive.current || ref.current.qkey !== k) return;
      setSt8((x) => {
        const seen = new Set(x.rows.map((r) => r.id));
        return { ...x, rows: [...x.rows, ...res.rows.filter((r) => !seen.has(r.id))], total: res.total, more: false };
      });
    } catch (e) {
      if (alive.current) setSt8((x) => ({ ...x, more: false }));
      toastError(e);
    }
  };

  const setF = (patch) => { haptic.tap(); setSel(null); setFilters((x) => { const n = { ...x, ...patch }; Object.keys(n).forEach((k) => (n[k] == null || n[k] === '') && delete n[k]); return n; }); };
  const active = Object.keys(f).filter((k) => !['sort', 'q', 'status'].includes(k)).length > 0 || !!f.status || !!f.q;
  const clearAll = () => { setText(''); setQs(''); setF(Object.fromEntries(Object.keys(filters).filter((k) => k !== 'sort').map((k) => [k, null]))); };

  // ---------------- selection
  const toggle = (id) => setSel((s) => {
    const n = new Set(s || []);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n.size ? n : null;
  });
  const bulkStatus = () => {
    const ids = [...sel];
    openMenu({
      title: `Move ${plural(ids.length, 'lead')} to`,
      options: STATUSES.map((s) => ({ value: s.key, label: s.label, swatch: s.color, disabled: s.key === 'lost', hint: s.key === 'lost' ? 'Mark leads lost one at a time so each gets a reason.' : s.hint })),
      onPick: async (status) => {
        try {
          const res = await api.bulkStatus(ids, status);
          haptic.success(); afterWrite(); setSel(null);
          toast(`${plural(res.count, 'lead')} moved to ${STATUS[status].label}`, {
            action: { label: 'Undo', fn: async () => { try { await api.restoreStatuses(res.prev); afterWrite(); toast('Bulk change undone', { type: 'info' }); } catch (e) { toastError(e); } } },
          });
        } catch (e) { haptic.error(); toastError(e); }
      },
    });
  };

  // ---------------- export
  const exportCsv = () => confirmSheet({
    title: 'Export these leads',
    body: `${plural(Math.min(st8.total, 20000), 'lead')} matching the current filters will be saved as a CSV file you can share.${can('pii.view') ? ' The file includes phone numbers and emails: share it only with people allowed to see them.' : ' Contact details stay masked for your role.'}`,
    confirmLabel: 'Export CSV', tone: 'primary',
    onConfirm: async () => {
      try {
        const rows = await api.exportLeads(f);
        const head = ['Lead ID', 'Name', 'Phone', 'Email', 'Client', 'Branch', 'Source', 'Campaign', 'Status', 'Owner', 'Score', 'Created', 'Last activity', 'Next follow-up', 'Deal value', 'Lost reason'];
        const body = rows.map((l) => [l.id, l.name, l.phone, l.email, l.clientName, l.branchName, SOURCE[l.source]?.label || l.source, l.campaignName || '', STATUS[l.status]?.label, l.ownerName || 'Unassigned', l.score, dateTime(l.createdAt), dateTime(l.lastActivityAt), l.nextFollowUpAt ? dateTime(l.nextFollowUpAt) : '', l.value, l.lostReason || '']);
        await shareCSV(`brandvaro-leads-${stamp()}.csv`, toCSV(head, body));
        toast(`${plural(rows.length, 'lead')} exported`);
        return true;
      } catch (e) { toastError(e); return false; }
    },
  });

  // ---------------- filter menus
  const ownerName = (id) => (id === 'me' ? 'Me' : id === 'unassigned' ? 'Unassigned' : people.data?.find((p) => p.id === id)?.name || 'One person');
  const menus = {
    sort: () => openMenu({ title: 'Sort by', value: filters.sort, options: SORTS, onPick: (v) => setF({ sort: v }) }),
    source: () => openMenu({ title: 'Source', value: filters.source || '', options: [{ value: '', label: 'Any source' }, ...SOURCES.map((s) => ({ value: s.key, label: s.label }))], onPick: (v) => setF({ source: v }) }),
    temp: () => openMenu({ title: 'Temperature', sub: 'Based on the lead score.', value: filters.temp || '', options: [{ value: '', label: 'Any' }, ...Object.entries(TEMPERATURE).map(([k, t]) => ({ value: k, label: t.label, hint: `Score ${t.min}+`, icon: 'flame', iconColor: t.color }))], onPick: (v) => setF({ temp: v }) }),
    created: () => openMenu({ title: 'Arrived', value: filters.created || '', options: [{ value: '', label: 'Any time' }, ...CREATED], onPick: (v) => setF({ created: v }) }),
    branch: () => openMenu({ title: 'Branch', value: filters.branch || '', options: [{ value: '', label: 'All branches' }, ...branches.map((b) => ({ value: b.id, label: multiClient ? `${clients.find((c) => c.id === b.clientId)?.code} ${b.city}` : b.city }))], onPick: (v) => setF({ branch: v }) }),
    owner: () => openMenu({
      title: 'Owner', value: filters.owner || '',
      options: [{ value: '', label: 'Anyone' }, { value: 'unassigned', label: 'Unassigned', icon: 'inbox' },
        ...(people.data || []).filter((p) => p.role === 'telecaller' || p.role === 'head_telecaller').map((p) => ({ value: p.id, label: p.name, hint: ROLES[p.role].label }))],
      onPick: (v) => setF({ owner: v }),
    }),
    more: () => openMenu({
      title: 'Work queues', sub: 'Each one is an exact list you can work through.',
      value: FLAG_KEYS.map((k) => (filters[k] ? `${k}=${filters[k]}` : null)).filter(Boolean),
      options: FLAGS.map((x) => ({ value: `${x.k}=${x.v}`, label: x.label, hint: x.hint })),
      onPick: (v) => { const [k, val] = v.split('='); setF({ [k]: filters[k] === val ? null : val }); },
    }),
  };

  const flagChips = FLAG_KEYS.filter((k) => filters[k]).map((k) => {
    const x = FLAGS.find((y) => y.k === k && y.v === String(filters[k]));
    return { k, label: x ? x.label : `${k}: ${filters[k]}` };
  });
  const extraChips = [
    filters.client ? { k: 'client', label: clients.find((c) => c.id === filters.client)?.name || 'One client' } : null,
    filters.changed ? { k: 'changed', label: `Status changed ${CHANGED[filters.changed] || filters.changed}` } : null,
    filters.campaign ? { k: 'campaign', label: 'One campaign' } : null,
    filters.tag ? { k: 'tag', label: `Tag: ${filters.tag}` } : null,
    filters.lostReason ? { k: 'lostReason', label: `Lost: ${filters.lostReason}` } : null,
    filters.status && filters.status.includes(',') ? { k: 'status', label: `${filters.status.split(',').length} statuses` } : null,
  ].filter(Boolean);

  const statusTotal = Object.values(st8.statusCounts).reduce((a, b) => a + b, 0);
  const singleStatus = filters.status && !filters.status.includes(',') ? filters.status : null;

  const header = (
    <View style={{ gap: S[3] }}>
      <Field
        value={text} onChangeText={setText} placeholder="Search name, lead ID or phone" autoCorrect={false} returnKeyType="search"
        accessibilityLabel="Search leads" style={{ gap: 0 }} inputStyle={{ paddingVertical: 9 }}
        right={text ? <IconButton icon="x" label="Clear search" size={18} onPress={() => { setText(''); setQs(''); }} /> : <Icon name="search" size={18} color={C.text3} />}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips} keyboardShouldPersistTaps="handled">
        <Chip icon="sort" label={SORTS.find((s) => s.value === filters.sort)?.label || 'Sort'} onPress={menus.sort} />
        <Chip icon="filter" label={flagChips.length ? `Queues ${flagChips.length}` : 'Queues'} active={!!flagChips.length} onPress={menus.more} />
        {user.role !== 'telecaller' ? <Chip label={filters.owner ? ownerName(filters.owner) : 'Owner'} active={!!filters.owner} onPress={menus.owner} /> : null}
        <Chip label={filters.source ? SOURCE[filters.source]?.label : 'Source'} active={!!filters.source} onPress={menus.source} />
        <Chip label={filters.created ? CREATED.find((c) => c.value === filters.created)?.label : 'Arrived'} active={!!filters.created} onPress={menus.created} />
        <Chip label={filters.temp ? TEMPERATURE[filters.temp]?.label : 'Temperature'} active={!!filters.temp} onPress={menus.temp} />
        {branches.length > 1 ? <Chip label={filters.branch ? branches.find((b) => b.id === filters.branch)?.city : 'Branch'} active={!!filters.branch} onPress={menus.branch} /> : null}
      </ScrollView>
      {flagChips.length || extraChips.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips}>
          {[...flagChips, ...extraChips].map((c) => <Chip key={c.k} label={c.label} active onClear={() => setF({ [c.k]: null })} />)}
          <Chip label="Clear all" onPress={clearAll} />
        </ScrollView>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips}>
        <Chip label="All" count={statusTotal} active={!filters.status} onPress={() => setF({ status: null })} />
        {STATUSES.filter((s) => st8.statusCounts[s.key] || singleStatus === s.key).map((s) => (
          <Chip key={s.key} label={s.label} count={st8.statusCounts[s.key] || 0} active={singleStatus === s.key} onPress={() => setF({ status: singleStatus === s.key ? null : s.key })} />
        ))}
      </ScrollView>
    </View>
  );

  const renderItem = useCallback(({ item }) => (
    <LeadRow
      l={item} multiClient={multiClient} showOwner={user.role !== 'telecaller'}
      selecting={!!sel} selected={!!sel && sel.has(item.id)}
      onPress={sel ? () => toggle(item.id) : () => showLead(item.id)}
      onLongPress={canBulk ? () => { haptic.tap(); toggle(item.id); } : undefined}
    />
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [sel, multiClient, canBulk]);

  let body;
  if (st8.loading && !st8.rows.length) body = <View style={st.pad}><SkeletonRows rows={8} /></View>;
  else if (st8.error && !st8.rows.length) body = <ErrorState error={st8.error} onRetry={() => loadFirst('first')} />;
  else body = (
    <FlatList
      data={st8.rows}
      keyExtractor={(l) => l.id}
      renderItem={renderItem}
      getItemLayout={FIXED ? (_, i) => ({ length: ROW_H, offset: ROW_H * i, index: i }) : undefined}
      initialNumToRender={12} maxToRenderPerBatch={16} windowSize={9} removeClippedSubviews
      onEndReached={loadMore} onEndReachedThreshold={0.6}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl refreshing={st8.refreshing} onRefresh={() => loadFirst('refresh')} tintColor={C.gold400} colors={[C.gold400]} progressBackgroundColor={C.ink3} />}
      contentContainerStyle={{ paddingBottom: 120 }}
      ListEmptyComponent={active ? (
        <EmptyState kind="search" title="No leads match" body="Try removing a filter or searching for something else." secondary={{ label: 'Clear filters', onPress: clearAll }} />
      ) : (
        <EmptyState kind="empty" title="No leads yet" body="New leads from your connected sources appear here as they arrive." action={can('lead.create') ? { label: 'Add a lead', icon: 'plus', onPress: newLead } : null} />
      )}
      ListFooterComponent={st8.rows.length ? (
        <View style={st.footer}>
          {st8.more ? <ActivityIndicator color={C.gold400} /> : <T v="xs">{st8.rows.length >= st8.total ? `Showing all ${plural(st8.total, 'lead')}` : `Showing ${num(st8.rows.length)} of ${num(st8.total)}`}</T>}
        </View>
      ) : null}
    />
  );

  return (
    <Screen
      title={sel ? `${num(sel.size)} selected` : title} large={large && !sel} back={back}
      sub={sel ? 'Tap leads to add or remove them' : st8.loading && !st8.rows.length ? 'Loading…' : plural(st8.total, 'lead')}
      right={sel ? (
        <Button size="sm" variant="ghost" label={sel.size < st8.rows.length ? 'Select loaded' : 'Clear'} onPress={() => setSel(sel.size < st8.rows.length ? new Set(st8.rows.map((r) => r.id)) : null)} />
      ) : can('lead.export') ? <IconButton icon="share" label="Export as CSV" onPress={exportCsv} disabled={!st8.total} /> : null}
      headerBelow={header} scroll={false}
    >
      {body}
      {sel ? (
        <View style={st.bulkBar}>
          <IconButton icon="x" label="Cancel selection" onPress={() => setSel(null)} />
          <View style={{ flex: 1 }} />
          {can('lead.bulk') ? <Button size="sm" variant="secondary" icon="layers" label="Status" onPress={bulkStatus} /> : null}
          {can('lead.assign') ? <Button size="sm" icon="userPlus" label="Assign" onPress={() => assignLeads({ ids: [...sel], onDone: () => setSel(null) })} /> : null}
        </View>
      ) : can('lead.create') ? (
        <Press onPress={newLead} accessibilityRole="button" accessibilityLabel="Add a lead" style={st.fab}>
          <Icon name="plus" size={20} color={C.goldInk} stroke={2.2} />
          <T v="smS" color={C.goldInk} style={{ fontSize: 15 }}>Add lead</T>
        </Press>
      ) : null}
    </Screen>
  );
}

export const LeadRow = memo(function LeadRow({ l, multiClient, showOwner, selecting, selected, onPress, onLongPress }) {
  const now = Date.now();
  let signal = null;
  if (l.untouched && l.slaBreached) signal = { text: `No call yet, ${duration((now - l.createdAt) / 6e4)}`, color: C.bad };
  else if (l.nextFollowUpAt && l.nextFollowUpAt < now && STATUS[l.status]?.open) signal = { text: `Follow-up overdue, ${relDay(l.nextFollowUpAt)}`, color: C.bad };
  else if (l.nextFollowUpAt && l.nextFollowUpAt >= now) signal = { text: `Next: ${relDay(l.nextFollowUpAt)}, ${time(l.nextFollowUpAt)}`, color: C.gold300 };
  const owner = showOwner ? (l.ownerName || 'Unassigned') : null;
  return (
    <Press
      onPress={onPress} onLongPress={onLongPress} delayLongPress={300}
      accessibilityRole="button" accessibilityState={selecting ? { selected } : undefined}
      accessibilityLabel={`${l.name}, ${STATUS[l.status]?.label}, ${l.temp}${l.clientName ? `, ${l.clientName}` : ''}, ${l.branchName}, arrived ${ago(l.createdAt)}${owner ? `, owner ${owner}` : ''}${signal ? `, ${signal.text}` : ''}`}
      accessibilityHint={onLongPress && !selecting ? 'Long press to select' : undefined}
      style={[st.row, FIXED && { height: ROW_H }, selected && { backgroundColor: C.goldA12 }]}
    >
      {selecting ? (
        <View style={[st.check, selected && st.checkOn]}>{selected ? <Icon name="check" size={16} color={C.goldInk} stroke={2.4} /> : null}</View>
      ) : <Avatar name={l.name} size={40} />}
      <View style={{ flex: 1, gap: 5, minWidth: 0 }}>
        <View style={st.line}>
          <T v="strong" numberOfLines={1} style={{ flex: 1 }}>{l.name}</T>
          <T v="xs">{ago(l.createdAt)}</T>
        </View>
        <View style={st.line}>
          <StatusPill status={l.status} />
          <TempTag temp={l.temp} score={l.score} />
          {multiClient ? <ClientBadge code={l.clientCode} name={l.clientName} /> : null}
          <T v="xs" numberOfLines={1} style={{ flex: 1 }}>{l.branchName}, {SOURCE[l.source]?.label}</T>
        </View>
        <View style={st.line}>
          {owner ? <T v="xs" color={l.ownerName ? C.text3 : C.warn} numberOfLines={1} style={{ flexShrink: 1 }}>{owner}</T> : null}
          <View style={{ flex: 1 }} />
          {signal ? <T v="xs" color={signal.color} numberOfLines={1} style={{ flexShrink: 1 }}>{signal.text}</T> : null}
        </View>
      </View>
    </Press>
  );
});

const st = StyleSheet.create({
  chips: { gap: S[2], paddingRight: S[4] },
  pad: { paddingHorizontal: S[4] },
  row: { flexDirection: 'row', alignItems: 'center', gap: S[3], paddingHorizontal: S[4], paddingVertical: S[3], borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line1, overflow: 'hidden' },
  line: { flexDirection: 'row', alignItems: 'center', gap: S[2] },
  check: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: C.line3, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: C.gold400, borderColor: C.gold400 },
  footer: { alignItems: 'center', paddingVertical: S[5] },
  fab: {
    position: 'absolute', right: S[4], bottom: S[4], minHeight: 52, paddingHorizontal: S[5], borderRadius: R.pill, overflow: 'hidden',
    flexDirection: 'row', alignItems: 'center', gap: S[2], backgroundColor: C.gold400,
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  bulkBar: {
    position: 'absolute', left: S[3], right: S[3], bottom: S[3], flexDirection: 'row', alignItems: 'center', gap: S[2],
    padding: S[2], borderRadius: R.md, backgroundColor: C.ink3, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line2,
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 10,
  },
});
