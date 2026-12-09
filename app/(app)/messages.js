import React, { useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSession } from '../../src/lib/session';
import { useQuery } from '../../src/lib/query';
import { api, afterWrite, key } from '../../src/data/api';
import { C, R, S } from '../../src/theme/tokens';
import { T } from '../../src/ui/Text';
import { Icon } from '../../src/ui/Icon';
import { Screen } from '../../src/ui/Screen';
import { Button, Chip, ClientBadge, Field, ListRow, Segmented } from '../../src/ui/primitives';
import { Denied, EmptyState, ErrorState, SkeletonRows } from '../../src/ui/States';
import { closeSheet, openSheet } from '../../src/ui/Sheet';
import { toast, toastError } from '../../src/ui/Toast';
import { showLead } from '../../src/lib/links';
import { haptic } from '../../src/lib/prefs';
import { ago, num } from '../../src/lib/format';

const CH = { whatsapp: ['WhatsApp', 'whatsapp'], sms: ['SMS', 'sms'], email: ['Email', 'mail'] };
const STATUS = { delivered: ['Delivered', C.text3], read: ['Read', C.ok], failed: ['Failed', C.bad], sent: ['Sent', C.text3] };

export default function Messages() {
  const { can, clients } = useSession();
  const [channel, setChannel] = useState('');
  const [text, setText] = useState('');
  const [qs, setQs] = useState('');
  const [failedOnly, setFailedOnly] = useState(false);
  useEffect(() => { const t = setTimeout(() => setQs(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const params = { channel: channel || undefined, q: qs || undefined };
  const q = useQuery(key('msgs', params), () => api.messages(params), { enabled: can('comms.view') });
  if (!can('comms.view')) return <Screen back title="Messages"><Denied /></Screen>;
  const rows = (q.data?.rows || []).filter((m) => !failedOnly || m.status === 'failed');
  const multiClient = clients.length > 1;

  const header = (
    <View style={{ gap: S[3] }}>
      <Segmented value={channel} onChange={setChannel} options={[{ value: '', label: 'All' }, { value: 'whatsapp', label: 'WhatsApp' }, { value: 'sms', label: 'SMS' }, { value: 'email', label: 'Email' }]} />
      <View style={{ flexDirection: 'row', gap: S[2], alignItems: 'center' }}>
        <Field value={text} onChangeText={setText} placeholder="Search by lead name" style={{ flex: 1, gap: 0 }} inputStyle={{ paddingVertical: 9 }} accessibilityLabel="Search messages"
          right={<Icon name="search" size={18} color={C.text3} />} />
        <Chip label="Failed" count={q.data?.counts.failed} active={failedOnly} onPress={() => setFailedOnly((v) => !v)} />
      </View>
    </View>
  );

  return (
    <Screen
      back title="Messages" scroll={false} headerBelow={header}
      sub={q.data ? `${num(q.data.counts.total)} sent from the CRM` : 'Loading…'}
      right={can('comms.templates') ? <Button size="sm" variant="ghost" icon="note" label="Templates" onPress={() => openSheet(<Templates />, { title: 'Message templates', sub: 'Use {{name}}, {{client}} and {{agent}} to personalise.' })} /> : null}
    >
      {q.data === undefined ? (q.error ? <ErrorState error={q.error} onRetry={q.retry} /> : <View style={{ paddingHorizontal: S[4] }}><SkeletonRows /></View>) : (
        <FlatList
          data={rows} keyExtractor={(m) => m.id} initialNumToRender={12} windowSize={9}
          refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refetch} tintColor={C.gold400} colors={[C.gold400]} progressBackgroundColor={C.ink3} />}
          contentContainerStyle={{ paddingBottom: S[8] }}
          ListEmptyComponent={failedOnly ? <EmptyState kind="done" title="No failed messages" body="Every message in this view was delivered or sent." />
            : qs ? <EmptyState kind="search" title="No messages match" body={`Nothing for “${qs}”.`} />
              : <EmptyState title="No messages yet" body="Messages sent from a lead’s page are logged here with their delivery status." />}
          renderItem={({ item: m }) => {
            const [chLabel, chIcon] = CH[m.channel] || CH.sms;
            const [stLabel, stColor] = STATUS[m.status] || STATUS.sent;
            return (
              <ListRow
                onPress={() => showLead(m.leadId)} style={st.row}
                left={<View style={st.icon}><Icon name={chIcon} size={18} color={C.gold300} /></View>}
                title={(
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: S[2] }}>
                    <T v="strong" numberOfLines={1} style={{ flex: 1 }}>{m.leadName}</T>
                    <T v="xs">{ago(m.at)}</T>
                  </View>
                )}
                sub={m.body}
                meta={(
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: S[2], marginTop: 2 }}>
                    {multiClient ? <ClientBadge code={m.clientCode} /> : null}
                    <T v="xs" numberOfLines={1} style={{ flex: 1 }}>{chLabel}{m.templateName ? `, ${m.templateName}` : ''}{m.senderName ? `, by ${m.senderName}` : ''}</T>
                    <T v="xs" color={stColor}>{stLabel}</T>
                  </View>
                )}
                accessibilityLabel={`${chLabel} to ${m.leadName}, ${stLabel}, ${ago(m.at)}. ${m.body}`}
              />
            );
          }}
        />
      )}
    </Screen>
  );
}

