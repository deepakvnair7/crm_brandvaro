// The only module screens talk to. It binds the signed-in user and the selected client
// workspace to every call. To go live, replace createDemoBackend() with an HTTP adapter
// that implements the same functions against the existing Brandvaro backend (see README).
import { createDemoBackend } from './demo-backend';
import { invalidate } from '../lib/query';

let backend = null;
let ready = null;
const ctx = { userId: null, workspace: 'all' };

export function initBackend() {
  if (!ready) ready = createDemoBackend().then((b) => { backend = b; return b; });
  return ready;
}
export const getBackend = () => backend;
export function setApiContext(patch) { Object.assign(ctx, patch); }

const uid = () => ctx.userId;
const scoped = (f = {}) => {
  const out = { ...f };
  if (!out.client && ctx.workspace && ctx.workspace !== 'all') out.client = ctx.workspace;
  Object.keys(out).forEach((k) => (out[k] === undefined || out[k] === '' || out[k] === null) && delete out[k]);
  return out;
};

export const key = (name, params = {}) => `${name}:${ctx.userId}:${ctx.workspace}:${JSON.stringify(params)}`;

export const api = {
  get mode() { return backend?.mode || 'demo'; },
  on: (type, fn) => backend.events.on(type, fn),
  demoAccounts: () => backend.demoAccounts(),
  signIn: (id) => backend.signIn(id),
  me: () => backend.me(uid()),
  settings: () => backend.settings(),
  setSettings: (p) => backend.setSettings(p),
  setSimulation: (on) => backend.setSimulation(on),
  resetDemo: () => backend.resetDemo(),
  isWiped: () => !!backend?.isWiped?.(),
  setOnline: (v) => backend?.setOnline(v),
  setForeground: (v) => backend?.setForeground(v),

  people: (f) => backend.people(uid(), scoped(f)),
  branches: (f) => backend.branches(uid(), scoped(f)),
  clients: () => backend.clients(uid()),

  leads: (f, page) => backend.listLeads(uid(), scoped(f), page),
  exportLeads: (f) => backend.exportLeads(uid(), scoped(f)),
  lead: (id) => backend.getLead(uid(), id),
  createLead: (d) => backend.createLead(uid(), d),
  setStatus: (id, s, o) => backend.setStatus(uid(), id, s, o),
  addNote: (id, t) => backend.addNote(uid(), id, t),
  logCall: (id, o) => backend.logCall(uid(), id, o),
  assign: (ids, owner) => backend.assign(uid(), ids, owner),
  restoreOwners: (prev) => backend.restoreOwners(uid(), prev),
  bulkStatus: (ids, s) => backend.bulkStatus(uid(), ids, s),
  restoreStatuses: (prev) => backend.restoreStatuses(uid(), prev),
  search: (q) => backend.search(uid(), q, scoped({})),
  navCounts: () => backend.navCounts(uid(), scoped({})),

  followups: (f) => backend.listFollowups(uid(), scoped(f)),
  scheduleFollowup: (leadId, d) => backend.scheduleFollowup(uid(), leadId, d),
  completeFollowup: (id, d) => backend.completeFollowup(uid(), id, d),
  rescheduleFollowup: (id, t) => backend.rescheduleFollowup(uid(), id, t),
  cancelFollowup: (id) => backend.cancelFollowup(uid(), id),
  calendar: (f) => backend.calendar(uid(), scoped(f)),

  dashboard: (f) => backend.dashboard(uid(), scoped(f)),
  analytics: (f) => backend.analytics(uid(), scoped(f)),
  campaigns: (f) => backend.campaigns(uid(), scoped(f)),
  insights: () => backend.insights(uid(), scoped({})),
  report: (f) => backend.report(uid(), scoped(f)),

  team: (f) => backend.team(uid(), scoped(f)),
  setAvailability: (id, v) => backend.setAvailability(uid(), id, v),
  saveStaff: (d) => backend.saveStaff(uid(), d),
  deactivateStaff: (id) => backend.deactivateStaff(uid(), id),
  impactOfDeactivation: (id) => backend.impactOfDeactivation(uid(), id),

  templates: () => backend.templates(uid()),
  saveTemplate: (t) => backend.saveTemplate(uid(), t),
  messages: (f) => backend.messages(uid(), scoped(f)),
  sendMessage: (leadId, d) => backend.sendMessage(uid(), leadId, d),

  notifications: (f) => backend.notifications(uid(), f),
  markRead: (ids) => backend.markRead(uid(), ids),

  integrations: () => backend.integrations(uid(), scoped({})),
  connectIntegration: (id, creds) => backend.connectIntegration(uid(), id, creds),
  disconnectIntegration: (id) => backend.disconnectIntegration(uid(), id),
  testIntegration: (id) => backend.testIntegration(uid(), id),

  routing: () => backend.routing(uid(), scoped({})),
  saveRouting: (cid, r) => backend.saveRouting(uid(), cid, r),
};

// After any write, mark dependent data stale; mounted screens refetch quietly.
const AREAS = ['leads', 'lead:', 'dash', 'fups', 'cal', 'team', 'analytics', 'insights', 'report', 'camps', 'nav', 'notif', 'msgs', 'pipe', 'people', 'routing', 'integ', 'tpl'];
export function afterWrite(...areas) { invalidate(...(areas.length ? areas : AREAS)); }
export const invalidateAll = () => invalidate(...AREAS);
