import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { useSession } from '../../src/lib/session';
import { useQuery } from '../../src/lib/query';
import { api, afterWrite, key } from '../../src/data/api';
import { ROLES } from '../../src/config/roles';
import { SLA_FIRST_RESPONSE_MIN, STATUSES } from '../../src/config/vocabulary';
import { C, R, S } from '../../src/theme/tokens';
import { T } from '../../src/ui/Text';
import { Icon } from '../../src/ui/Icon';
import { Screen } from '../../src/ui/Screen';
import { Avatar, Button, ChoiceChips, Divider, ListRow, Panel, SwitchRow } from '../../src/ui/primitives';
import { ErrorState, SkeletonRows } from '../../src/ui/States';
import { closeSheet, confirmSheet, openSheet } from '../../src/ui/Sheet';
import { toast, toastError } from '../../src/ui/Toast';
import { haptic } from '../../src/lib/prefs';
import { num } from '../../src/lib/format';

const MODES = {
  round_robin: { label: 'Take turns', hint: 'Each new lead goes to the next caller in line.' },
  load_balanced: { label: 'Fewest open leads', hint: 'Each new lead goes to the caller with the fewest open leads.' },
  manual: { label: 'Assign by hand', hint: 'New leads wait in the branch queue until a head telecaller assigns them.' },
};
const FAIL = [{ value: 0, label: 'None' }, { value: 0.05, label: '1 in 20' }, { value: 0.2, label: '1 in 5' }];

export default function Settings() {
  const { user, can, clients, branches, prefs, setPrefs } = useSession();
  const routing = useQuery(key('routing'), () => api.routing(), { enabled: can('routing.manage') });
  const demo = api.mode === 'demo';
  const [sim, setSim] = useState(() => (demo ? api.settings() : {}));
  const [wiped, setWiped] = useState(() => api.isWiped());
  const where = clients.length === 1 ? `${clients[0].name}${branches.length === 1 ? `, ${branches[0].city}` : ''}` : `${clients.length} clients`;

  const setDemo = (patch) => {
    if ('simulate' in patch) api.setSimulation(patch.simulate); else api.setSettings(patch);
    setSim(api.settings());
  };
  const reset = () => confirmSheet({
    title: 'Reset demo data?',
    body: 'Every lead, follow-up, message, team change and setting made on this device goes back to the original demo data. This can’t be undone.',
    confirmLabel: 'Reset demo data',
    onConfirm: async () => {
      try {
        await api.resetDemo();
        haptic.success(); setWiped(true); setSim(api.settings());
        toast('Demo data reset', { detail: 'Close and reopen the app to load the fresh data.', duration: 8000 });
        return true;
      } catch (e) { toastError(e); return false; }
    },
  });

  return (
    <Screen back title="Settings" sub="Preferences, routing and data">
      <Panel>
        <View style={st.profile}>
          <Avatar name={user.name} size={48} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h3">{user.name}</T>
            <T v="sm">{ROLES[user.role].label}, {where}</T>
            {user.email ? <T v="sm" numberOfLines={1}>{user.email}</T> : null}
          </View>
        </View>
        <T v="xs" style={{ marginTop: S[3] }}>Your name, email and role are managed by your administrator.</T>
      </Panel>

      <Panel title="Comfort" flush>
        <View style={{ paddingHorizontal: S[4] }}>
          <SwitchRow label="Reduce motion" hint="Turns off sheet and screen animations." value={prefs.reduceMotion} onValueChange={(v) => setPrefs({ reduceMotion: v })} />
          <Divider />
          <SwitchRow label="Vibration feedback" hint="A light tap when you save, complete or move something." value={prefs.haptics} onValueChange={(v) => setPrefs({ haptics: v })} />
        </View>
      </Panel>

      {can('routing.manage') ? (
        <Panel title="Lead routing" sub="How new leads reach callers. Changes apply to the next lead that arrives." flush>
          {routing.data === undefined ? (routing.error ? <ErrorState compact error={routing.error} onRetry={routing.retry} /> : <View style={{ padding: S[4] }}><SkeletonRows rows={2} /></View>) : routing.data.map((r, n) => (
            <View key={r.clientId}>
              {n ? <Divider style={{ marginLeft: S[4] }} /> : null}
              <ListRow
                title={clients.length > 1 ? r.clientName : MODES[r.mode].label}
                sub={`${clients.length > 1 ? `${MODES[r.mode].label}. ` : ''}${r.mode === 'manual' ? 'A head telecaller assigns each lead' : r.respectAvailability ? 'Only callers marked available' : 'Every caller, available or not'}.`}
                meta={<T v="xs" color={r.available ? C.text3 : C.warn}>{num(r.available)} of {num(r.callers)} callers available now</T>}
                chevron={r.canEdit} onPress={r.canEdit ? () => openSheet(<RoutingForm rule={r} />, { title: 'Lead routing', sub: r.clientName }) : undefined}
              />
            </View>
          ))}
        </Panel>
      ) : null}

      <Panel title="Lead statuses" sub="Shared with the Brandvaro backend, so every report and team uses the same words. They’re changed there, not in the app." flush>
        {STATUSES.map((s, n) => (
          <View key={s.key}>
            {n ? <Divider style={{ marginLeft: S[4] }} /> : null}
            <View style={st.status}>
              <View style={[st.dot, { backgroundColor: s.color }]} />
              <View style={{ flex: 1 }}>
                <T v="bodyM" color={C.text1}>{s.label}</T>
                <T v="xs">{s.hint}{s.open ? '' : '. Closed'}</T>
              </View>
            </View>
          </View>
        ))}
      </Panel>

      {demo ? (
        <Panel title="Demo data" sub="This build runs on sample data stored on this device. Nothing here reaches real customers." >
          {wiped ? (
            <View style={st.notice}>
              <Icon name="info" size={18} color={C.gold300} />
              <T v="sm" style={{ flex: 1 }}>Demo data was reset. Close and reopen the app to load it. Changes are paused until then.</T>
            </View>
          ) : null}
          <SwitchRow label="Simulate incoming leads" hint="While the app is open, a new lead arrives about every 20 seconds and is routed by the rules above." value={sim.simulate} disabled={wiped} onValueChange={(v) => setDemo({ simulate: v })} />
          <Divider />
          <SwitchRow label="Realistic network delay" hint="Adds a short wait to every request, like a mobile connection." value={sim.latency} disabled={wiped} onValueChange={(v) => setDemo({ latency: v })} />
          <Divider />
          <View style={{ paddingVertical: S[3] }}>
            <ChoiceChips label="Simulated failed requests" value={sim.failRate || 0} onChange={(v) => !wiped && setDemo({ failRate: v })} options={FAIL} />
            <T v="xs" style={{ marginTop: S[2] }}>Use this to check how the app explains failures and lets you retry.</T>
          </View>
          <Button variant="danger" icon="refresh" label="Reset demo data" onPress={reset} disabled={wiped} />
        </Panel>
      ) : null}

      <Panel title="About">
        <T v="sm">Brandvaro CRM {Constants.expoConfig?.version || ''} for Android and iOS.</T>
        <T v="sm">{demo ? 'Connected to demo data on this device.' : 'Connected to the Brandvaro server.'}</T>
      </Panel>
    </Screen>
  );
}

