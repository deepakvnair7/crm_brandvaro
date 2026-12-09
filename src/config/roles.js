// Role model. The UI hides what a role can't use, but every check is repeated in the
// data layer (adapter) — the UI is never the security boundary.

export const ROLES = {
  super_admin:     { label: 'Super Admin',     rank: 100, side: 'agency', home: 'agency',   blurb: 'Runs the whole agency: every client, staff member and integration.' },
  bdm:             { label: 'BDM',             rank: 80,  side: 'agency', home: 'agency',   blurb: 'Grows client accounts: performance, campaigns and reports for a portfolio.' },
  owner:           { label: 'Owner',           rank: 70,  side: 'client', home: 'business', blurb: 'Owns a client business: all branches, revenue and team.' },
  area_manager:    { label: 'Area Manager',    rank: 60,  side: 'client', home: 'business', blurb: 'Looks after a group of branches and their managers.' },
  manager:         { label: 'Manager',         rank: 50,  side: 'client', home: 'business', blurb: 'Runs one branch: leads, team and follow-up discipline.' },
  head_telecaller: { label: 'Head Telecaller', rank: 40,  side: 'client', home: 'team',     blurb: 'Distributes leads and keeps the calling team on pace.' },
  telecaller:      { label: 'Telecaller',      rank: 20,  side: 'client', home: 'personal', blurb: 'Calls assigned leads and keeps follow-ups on time.' },
  viewer:          { label: 'Viewer',          rank: 10,  side: 'client', home: 'business', blurb: 'Read-only view of results. Contact details stay hidden.' },
};
export const ROLE_KEYS = Object.keys(ROLES);

const ALL = ROLE_KEYS;
const MANAGERS = ['super_admin', 'bdm', 'owner', 'area_manager', 'manager'];
const LEAD_WORKERS = ['super_admin', 'owner', 'area_manager', 'manager', 'head_telecaller', 'telecaller'];

// permission -> roles that hold it
const MATRIX = {
  'lead.view':          ALL,
  'lead.create':        ['super_admin', 'owner', 'area_manager', 'manager', 'head_telecaller', 'telecaller'],
  'lead.edit':          LEAD_WORKERS,
  'lead.assign':        ['super_admin', 'owner', 'area_manager', 'manager', 'head_telecaller'],
  'lead.bulk':          ['super_admin', 'owner', 'area_manager', 'manager', 'head_telecaller'],
  'lead.export':        ['super_admin', 'bdm', 'owner', 'area_manager', 'manager'],
  'pii.view':           ['super_admin', 'owner', 'area_manager', 'manager', 'head_telecaller', 'telecaller'],
  'followup.manage':    LEAD_WORKERS,
  'pipeline.view':      ALL,
  'calendar.view':      ALL,
  'comms.view':         ['super_admin', 'bdm', 'owner', 'area_manager', 'manager', 'head_telecaller', 'telecaller'],
  'comms.send':         LEAD_WORKERS,
  'comms.templates':    ['super_admin', 'bdm', 'owner', 'manager'],
  'analytics.view':     ['super_admin', 'bdm', 'owner', 'area_manager', 'manager', 'head_telecaller', 'viewer'],
  'campaigns.view':     ['super_admin', 'bdm', 'owner', 'area_manager', 'manager', 'viewer'],
  'insights.view':      ['super_admin', 'bdm', 'owner', 'area_manager', 'manager', 'head_telecaller'],
  'reports.view':       ['super_admin', 'bdm', 'owner', 'area_manager', 'manager', 'head_telecaller', 'viewer'],
  'reports.export':     ['super_admin', 'bdm', 'owner', 'area_manager', 'manager'],
  'clients.view':       ['super_admin', 'bdm', 'owner', 'area_manager'],
  'staff.view':         ['super_admin', 'bdm', 'owner', 'area_manager', 'manager', 'head_telecaller'],
  'staff.manage':       ['super_admin', 'owner', 'area_manager', 'manager'],
  'availability.team':  ['super_admin', 'owner', 'area_manager', 'manager', 'head_telecaller'],
  'availability.self':  ['area_manager', 'manager', 'head_telecaller', 'telecaller'],
  'integrations.view':  ['super_admin', 'bdm'],
  'integrations.manage':['super_admin'],
  'routing.manage':     ['super_admin', 'owner', 'manager'],
  'settings.workspace': ['super_admin', 'owner'],
};

export function can(user, perm) {
  if (!user) return false;
  const roles = MATRIX[perm];
  return !!roles && roles.includes(user.role);
}

// Roles a user may create or edit: strictly below their own rank, same side unless agency.
export function assignableRoles(user) {
  const me = ROLES[user.role];
  return ROLE_KEYS.filter((r) => {
    const R = ROLES[r];
    if (R.rank >= me.rank) return false;
    if (me.side === 'client' && R.side === 'agency') return false;
    return true;
  });
}

// Navigation, filtered per role. Order is the order of daily use.
export const NAV = [
  { group: 'Work', items: [
    { path: '/', label: 'Dashboard', icon: 'dashboard', perm: 'lead.view' },
    { path: '/leads', label: 'Lead inbox', icon: 'inbox', perm: 'lead.view', badge: 'newLeads' },
    { path: '/pipeline', label: 'Pipeline', icon: 'pipeline', perm: 'pipeline.view' },
    { path: '/follow-ups', label: 'Follow-ups', icon: 'followup', perm: 'followup.manage', badge: 'overdue' },
    { path: '/calendar', label: 'Calendar', icon: 'calendar', perm: 'calendar.view' },
    { path: '/messages', label: 'Messages', icon: 'message', perm: 'comms.view' },
  ] },
  { group: 'Growth', items: [
    { path: '/analytics', label: 'Analytics', icon: 'chart', perm: 'analytics.view' },
    { path: '/campaigns', label: 'Campaigns', icon: 'campaign', perm: 'campaigns.view' },
    { path: '/insights', label: 'Insights', icon: 'sparkle', perm: 'insights.view' },
    { path: '/reports', label: 'Reports', icon: 'report', perm: 'reports.view' },
  ] },
  { group: 'Organisation', items: [
    { path: '/clients', label: 'Clients', icon: 'building', perm: 'clients.view' },
    { path: '/team', label: 'Team', icon: 'users', perm: 'staff.view' },
    { path: '/integrations', label: 'Integrations', icon: 'plug', perm: 'integrations.view' },
    { path: '/notifications', label: 'Notifications', icon: 'bell', perm: 'lead.view' },
    { path: '/settings', label: 'Settings', icon: 'settings', perm: 'lead.view' },
  ] },
];

// Bottom tabs: Home, Leads and More are fixed; the two middle tabs follow the role's daily work.
// Each key is a screen inside app/(app)/(tabs).
export function tabsFor(user) {
  if (user.role === 'telecaller' || user.role === 'head_telecaller') return ['index', 'leads', 'follow-ups', 'pipeline', 'more'];
  if (user.role === 'viewer') return ['index', 'leads', 'pipeline', 'more'];
  if (user.role === 'bdm') return ['index', 'leads', 'pipeline', 'more'];
  return ['index', 'leads', 'follow-ups', 'pipeline', 'more'];
}
