import React, { useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useQuery } from '../../../src/lib/query';
import { useSession } from '../../../src/lib/session';
import { api, key } from '../../../src/data/api';
import { PIPELINE_COLUMNS, STATUS } from '../../../src/config/vocabulary';
import { C, R, S } from '../../../src/theme/tokens';
import { T } from '../../../src/ui/Text';
import { Icon } from '../../../src/ui/Icon';
import { Screen } from '../../../src/ui/Screen';
import { Chip, ClientBadge, IconButton, Press, TempTag } from '../../../src/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../../../src/ui/States';
import { changeStatus } from '../../../src/flows/leadActions';
import { showLead, showLeads } from '../../../src/lib/links';
import { ago, money, num } from '../../../src/lib/format';

const PER_COLUMN = 15;
const GAP = 12;

export default function Pipeline() {
  const { can, clients, user } = useSession();
  const { width } = useWindowDimensions();
  const colW = width >= 768 ? 300 : Math.round(width * 0.84);
  const board = useRef(null);
  const [current, setCurrent] = useState(0);
  const q = useQuery(key('pipe'), async () => {
    const res = await Promise.all(PIPELINE_COLUMNS.map((s) => api.leads({ status: s, sort: 'activity', ...(STATUS[s].open ? {} : { changed: '30d' }) }, { offset: 0, limit: PER_COLUMN })));
    return PIPELINE_COLUMNS.map((s, i) => ({ status: s, total: res[i].total, rows: res[i].rows }));
  });
  const canMove = can('lead.edit');
  const multiClient = clients.length > 1;
  const jump = (i) => { setCurrent(i); board.current?.scrollTo({ x: i * (colW + GAP), animated: true }); };
  const filterOf = (s) => (STATUS[s].open ? { status: s } : { status: s, changed: '30d' });

  return (
    <Screen
      large title="Pipeline" scroll={false}
      sub={user.role === 'telecaller' ? 'Your leads by stage' : 'Open leads by stage. Won and lost cover the last 30 days.'}
      right={<IconButton icon="refresh" label="Refresh" onPress={q.refetch} />}
      headerBelow={q.data ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S[2] }}>
          {q.data.map((c, i) => <Chip key={c.status} label={STATUS[c.status].label} count={c.total} active={i === current} onPress={() => jump(i)} />)}
        </ScrollView>
      ) : null}
    >
      {q.data === undefined ? (
        q.error ? <ErrorState error={q.error} onRetry={q.retry} /> : (
          <View style={{ flexDirection: 'row', gap: GAP, paddingHorizontal: S[4] }}>
            <Skeleton h={420} w={colW} r={R.md} /><Skeleton h={420} w={colW} r={R.md} />
          </View>
        )
      ) : (
        <ScrollView
          ref={board} horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}
          snapToInterval={colW + GAP} decelerationRate="fast" snapToAlignment="start"
          contentContainerStyle={{ paddingHorizontal: S[4], gap: GAP }}
          onMomentumScrollEnd={(e) => setCurrent(Math.round(e.nativeEvent.contentOffset.x / (colW + GAP)))}
        >
          {q.data.map((col) => {
            const s = STATUS[col.status];
            return (
              <View key={col.status} style={[st.col, { width: colW }]}>
                <View style={[st.colHead, { borderTopColor: s.color }]}>
                  <View style={{ flex: 1 }}>
                    <T v="h3">{s.label}</T>
                    <T v="xs">{s.hint}</T>
                  </View>
                  <Press onPress={() => showLeads(filterOf(col.status), s.label)} accessibilityRole="link" accessibilityLabel={`${s.label}: ${col.total} leads. See all`} hitSlop={8} style={st.count}>
                    <T v="h3" color={C.text1} style={{ fontVariant: ['tabular-nums'] }}>{num(col.total)}</T>
                    <Icon name="chevRight" size={14} color={C.gold300} />
                  </Press>
                </View>
                <ScrollView
                  nestedScrollEnabled contentContainerStyle={{ padding: S[2], gap: S[2], paddingBottom: S[6] }}
                  refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refetch} tintColor={C.gold400} colors={[C.gold400]} progressBackgroundColor={C.ink3} />}
                >
                  {!col.rows.length ? <EmptyState compact title={`Nothing in ${s.label.toLowerCase()}`} /> : col.rows.map((l) => (
                    <Press
                      key={l.id} onPress={() => showLead(l.id)} onLongPress={canMove ? () => changeStatus(l) : undefined} delayLongPress={300}
                      accessibilityRole="button" accessibilityLabel={`${l.name}, ${l.temp}, ${l.ownerName || 'unassigned'}, last activity ${ago(l.lastActivityAt)}`}
                      accessibilityHint={canMove ? 'Long press to move it to another stage' : undefined}
                      style={st.card}
                    >
                      <View style={st.line}>
                        <T v="strong" numberOfLines={1} style={{ flex: 1 }}>{l.name}</T>
                        <TempTag temp={l.temp} />
                      </View>
                      <View style={st.line}>
                        {multiClient ? <ClientBadge code={l.clientCode} name={l.clientName} /> : null}
                        <T v="xs" numberOfLines={1} style={{ flex: 1 }}>{l.ownerName || 'Unassigned'}, {l.branchName}</T>
                      </View>
                      <View style={st.line}>
                        <T v="xs" style={{ flex: 1 }}>Active {ago(l.lastActivityAt)}</T>
                        {col.status === 'negotiation' || col.status === 'converted' ? <T v="smS" color={C.gold200}>{money(l.value)}</T> : null}
                        {canMove ? (
                          <Press onPress={() => changeStatus(l)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Move ${l.name}`} style={st.move}>
                            <T v="xs" color={C.gold300}>Move</T>
                          </Press>
                        ) : null}
                      </View>
                    </Press>
                  ))}
                  {col.total > col.rows.length ? (
                    <Press onPress={() => showLeads(filterOf(col.status), s.label)} accessibilityRole="link" style={st.seeAll}>
                      <T v="smS" color={C.gold300}>See all {num(col.total)}</T>
                    </Press>
                  ) : null}
                </ScrollView>
              </View>
            );
          })}
        </ScrollView>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  col: { backgroundColor: C.ink1, borderRadius: R.md, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line1, overflow: 'hidden', marginBottom: S[4] },
  colHead: { flexDirection: 'row', alignItems: 'center', gap: S[2], padding: S[3], borderTopWidth: 3, backgroundColor: C.ink2 },
  count: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: S[2] },
  card: { backgroundColor: C.ink2, borderRadius: R.sm, padding: S[3], gap: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line1, overflow: 'hidden' },
  line: { flexDirection: 'row', alignItems: 'center', gap: S[2] },
  move: { paddingHorizontal: S[2], paddingVertical: 3, borderRadius: R.xs, backgroundColor: C.goldA08 },
  seeAll: { alignItems: 'center', paddingVertical: S[3] },
});