function RoutingForm({ rule }) {
  const [mode, setMode] = useState(rule.mode);
  const [respect, setRespect] = useState(rule.respectAvailability);
  const save = async () => {
    try {
      // The first-call target is shared across the backend, so it is passed through unchanged.
      await api.saveRouting(rule.clientId, { mode, respectAvailability: respect, slaMinutes: rule.slaMinutes });
      haptic.success(); afterWrite('routing');
      closeSheet();
      toast('Routing saved', { detail: `${rule.clientName}: ${MODES[mode].label.toLowerCase()}.` });
    } catch (e) { haptic.error(); toastError(e); }
  };
  return (
    <>
      <ChoiceChips label="Who gets each new lead" value={mode} onChange={setMode} options={Object.entries(MODES).map(([value, m]) => ({ value, label: m.label }))} />
      <T v="sm">{MODES[mode].hint}</T>
      {mode !== 'manual' ? (
        <SwitchRow label="Only callers marked available" hint={`${num(rule.available)} of ${num(rule.callers)} are available now. If nobody is, leads go to the head telecaller’s queue.`} value={respect} onValueChange={setRespect} />
      ) : null}
      <T v="xs">The first-call target is {SLA_FIRST_RESPONSE_MIN} minutes for every client. It’s set in the Brandvaro backend.</T>
      <View style={{ flexDirection: 'row', gap: S[3] }}>
        <Button variant="secondary" label="Cancel" onPress={closeSheet} style={{ flex: 1 }} />
        <Button label="Save routing" onPress={save} style={{ flex: 1.5 }} />
      </View>
    </>
  );
}

const st = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: S[3] },
  status: { flexDirection: 'row', alignItems: 'center', gap: S[3], paddingHorizontal: S[4], paddingVertical: S[3] },
  dot: { width: 10, height: 10, borderRadius: 5 },
  notice: { flexDirection: 'row', gap: S[3], padding: S[3], borderRadius: R.sm, backgroundColor: C.goldA08, marginBottom: S[2] },
});
