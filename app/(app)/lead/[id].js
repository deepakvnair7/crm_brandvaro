import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '../../../src/lib/query';
import { api, key } from '../../../src/data/api';
import { C, R, S } from '../../../src/theme/tokens';
import { T } from '../../../src/ui/Text';
import { Icon } from '../../../src/ui/Icon';
import { Screen } from '../../../src/ui/Screen';
import { AvailTag, Avatar, Button, ClientBadge, Columns, Divider, IconButton, Panel, StatusPill, TempTag } from '../../../src/ui/primitives';
import { EmptyState, Load, SkeletonRows } from '../../../src/ui/States';
import { openMenu } from '../../../src/ui/Sheet';
import { addNote, assignLeads, callLead, changeStatus, completeFollowup, messageLead, rescheduleFollowup, scheduleFollowup } from '../../../src/flows/leadActions';
import { FOLLOWUP_TYPE, SLA_FIRST_RESPONSE_MIN, SOURCE, STATUS } from '../../../src/config/vocabulary';
import { ROLES } from '../../../src/config/roles';
import { ago, dateTime, duration, money, phoneDisplay, relDay, time } from '../../../src/lib/format';

const ACT_ICON = { created: 'zap', assigned: 'userPlus', call: 'phone', status: 'layers', note: 'note', followup: 'calendar', followup_done: 'checkCircle', missed: 'alertCircle', message: 'message' };
const F_STATE = { scheduled: ['Scheduled', C.gold300], done: ['Done', C.ok], missed: ['Missed', C.bad], cancelled: ['Cancelled', C.text4] };

export default function LeadDetail() {
  const { id } = useLocalSearchParams();
  const q = useQuery(key(`lead:${id}`), () => api.lead(String(id)));
  const d = q.data;
  const p = d?.perms || {};
  const open = d ? STATUS[d.lead.status]?.open : false;

  const more = () => openMenu({
    title: d.lead.name,
    options: [
      p.edit ? { value: 'status', label: 'Change status', icon: 'layers' } : null,
      p.assign ? { value: 'assign', label: d.owner ? 'Reassign' : 'Assign', icon: 'userPlus' } : null,
      p.followup && open ? { value: 'fup', label: 'Schedule a follow-up', icon: 'calendar' } : null,
      p.edit ? { value: 'note', label: 'Add a note', icon: 'note' } : null,
      p.message ? { value: 'msg', label: 'Send a message', icon: 'message' } : null,
    ].filter(Boolean),
    onPick: (v) => ({
      status: () => changeStatus(d.lead),
      assign: () => assignLeads({ ids: [d.lead.id], lead: d.lead, assignees: d.assignees, currentOwnerId: d.lead.ownerId }),
      fup: () => scheduleFollowup(d.lead),
      note: () => addNote(d.lead),
      msg: () => messageLead(d),
    })[v](),
  });

  const footer = d && (p.edit || p.pii) ? (
    <View style={st.actions}>
      {p.pii && !d.lead.masked ? <Button icon="phone" label="Call" onPress={() => callLead(d)} style={{ flex: 1.2 }} /> : null}
      {p.followup && open ? <Button variant="secondary" icon="calendar" label="Follow-up" onPress={() => scheduleFollowup(d.lead)} style={{ flex: 1 }} /> : null}
      {p.edit ? <Button variant="secondary" icon="layers" label="Status" onPress={() => changeStatus(d.lead)} style={{ flex: 1 }} /> : null}
    </View>
  ) : null;

  return (
    <Screen
      back title={d?.lead.name || 'Lead'} sub={d ? d.lead.id : undefined}
      right={d && (p.edit || p.assign) ? <IconButton icon="more" label="More actions" onPress={more} /> : null}
      onRefresh={q.refetch} refreshing={q.refreshing} footer={footer}
    >
      <Load q={q} skeleton={<SkeletonRows rows={7} />}>
        {(data) => <Body d={data} />}
      </Load>
    </Screen>
  );
}