function Templates() {
  const q = useQuery(key('tpl'), () => api.templates());
  if (q.data === undefined) return q.error ? <ErrorState compact error={q.error} onRetry={q.retry} /> : <SkeletonRows rows={4} />;
  return (
    <>
      <Button icon="plus" label="New template" onPress={() => openSheet(<TemplateForm />, { title: 'New template' })} />
      <View style={{ marginHorizontal: -S[5] }}>
        {q.data.map((t) => (
          <ListRow key={t.id} chevron onPress={() => openSheet(<TemplateForm t={t} />, { title: 'Edit template', sub: t.name })}
            left={<Icon name={CH[t.channel][1]} size={18} color={C.gold300} />}
            title={t.name} sub={t.body} />
        ))}
      </View>
    </>
  );
}

function TemplateForm({ t }) {
  const [f, setF] = useState({ name: t?.name || '', channel: t?.channel || 'whatsapp', body: t?.body || '' });
  const [errors, setErrors] = useState({});
  const set = (k) => (v) => { setF((x) => ({ ...x, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };
  const save = async () => {
    try {
      await api.saveTemplate({ ...f, id: t?.id });
      haptic.success();
      afterWrite('tpl', 'lead:');
      closeSheet();
      toast(t ? 'Template saved' : 'Template added', { detail: f.name });
    } catch (e) {
      haptic.error();
      if (e.code === 'validation' && e.fields) setErrors(e.fields); else toastError(e);
    }
  };
  return (
    <>
      <Field label="Name" value={f.name} onChangeText={set('name')} error={errors.name} placeholder="For example, Brochure follow-up" />
      <Segmented value={f.channel} onChange={set('channel')} options={[{ value: 'whatsapp', label: 'WhatsApp' }, { value: 'sms', label: 'SMS' }, { value: 'email', label: 'Email' }]} />
      <Field label="Message" value={f.body} onChangeText={set('body')} error={errors.body} multiline
        hint={f.channel === 'sms' ? `${f.body.length} of 320 characters` : 'Variables: {{name}}, {{client}}, {{agent}}'} />
      <View style={{ flexDirection: 'row', gap: S[3] }}>
        <Button variant="secondary" label="Cancel" onPress={closeSheet} style={{ flex: 1 }} />
        <Button label={t ? 'Save template' : 'Add template'} onPress={save} style={{ flex: 1.5 }} />
      </View>
    </>
  );
}

const st = StyleSheet.create({
  row: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line1, alignItems: 'flex-start' },
  icon: { width: 36, height: 36, borderRadius: R.sm, backgroundColor: C.goldA08, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
});
