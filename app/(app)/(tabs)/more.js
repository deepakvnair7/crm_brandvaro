import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { useSession } from '../../../src/lib/session';
import { useQuery } from '../../../src/lib/query';
import { api, key } from '../../../src/data/api';
import { NAV, ROLES, tabsFor } from '../../../src/config/roles';
import { C, R, S } from '../../../src/theme/tokens';
import { T } from '../../../src/ui/Text';
import { Icon } from '../../../src/ui/Icon';
import { Screen } from '../../../src/ui/Screen';
import { AvailTag, Avatar, Badge, Button, Divider, ListRow, Panel } from '../../../src/ui/primitives';
import { confirmSheet, openMenu } from '../../../src/ui/Sheet';
import { changeAvailability } from '../../../src/flows/leadActions';

const TAB_OF = { '/': 'index', '/leads': 'leads', '/follow-ups': 'follow-ups', '/pipeline': 'pipeline' };

export default function More() {
  const { user, can, clients, branches, workspace, setWorkspace, signOut, updateUser } = useSession();
  const nav = useQuery(key('nav'), () => api.navCounts(), { staleTime: 60_000 });
  const unread = useQuery(key('notif', { count: true }), () => api.notifications({ filter: 'unread' }), { staleTime: 60_000 });
  const tabs = tabsFor(user);
  const badges = { newLeads: nav.data?.newLeads, overdue: nav.data?.overdue };
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => can(i.perm) && !tabs.includes(TAB_OF[i.path])) })).filter((g) => g.items.length);
  const where = clients.length === 1 ? `${clients[0].name}${branches.length === 1 ? `, ${branches[0].city}` : branches.length ? `, ${branches.length} branches` : ''}` : `${clients.length} clients`;
  const wsName = workspace === 'all' ? 'All clients' : clients.find((c) => c.id === workspace)?.name;

  return (
    <Screen large title="More">
      <View style={st.profile}>
        <Avatar name={user.name} size={56} ring={C.gold400} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="h2">{user.name}</T>
          <T v="smS" color={C.gold300}>{ROLES[user.role].label}</T>
          <T v="sm" numberOfLines={1}>{where}</T>
        </View>
      </View>

      {can('availability.self') ? (
        <Panel title="Availability" sub="Only people marked available receive new leads automatically.">
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AvailTag value={user.availability} />
            <Button size="sm" variant="secondary" label="Change" onPress={() => changeAvailability(user, { self: true, onChanged: (u) => updateUser({ availability: u.availability }) })} />
          </View>
        </Panel>
      ) : null}

      {clients.length > 1 ? (
        <Panel flush>
          <ListRow
            left={<Icon name="building" size={20} color={C.gold300} />} title="Workspace" sub={wsName} chevron
            onPress={() => openMenu({
              title: 'Workspace', sub: 'Everything in the app follows this choice.', value: workspace,
              options: [{ value: 'all', label: 'All clients', hint: `${clients.length} clients you work with` }, ...clients.map((c) => ({ value: c.id, label: c.name, hint: c.industry }))],
              onPick: setWorkspace,
            })}
          />
        </Panel>
      ) : null}

      {groups.map((g) => (
        <View key={g.group} style={{ gap: S[2] }}>
          <T v="smS" style={{ paddingHorizontal: S[1] }}>{g.group}</T>
          <Panel flush>
            {g.items.map((i, n) => {
              const count = i.path === '/notifications' ? unread.data?.unread : i.badge ? badges[i.badge] : 0;
              return (
                <View key={i.path}>
                  {n ? <Divider style={{ marginLeft: 56 }} /> : null}
                  <ListRow
                    left={<View style={st.icon}><Icon name={i.icon} size={19} color={C.gold300} /></View>}
                    title={i.label} onPress={() => router.push(i.path)} chevron
                    right={count ? <Badge count={count} /> : null}
                    accessibilityLabel={count ? `${i.label}, ${count}` : i.label}
                  />
                </View>
              );
            })}
          </Panel>
        </View>
      ))}

      <View style={{ gap: S[2], marginTop: S[2] }}>
        <Button variant="secondary" icon="users" label="Switch demo account" onPress={signOut} />
        <Button
          variant="ghost" icon="logout" label="Sign out"
          onPress={() => confirmSheet({ title: 'Sign out?', body: 'You’ll need to sign in again to see your leads. Nothing you’ve saved is lost.', confirmLabel: 'Sign out', onConfirm: signOut })}
        />
        <T v="xs" style={{ textAlign: 'center', marginTop: S[2] }}>Brandvaro CRM {Constants.expoConfig?.version || ''}, {api.mode === 'demo' ? 'demo data on this device' : 'connected'}</T>
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: S[4], padding: S[4], borderRadius: R.md, backgroundColor: C.ink2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line2 },
  icon: { width: 34, height: 34, borderRadius: R.sm, backgroundColor: C.goldA08, alignItems: 'center', justifyContent: 'center' },
});
