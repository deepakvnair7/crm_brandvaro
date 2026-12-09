import React, { useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from '../../src/lib/query';
import { api, afterWrite, key } from '../../src/data/api';
import { C, R, S } from '../../src/theme/tokens';
import { T } from '../../src/ui/Text';
import { Icon } from '../../src/ui/Icon';
import { Screen } from '../../src/ui/Screen';
import { Button, Chip, Press } from '../../src/ui/primitives';
import { EmptyState, ErrorState, SkeletonRows } from '../../src/ui/States';
import { toast, toastError } from '../../src/ui/Toast';
import { openLink } from '../../src/lib/links';
import { ago } from '../../src/lib/format';

const KIND = {
  assignment: { icon: 'userPlus', color: C.gold300 },
  followup: { icon: 'calendar', color: C.gold300 },
  overdue: { icon: 'followup', color: C.bad },
  queue: { icon: 'inbox', color: C.warn },
  sla: { icon: 'hourglass', color: C.bad },
  system: { icon: 'plug', color: C.bad },
};
const FILTERS = [
  { value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' }, { value: 'assignment', label: 'Assignments' },
  { value: 'followup', label: 'Follow-ups' }, { value: 'queue', label: 'Queue' }, { value: 'sla', label: 'Call target' }, { value: 'system', label: 'System' },
];

export default function Notifications() {
  const [filter, setFilter] = useState('all');
  const q = useQuery(key('notif', { filter }), () => api.notifications({ filter }));
  const unread = q.data?.unread || 0;

  const open = async (n) => {
    if (!n.read) api.markRead([n.id]).then(() => afterWrite('notif')).catch(() => {});
    openLink(n.link, n.title);
  };
  const markAll = async () => {
    try {
      const ids = (q.data?.rows || []).filter((n) => !n.read).map((n) => n.id);
      await api.markRead(ids);
      afterWrite('notif');
      toast('All caught up', { detail: 'Notifications marked as read.' });
    } catch (e) { toastError(e); }
  };

  return (
    <Screen
      back title="Notifications" scroll={false} sub={q.data ? (unread ? `${unread} unread` : 'Nothing unread') : 'Loading…'}
      right={unread ? <Button size="sm" variant="ghost" label="Mark all read" onPress={markAll} /> : null}
      headerBelow={(
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S[2] }}>
          {FILTERS.map((f) => <Chip key={f.value} label={f.label} active={filter === f.value} onPress={() => setFilter(f.value)} />)}
        </ScrollView>
      )}
    >
      {q.data === undefined ? (q.error ? <ErrorState error={q.error} onRetry={q.retry} /> : <View style={{ paddingHorizontal: S[4] }}><SkeletonRows /></View>) : (
        <FlatList
          data={q.data.rows} keyExtractor={(n) => n.id}
          refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refetch} tintColor={C.gold400} colors={[C.gold400]} progressBackgroundColor={C.ink3} />}
          contentContainerStyle={{ paddingBottom: S[8] }}
          ListEmptyComponent={<EmptyState kind="done" title={filter === 'unread' ? 'Nothing unread' : 'No notifications'} body="Assignments, overdue follow-ups and queue alerts appear here as they happen." />}
          renderItem={({ item: n }) => {
            const k = KIND[n.kind] || KIND.assignment;
            return (
              <Press onPress={() => open(n)} accessibilityRole="link" accessibilityLabel={`${n.read ? '' : 'Unread. '}${n.title}. ${n.body || ''}. ${ago(n.at)}`} style={[st.row, !n.read && { backgroundColor: C.goldA04 }]}>
                <View style={st.icon}><Icon name={k.icon} size={18} color={k.color} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <T v={n.read ? 'bodyM' : 'strong'} color={n.read ? C.text2 : C.text1}>{n.title}</T>
                  {n.body ? <T v="sm" numberOfLines={2}>{n.body}</T> : null}
                  <T v="xs">{ago(n.at)}</T>
                </View>
                {!n.read ? <View style={st.unread} /> : null}
              </Press>
            );
          }}
        />
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', gap: S[3], paddingHorizontal: S[4], paddingVertical: S[3], borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line1, overflow: 'hidden' },
  icon: { width: 36, height: 36, borderRadius: R.sm, backgroundColor: C.ink3, alignItems: 'center', justifyContent: 'center' },
  unread: { width: 9, height: 9, borderRadius: 5, backgroundColor: C.gold400, marginTop: 6 },
});
