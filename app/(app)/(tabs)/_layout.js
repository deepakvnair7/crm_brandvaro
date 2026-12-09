import React from 'react';
import { Tabs } from 'expo-router';
import { useSession } from '../../../src/lib/session';
import { useQuery } from '../../../src/lib/query';
import { api, key } from '../../../src/data/api';
import { tabsFor } from '../../../src/config/roles';
import { Icon } from '../../../src/ui/Icon';
import { C, F } from '../../../src/theme/tokens';

// Bottom tabs follow the role's daily work; screens a role can't use are hidden (href: null)
// and still refuse access themselves if reached by a link.
export default function TabsLayout() {
  const { user } = useSession();
  const visible = tabsFor(user);
  const nav = useQuery(key('nav'), () => api.navCounts(), { staleTime: 60_000 });
  const n = nav.data || {};
  const badge = (v) => (v ? (v > 99 ? '99+' : v) : undefined);
  const TABS = [
    { name: 'index', title: 'Home', icon: 'home' },
    { name: 'leads', title: 'Leads', icon: 'inbox', badge: n.newLeads, a11y: n.newLeads ? `Leads, ${n.newLeads} new` : 'Leads' },
    { name: 'follow-ups', title: 'Follow-ups', icon: 'followup', badge: n.overdue, a11y: n.overdue ? `Follow-ups, ${n.overdue} overdue` : 'Follow-ups' },
    { name: 'pipeline', title: 'Pipeline', icon: 'pipeline' },
    { name: 'more', title: 'More', icon: 'menu' },
  ];
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.gold400,
        tabBarInactiveTintColor: C.text4,
        tabBarStyle: { backgroundColor: C.ink1, borderTopColor: C.line1 },
        tabBarLabelStyle: { fontFamily: F.uiM, fontSize: 11.5 },
        tabBarBadgeStyle: { backgroundColor: C.gold400, color: C.goldInk, fontFamily: F.uiB, fontSize: 10 },
        sceneStyle: { backgroundColor: C.ink0 },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            href: visible.includes(t.name) ? undefined : null,
            tabBarIcon: ({ color }) => <Icon name={t.icon} color={color} size={23} />,
            tabBarBadge: badge(t.badge),
            tabBarAccessibilityLabel: t.a11y || t.title,
          }}
        />
      ))}
    </Tabs>
  );
}
