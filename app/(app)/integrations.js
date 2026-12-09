import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '../../src/lib/session';
import { useQuery } from '../../src/lib/query';
import { api, afterWrite, key } from '../../src/data/api';
import { C, R, S } from '../../src/theme/tokens';
import { T } from '../../src/ui/Text';
import { Icon } from '../../src/ui/Icon';
import { Screen } from '../../src/ui/Screen';
import { Button, Field, Grid, Press } from '../../src/ui/primitives';
import { Denied, Load, SkeletonRows } from '../../src/ui/States';
import { closeSheet, confirmSheet, openSheet } from '../../src/ui/Sheet';
import { toast, toastError } from '../../src/ui/Toast';
import { showLeads } from '../../src/lib/links';
import { haptic } from '../../src/lib/prefs';
import { ago, num } from '../../src/lib/format';

const STATE = {
  connected: { label: 'Connected', color: C.ok, icon: 'checkCircle' },
  error: { label: 'Needs attention', color: C.bad, icon: 'alertCircle' },
  disconnected: { label: 'Not connected', color: C.text4, icon: 'plug' },
};

export default function Integrations() {
  const { can } = useSession();
  const q = useQuery(key('integ'), () => api.integrations(), { enabled: can('integrations.view') });
  if (!can('integrations.view')) return <Screen back title="Integrations"><Denied body="Integrations are managed by Super Admins." /></Screen>;

  const test = async (i) => {
    try { await api.testIntegration(i.id); haptic.success(); afterWrite('integ'); toast(`${i.name} is working`, { detail: 'Connection checked just now.' }); }
    catch (e) { haptic.error(); toastError(e); }
  };
  const disconnect = (i) => confirmSheet({
    title: `Disconnect ${i.name}?`,
    body: `New leads from ${i.name} will stop arriving until it’s connected again. Leads already imported stay where they are. The stored key is deleted.`,
    confirmLabel: 'Disconnect',
    onConfirm: async () => {
      try { await api.disconnectIntegration(i.id); haptic.success(); afterWrite('integ', 'notif'); toast(`${i.name} disconnected`); return true; }
      catch (e) { toastError(e); return false; }
    },
  });

  return (
    <Screen back title="Integrations" sub="Lead sources and messaging channels" onRefresh={q.refetch} refreshing={q.refreshing}>
      <View style={st.note}>
        <Icon name="shield" size={18} color={C.gold300} />
        <T v="sm" style={{ flex: 1 }}>Keys are stored on the server. This app only ever shows their last four characters, and only Super Admins can change them.</T>
      </View>
      <Load q={q} skeleton={<SkeletonRows rows={6} />}>
        {(list) => (
          <Grid cols={1} wideCols={2}>
            {list.map((i) => {
              const s = STATE[i.status] || STATE.disconnected;
              return (
                <View key={i.id} style={[st.card, i.status === 'error' && { borderColor: 'rgba(242,105,92,0.4)' }]}>
                  <View style={st.head}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <T v="h3">{i.name}</T>
                      <T v="xs">{i.kind}</T>
                    </View>
                    <View style={st.state}><Icon name={s.icon} size={15} color={s.color} /><T v="xs" color={s.color}>{s.label}</T></View>
                  </View>
                  {i.error ? <T v="sm" color={C.bad}>{i.error}</T> : null}
                  <View style={{ gap: 4 }}>
                    {i.status !== 'disconnected' ? <T v="sm">Last sync {ago(i.lastSync)}{i.keyHint ? `, key ${i.keyHint}` : ''}</T> : <T v="sm">Connect it to start receiving {i.source ? 'leads' : 'messages'} from here.</T>}
                    {i.leads30 != null && i.status !== 'disconnected' ? (
                      <Press onPress={() => showLeads({ source: i.source, created: '30d' }, i.name)} accessibilityRole="link" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                        <T v="smS" color={C.gold300}>{num(i.leads30)} leads in the last 30 days</T>
                        <Icon name="chevRight" size={14} color={C.gold300} />
                      </Press>
                    ) : null}
                  </View>
                  <View style={{ flexDirection: 'row', gap: S[2], flexWrap: 'wrap' }}>
                    {i.status !== 'disconnected' ? <Button size="sm" variant="secondary" icon="refresh" label="Test" onPress={() => test(i)} /> : null}
                    {i.canManage ? (
                      <Button size="sm" variant={i.status === 'connected' ? 'quiet' : 'primary'} icon="key" label={i.status === 'disconnected' ? 'Connect' : 'Replace key'}
                        onPress={() => openSheet(<ConnectForm i={i} />, { title: i.status === 'disconnected' ? `Connect ${i.name}` : `Replace the ${i.name} key`, sub: 'Paste the values from the provider’s dashboard.' })} />
                    ) : null}
                    {i.canManage && i.status !== 'disconnected' ? <Button size="sm" variant="ghost" label="Disconnect" onPress={() => disconnect(i)} /> : null}
                  </View>
                </View>
              );
            })}
          </Grid>
        )}
      </Load>
    </Screen>
  );
}

function ConnectForm({ i }) {
  const [vals, setVals] = useState(i.fields.map(() => ''));
  const [errors, setErrors] = useState({});
  const save = async () => {
    try {
      await api.connectIntegration(i.id, vals);
      haptic.success(); afterWrite('integ', 'notif', 'lead:');
      closeSheet();
      toast(`${i.name} connected`, { detail: 'Only the last four characters of the key are kept in view.' });
    } catch (e) {
      haptic.error();
      if (e.code === 'validation' && e.fields) setErrors(e.fields); else toastError(e);
    }
  };
  return (
    <>
      {i.fields.map((label, n) => (
        <Field key={label} label={label} value={vals[n]} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="none" importantForAutofill="no"
          onChangeText={(v) => { setVals((x) => x.map((y, k) => (k === n ? v : y))); setErrors((e) => ({ ...e, [n]: undefined })); }} error={errors[n]} />
      ))}
      <View style={{ flexDirection: 'row', gap: S[3] }}>
        <Button variant="secondary" label="Cancel" onPress={closeSheet} style={{ flex: 1 }} />
        <Button label="Save and connect" onPress={save} style={{ flex: 1.5 }} />
      </View>
    </>
  );
}

const st = StyleSheet.create({
  note: { flexDirection: 'row', gap: S[3], padding: S[3], borderRadius: R.sm, backgroundColor: C.goldA04, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line1 },
  card: { backgroundColor: C.ink2, borderRadius: R.md, padding: S[4], gap: S[3], borderWidth: StyleSheet.hairlineWidth, borderColor: C.line1 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: S[3] },
  state: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