function Body({ d }) {
  const { lead: l, perms: p, owner, campaign, client, branch, followups, timeline } = d;
  const now = Date.now();
  const s = STATUS[l.status];
  const next = followups.filter((f) => f.status === 'scheduled').sort((a, b) => a.dueAt - b.dueAt)[0];
  const waiting = l.untouched && l.slaBreached;

  const summary = (
    <View style={{ gap: S[3] }}>
      <View style={st.tags}>
        <StatusPill status={l.status} />
        <TempTag temp={l.temp} score={l.score} />
        <ClientBadge code={l.clientCode} name={l.clientName} />
        <T v="xs">{l.clientName}, {l.branchName}</T>
      </View>
      <T v="sm">Arrived {ago(l.createdAt)} from {SOURCE[l.source]?.label || l.source}{campaign ? `, campaign “${campaign.name}”` : ''}. Deal value {money(l.value)}.</T>
      {waiting ? (
        <View style={[st.alert, { backgroundColor: C.badA }]} accessibilityRole="alert">
          <Icon name="hourglass" size={18} color={C.bad} />
          <T v="smS" color={C.text1} style={{ flex: 1 }}>Waiting {duration((now - l.createdAt) / 6e4)} for a first call. The target is {SLA_FIRST_RESPONSE_MIN} minutes.</T>
        </View>
      ) : null}
      {l.status === 'lost' && l.lostReason ? (
        <View style={[st.alert, { backgroundColor: C.ink2 }]}><Icon name="target" size={18} color={C.text3} /><T v="sm" style={{ flex: 1 }}>Lost: {l.lostReason}</T></View>
      ) : null}
    </View>
  );

  const contact = (
    <Panel title="Contact">
      <View style={{ gap: S[3] }}>
        <Row icon="phone" label="Mobile" value={l.phone ? phoneDisplay(l.phone) : 'Not provided'} />
        <Row icon="mail" label="Email" value={l.email || 'Not provided'} />
        {l.masked ? (
          <View style={st.alert}><Icon name="lock" size={16} color={C.gold300} /><T v="sm" style={{ flex: 1 }}>Contact details are hidden for your role.</T></View>
        ) : p.message ? (
          <View style={{ flexDirection: 'row', gap: S[2] }}>
            <Button size="sm" variant="quiet" icon="whatsapp" label="WhatsApp" onPress={() => messageLead(d, { channel: 'whatsapp' })} style={{ flex: 1 }} />
            <Button size="sm" variant="quiet" icon="sms" label="SMS" onPress={() => messageLead(d, { channel: 'sms' })} style={{ flex: 1 }} />
            <Button size="sm" variant="quiet" icon="mail" label="Email" onPress={() => messageLead(d, { channel: 'email' })} style={{ flex: 1 }} disabled={!l.email} />
          </View>
        ) : null}
      </View>
    </Panel>
  );

  const nextStep = s.open ? (
    <Panel title="Next step">
      {next ? (
        <View style={{ gap: S[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: S[3] }}>
            <View style={[st.fIcon, next.dueAt < now && { backgroundColor: C.badA }]}>
              <Icon name={FOLLOWUP_TYPE[next.type].icon} size={18} color={next.dueAt < now ? C.bad : C.gold300} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="strong">{FOLLOWUP_TYPE[next.type].label}, {relDay(next.dueAt)} at {time(next.dueAt)}</T>
              <T v="sm" color={next.dueAt < now ? C.bad : C.text3}>{next.dueAt < now ? `Overdue by ${duration((now - next.dueAt) / 6e4)}` : `With ${next.ownerName || 'the owner'}`}{next.note ? `. ${next.note}` : ''}</T>
            </View>
          </View>
          {p.followup ? (
            <View style={{ flexDirection: 'row', gap: S[2] }}>
              <Button size="sm" icon="check" label="Mark done" onPress={() => completeFollowup(next, l)} style={{ flex: 1 }} />
              <Button size="sm" variant="secondary" label="Move" onPress={() => rescheduleFollowup(next, l.name)} style={{ flex: 1 }} />
            </View>
          ) : null}
        </View>
      ) : (
        <View style={{ gap: S[3] }}>
          <T v="sm">No follow-up is booked. Leads without a next step go cold fastest.</T>
          {p.followup ? <Button size="sm" icon="calendar" label="Schedule a follow-up" onPress={() => scheduleFollowup(l)} style={{ alignSelf: 'flex-start' }} /> : null}
        </View>
      )}
    </Panel>
  ) : null;

  const details = (
    <Panel title="Details">
      <View style={{ gap: S[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: S[3] }}>
          {owner ? <Avatar name={owner.name} size={36} /> : <View style={st.fIcon}><Icon name="inbox" size={18} color={C.warn} /></View>}
          <View style={{ flex: 1, gap: 2 }}>
            <T v="xs">Owner</T>
            <T v="strong" color={owner ? C.text1 : C.warn}>{owner ? owner.name : 'Unassigned'}</T>
          </View>
          {owner ? <AvailTag value={owner.availability} /> : null}
          {p.assign ? <Button size="sm" variant="ghost" label={owner ? 'Change' : 'Assign'} onPress={() => assignLeads({ ids: [l.id], lead: l, assignees: d.assignees, currentOwnerId: l.ownerId })} /> : null}
        </View>
        <Divider />
        <Row icon="pin" label="Branch" value={`${branch?.city}, ${client?.name}`} />
        <Row icon="target" label="Interested in" value={l.interest || 'Not recorded'} />
        <Row icon="zap" label="Source" value={`${SOURCE[l.source]?.label || l.source}${campaign ? `, ${campaign.name}` : ''}`} />
        <Row icon="clock" label="Arrived" value={dateTime(l.createdAt)} />
        <Row icon="phone" label="First response" value={l.firstResponseAt ? `${duration((l.firstResponseAt - l.createdAt) / 6e4)} after arrival` : 'Not yet'} tone={l.firstResponseAt ? (l.firstResponseAt - l.createdAt <= SLA_FIRST_RESPONSE_MIN * 6e4 ? C.ok : C.warn) : waiting ? C.bad : undefined} />
        <Row icon="activity" label="Last activity" value={ago(l.lastActivityAt)} />
      </View>
    </Panel>
  );

  const history = followups.length ? (
    <Panel title="Follow-ups" sub={`${followups.length} in total`} flush>
      {followups.slice(0, 12).map((f, i) => (
        <View key={f.id}>
          {i ? <Divider style={{ marginLeft: S[4] }} /> : null}
          <View style={st.hRow}>
            <Icon name={FOLLOWUP_TYPE[f.type].icon} size={18} color={C.text3} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="bodyM" color={C.text1}>{FOLLOWUP_TYPE[f.type].label}, {dateTime(f.dueAt)}</T>
              <T v="sm" numberOfLines={2}>{[f.outcome, f.note, f.ownerName].filter(Boolean).join('. ') || ' '}</T>
            </View>
            <T v="xs" color={f.status === 'scheduled' && f.dueAt < now ? C.bad : F_STATE[f.status][1]}>{f.status === 'scheduled' && f.dueAt < now ? 'Overdue' : F_STATE[f.status][0]}</T>
          </View>
        </View>
      ))}
    </Panel>
  ) : null;

  const activity = (
    <Panel title="Activity" sub="Newest first" action={p.edit ? { label: 'Add a note', onPress: () => addNote(l) } : undefined}>
      {!timeline.length ? <EmptyState compact title="No activity yet" /> : (
        <View>
          {timeline.slice(0, 60).map((a, i) => (
            <View key={a.id} style={st.tRow}>
              <View style={st.tRail}>
                <View style={st.tDot}><Icon name={ACT_ICON[a.type] || 'dot'} size={14} color={C.gold300} /></View>
                {i < Math.min(timeline.length, 60) - 1 ? <View style={st.tLine} /> : null}
              </View>
              <View style={{ flex: 1, gap: 2, paddingBottom: S[4] }}>
                <T v="body" color={C.text1}>{a.text}</T>
                <T v="xs">{[a.actorName, ago(a.at)].filter(Boolean).join(', ')}</T>
              </View>
            </View>
          ))}
        </View>
      )}
    </Panel>
  );

  return (
    <View style={{ gap: S[4] }}>
      {summary}
      <Columns>
        <View style={{ gap: S[4] }}>{contact}{nextStep}{details}{history}</View>
        <View style={{ gap: S[4] }}>{activity}</View>
      </Columns>
      {owner ? <T v="xs" style={{ textAlign: 'center' }}>Owned by {owner.name}, {ROLES[owner.role]?.label}</T> : null}
    </View>
  );
}

function Row({ icon, label, value, tone }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: S[3] }} accessible accessibilityLabel={`${label}: ${value}`}>
      <Icon name={icon} size={18} color={C.text4} />
      <T v="sm" style={{ width: 112 }}>{label}</T>
      <T v="bodyM" color={tone || C.text1} style={{ flex: 1 }} selectable>{value}</T>
    </View>
  );
}

const st = StyleSheet.create({
  tags: { flexDirection: 'row', alignItems: 'center', gap: S[2], flexWrap: 'wrap' },
  alert: { flexDirection: 'row', alignItems: 'center', gap: S[3], padding: S[3], borderRadius: R.sm, backgroundColor: C.goldA08 },
  actions: { flexDirection: 'row', gap: S[2] },
  fIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.goldA12, alignItems: 'center', justifyContent: 'center' },
  hRow: { flexDirection: 'row', alignItems: 'center', gap: S[3], paddingHorizontal: S[4], paddingVertical: S[3] },
  tRow: { flexDirection: 'row', gap: S[3] },
  tRail: { alignItems: 'center', width: 28 },
  tDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: C.goldA12, alignItems: 'center', justifyContent: 'center' },
  tLine: { flex: 1, width: 1.5, backgroundColor: C.line2, marginVertical: 2 },
});
