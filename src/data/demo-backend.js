// On-device demo backend. It mirrors what the production backend enforces:
//  • multi-client isolation (every read/write is scoped by client → branch → owner)
//  • role permissions and ownership rules, re-checked on every call
//  • contact masking for roles without PII access
//  • routing that respects availability, and the follow-up lifecycle
// Replace this module with an HTTP adapter exposing the same functions to go live (see README).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generate } from './seed';
import { createEmitter } from './emitter';
import { can, ROLES, assignableRoles } from '../config/roles';
import { STATUS, OPEN_STATUSES, SOURCE, LOST_REASONS, FOLLOWUP_TYPE, SLA_FIRST_RESPONSE_MIN, tempOf } from '../config/vocabulary';
import { dateTime } from '../lib/format';

const STORE_KEY = 'bv.demo.v2';
const MIN = 6e4, HOUR = 36e5, DAY = 864e5;
const OPEN = new Set(OPEN_STATUSES);
const SLA = SLA_FIRST_RESPONSE_MIN * MIN;

export class ApiError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (arr) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const sod = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

async function loadPersisted() {
  try {
    const p = JSON.parse(await AsyncStorage.getItem(STORE_KEY));
    if (p && p.v === 2) return p;
  } catch { /* first run or unreadable — start clean */ }
  return { v: 2, leads: {}, newLeads: [], fups: {}, newFups: [], acts: {}, msgs: [], staff: {}, newStaff: [], integ: {}, routing: {}, tpl: {}, newTpl: [], read: {}, notifs: [], settings: { latency: true, failRate: 0, simulate: false }, seq: 1 };
}

export async function createDemoBackend() {
  const db = generate();
  const P = await loadPersisted();
  const NOW0 = db.now;
  let saveTimer;
  let wiped = false; // set by resetDemo: nothing more is saved until the app restarts
  const save = () => { if (wiped) return; clearTimeout(saveTimer); saveTimer = setTimeout(() => { AsyncStorage.setItem(STORE_KEY, JSON.stringify(P)).catch(() => {}); }, 400); };
  const nextId = (p) => `${p}${Date.now().toString(36)}${(P.seq++).toString(36)}`;
  const events = createEmitter();
  const emit = (type, detail) => events.emit(type, detail);
  let online = true;     // fed by NetInfo
  let foreground = true; // fed by AppState

  // ---------- apply persisted changes ----------
  db.leads.unshift(...P.newLeads);
  for (const l of db.leads) { const p = P.leads[l.id]; if (p) Object.assign(l, p); }
  db.followups.push(...P.newFups);
  for (const f of db.followups) { const p = P.fups[f.id]; if (p) Object.assign(f, p); }
  db.staff.push(...P.newStaff);
  for (const u of db.staff) { const p = P.staff[u.id]; if (p) Object.assign(u, p); }
  for (const i of db.integrations) { const p = P.integ[i.id]; if (p) Object.assign(i, p); }
  for (const [cid, p] of Object.entries(P.routing)) Object.assign(db.routing[cid], p);
  db.templates.push(...P.newTpl);
  for (const t of db.templates) { const p = P.tpl[t.id]; if (p) Object.assign(t, p); }
  db.messages.unshift(...P.msgs);

  // ---------- indexes ----------
  const byId = new Map(), byClient = new Map(), byBranch = new Map(), byOwner = new Map();
  const fByLead = new Map(), fByOwner = new Map();
  const staffById = new Map(), clientById = new Map(db.clients.map((c) => [c.id, c])), branchById = new Map(db.branches.map((b) => [b.id, b]));
  const campaignById = new Map(db.campaigns.map((k) => [k.id, k]));
  const push = (m, k, v) => { let a = m.get(k); if (!a) m.set(k, (a = [])); a.push(v); };

  function indexLeads() {
    byId.clear(); byClient.clear(); byBranch.clear(); byOwner.clear();
    for (const l of db.leads) { byId.set(l.id, l); push(byClient, l.clientId, l); push(byBranch, l.branchId, l); push(byOwner, l.ownerId || '_none', l); }
  }
  function indexFollowups() {
    fByLead.clear(); fByOwner.clear();
    for (const f of db.followups) { push(fByLead, f.leadId, f); push(fByOwner, f.ownerId || '_none', f); }
  }
  function indexStaff() { staffById.clear(); for (const u of db.staff) staffById.set(u.id, u); }
  indexLeads(); indexFollowups(); indexStaff();

  // ---------- settings / transport ----------
  const settings = P.settings;
  async function call(fn, { write = false } = {}) {
    if (wiped && write) throw new ApiError('reset', 'Demo data was reset. Close and reopen the app to start again.');
    if (!online) throw new ApiError('offline', 'You’re offline.');
    if (settings.latency) await sleep(write ? 260 + Math.random() * 260 : 140 + Math.random() * 280);
    if (settings.failRate && Math.random() < settings.failRate) throw new ApiError('network', 'The server didn’t respond in time.');
    return fn();
  }

  // ---------- scope ----------
  function userOf(id) { const u = staffById.get(id); if (!u || !u.active) throw new ApiError('auth', 'Your session has ended. Sign in again.'); return u; }
  function scopeOf(user, client) {
    let s;
    switch (user.role) {
      case 'super_admin': s = { clients: null, branches: null, owner: null }; break;
      case 'bdm': s = { clients: new Set(user.clientIds), branches: null, owner: null }; break;
      case 'owner': s = { clients: new Set([user.clientId]), branches: null, owner: null }; break;
      case 'area_manager': case 'viewer': s = { clients: new Set([user.clientId]), branches: new Set(user.branchIds), owner: null }; break;
      case 'manager': case 'head_telecaller': s = { clients: new Set([user.clientId]), branches: new Set([user.branchId]), owner: null }; break;
      case 'telecaller': s = { clients: new Set([user.clientId]), branches: new Set([user.branchId]), owner: user.id }; break;
      default: s = { clients: new Set(), branches: new Set(), owner: null };
    }
    if (client && client !== 'all') {
      if (s.clients && !s.clients.has(client)) s = { clients: new Set(), branches: new Set(), owner: s.owner };
      else s = { ...s, clients: new Set([client]) };
    }
    return s;
  }
  const inScope = (s, rec) => (!s.clients || s.clients.has(rec.clientId)) && (!s.branches || s.branches.has(rec.branchId)) && (!s.owner || rec.ownerId === s.owner);
  function scopedLeads(s) {
    if (s.owner) return (byOwner.get(s.owner) || []).filter((l) => inScope(s, l)).sort((a, b) => b.createdAt - a.createdAt);
    if (s.branches) return [...s.branches].flatMap((b) => byBranch.get(b) || []).filter((l) => !s.clients || s.clients.has(l.clientId)).sort((a, b) => b.createdAt - a.createdAt);
    if (s.clients) { const arr = [...s.clients].flatMap((c) => byClient.get(c) || []); return s.clients.size > 1 ? arr.sort((a, b) => b.createdAt - a.createdAt) : arr; }
    return db.leads;
  }
  const scopedFollowups = (s) => (s.owner ? (fByOwner.get(s.owner) || []) : db.followups).filter((f) => inScope(s, f));
  function scopedStaff(user, client) {
    const s = scopeOf(user, client);
    return db.staff.filter((u) => {
      if (u.role === 'super_admin' || u.role === 'bdm') return user.role === 'super_admin' && (!client || client === 'all');
      if (s.clients && !s.clients.has(u.clientId)) return false;
      if (s.branches) {
        if (u.branchId) return s.branches.has(u.branchId);
        if (u.branchIds) return u.branchIds.some((b) => s.branches.has(b)) && ROLES[u.role].rank < ROLES[user.role].rank;
        return false;
      }
      return true;
    });
  }
  const clientsFor = (user) => { const s = scopeOf(user); return db.clients.filter((c) => !s.clients || s.clients.has(c.id)); };
  const branchesFor = (user, client) => { const s = scopeOf(user, client); return db.branches.filter((b) => (!s.clients || s.clients.has(b.clientId)) && (!s.branches || s.branches.has(b.id))); };

  // ---------- presentation ----------
  const mask = (p) => { const d = (p || '').replace(/\D/g, ''); return d.length < 6 ? '' : `+${d.slice(0, 2)} ${d.slice(2, 4)}••• ••${d.slice(-3)}`; };
  const maskE = (e) => { if (!e) return ''; const [u, dom] = e.split('@'); return `${u[0]}•••@${dom}`; };
  function present(user, l) {
    const pii = can(user, 'pii.view');
    const o = l.ownerId ? staffById.get(l.ownerId) : null;
    return {
      ...l, phone: pii ? l.phone : mask(l.phone), email: pii ? l.email : maskE(l.email), masked: !pii,
      ownerName: o ? o.name : null, clientName: clientById.get(l.clientId)?.name, clientCode: clientById.get(l.clientId)?.code,
      branchName: branchById.get(l.branchId)?.city, temp: tempOf(l.score),
      untouched: l.status === 'new' && !l.firstResponseAt,
      slaBreached: isBreached(l, Date.now()),
      campaignName: l.campaignId ? campaignById.get(l.campaignId)?.name : null,
    };
  }
  const isBreached = (l, now) => (l.firstResponseAt ? l.firstResponseAt - l.createdAt > SLA : (l.status === 'new' && now - l.createdAt > SLA));
  const responseMin = (l) => (l.firstResponseAt ? (l.firstResponseAt - l.createdAt) / MIN : null);

  // ---------- lead filtering (indexed candidates → predicates → sort) ----------
  const rangeStart = (key, now) => ({ today: sod(now), '7d': now - 7 * DAY, '30d': now - 30 * DAY, '90d': now - 90 * DAY, '120d': now - 120 * DAY }[key] ?? null);
  function predicates(user, f, now, { skip } = {}) {
    const ps = [];
    const csv = (v) => new Set(String(v).split(',').filter(Boolean));
    if (f.status && skip !== 'status') { const s = csv(f.status); ps.push((l) => s.has(l.status)); }
    if (f.source) { const s = csv(f.source); ps.push((l) => s.has(l.source)); }
    if (f.branch) { const s = csv(f.branch); ps.push((l) => s.has(l.branchId)); }
    if (f.campaign) ps.push((l) => l.campaignId === f.campaign);
    if (f.owner) {
      const o = f.owner === 'me' ? user.id : f.owner;
      ps.push(o === 'unassigned' ? (l) => !l.ownerId : (l) => l.ownerId === o);
    }
    if (f.temp) { const s = csv(f.temp); ps.push((l) => s.has(tempOf(l.score))); }
    if (f.created) { const t = rangeStart(f.created, now); if (t) ps.push((l) => l.createdAt >= t); }
    if (f.changed) { const t = rangeStart(f.changed, now); if (t) ps.push((l) => l.statusAt >= t); }
    if (f.open === '1') ps.push((l) => OPEN.has(l.status));
    if (f.reached === '0') ps.push((l) => !l.firstResponseAt);
    if (f.reached === '1') ps.push((l) => !!l.firstResponseAt);
    if (f.lostReason) ps.push((l) => l.lostReason === f.lostReason);
    if (f.untouched === '1') ps.push((l) => l.status === 'new' && !l.firstResponseAt && now - l.createdAt > SLA);
    if (f.sla === 'breached') ps.push((l) => isBreached(l, now));
    if (f.stale) { const h = Number(f.stale) * HOUR; ps.push((l) => OPEN.has(l.status) && now - l.lastActivityAt > h); }
    if (f.followup === 'overdue') ps.push((l) => l.nextFollowUpAt && l.nextFollowUpAt < now && OPEN.has(l.status));
    if (f.followup === 'today') { const e = sod(now) + DAY; ps.push((l) => l.nextFollowUpAt && l.nextFollowUpAt >= sod(now) && l.nextFollowUpAt < e); }
    if (f.followup === 'none') ps.push((l) => OPEN.has(l.status) && l.status !== 'new' && !l.nextFollowUpAt);
    if (f.tag) ps.push((l) => l.tags?.includes(f.tag));
    if (f.q) {
      const q = String(f.q).trim().toLowerCase();
      const digits = q.replace(/\D/g, '');
      const pii = can(user, 'pii.view');
      ps.push((l) => l.name.toLowerCase().includes(q) || l.id.toLowerCase().includes(q) || (pii && digits.length >= 4 && l.phone.includes(digits)) || (pii && l.email && l.email.includes(q)));
    }
    return ps;
  }
  const SORTS = {
    newest: null,
    oldest: (a, b) => a.createdAt - b.createdAt,
    score: (a, b) => b.score - a.score || b.createdAt - a.createdAt,
    activity: (a, b) => b.lastActivityAt - a.lastActivityAt,
    followup: (a, b) => (a.nextFollowUpAt || Infinity) - (b.nextFollowUpAt || Infinity),
    name: (a, b) => a.name.localeCompare(b.name),
    value: (a, b) => b.value - a.value,
  };
  const resultCache = new Map();
  let version = 0;
  function query(user, f) {
    const key = `${version}|${user.id}|${JSON.stringify(f)}`;
    const hit = resultCache.get(key);
    if (hit) return hit;
    const now = Date.now();
    const s = scopeOf(user, f.client);
    const base = scopedLeads(s);
    const ps = predicates(user, f, now);
    let out = ps.length ? base.filter((l) => ps.every((p) => p(l))) : base.slice();
    if (SORTS[f.sort]) out.sort(SORTS[f.sort]);
    // facet counts by status, ignoring the status filter itself
    const psNoStatus = predicates(user, f, now, { skip: 'status' });
    const statusCounts = {};
    for (const l of base) if (psNoStatus.every((p) => p(l))) statusCounts[l.status] = (statusCounts[l.status] || 0) + 1;
    const res = { ids: out, statusCounts };
    resultCache.set(key, res);
    if (resultCache.size > 60) resultCache.delete(resultCache.keys().next().value);
    return res;
  }
  const bump = () => { version++; resultCache.clear(); };

  // ---------- permission helpers ----------
  function leadFor(user, id, { write = false } = {}) {
    const l = byId.get(id);
    if (!l) throw new ApiError('not_found', 'Lead not found.');
    if (!inScope(scopeOf(user), l)) throw new ApiError('not_found', 'Lead not found.'); // never reveal existence outside scope
    if (write) {
      if (!can(user, 'lead.edit')) throw new ApiError('forbidden', 'Your role can’t edit leads.');
      if (user.role === 'telecaller' && l.ownerId !== user.id) throw new ApiError('forbidden', 'Only the lead’s owner can update it.');
    }
    return l;
  }
  function patchLead(l, patch) {
    Object.assign(l, patch);
    P.leads[l.id] = { ...(P.leads[l.id] || {}), ...patch };
    bump(); save();
  }
  function patchFollowup(f, patch) { Object.assign(f, patch); P.fups[f.id] = { ...(P.fups[f.id] || {}), ...patch }; save(); }
  function addActivity(leadId, act) {
    const a = { id: nextId('a'), leadId, at: Date.now(), ...act };
    (P.acts[leadId] ||= []).unshift(a);
    save();
    return a;
  }
  function notify(userIds, n) {
    const at = Date.now();
    for (const uid of userIds) P.notifs.unshift({ id: nextId('n'), userId: uid, at, ...n });
    if (P.notifs.length > 400) P.notifs.length = 400;
    save();
    emit('notification', { userIds, ...n });
  }
  const managersOfBranch = (branchId, roles = ['head_telecaller', 'manager']) => db.staff.filter((u) => u.active && u.branchId === branchId && roles.includes(u.role));
  const openCount = (uid) => (byOwner.get(uid) || []).reduce((a, l) => a + (OPEN.has(l.status) ? 1 : 0), 0);
  function syncNextFollowUp(leadId) {
    const l = byId.get(leadId);
    const next = (fByLead.get(leadId) || []).filter((f) => f.status === 'scheduled').sort((a, b) => a.dueAt - b.dueAt)[0];
    patchLead(l, { nextFollowUpAt: next ? next.dueAt : null });
  }

  // ---------- routing (availability-aware) ----------
  function route(lead) {
    const rule = db.routing[lead.clientId];
    if (rule.mode === 'manual') return { ownerId: null, reason: 'Manual routing: waiting in the branch queue' };
    let pool = db.staff.filter((u) => u.active && u.role === 'telecaller' && u.branchId === lead.branchId);
    if (rule.respectAvailability) pool = pool.filter((u) => u.availability === 'available');
    if (!pool.length) return { ownerId: null, reason: 'Nobody available: sent to the head telecaller queue' };
    let owner;
    if (rule.mode === 'load_balanced') owner = pool.reduce((best, u) => (openCount(u.id) < openCount(best.id) ? u : best), pool[0]);
    else { owner = pool[rule.cursor % pool.length]; rule.cursor = (rule.cursor + 1) % 1e6; P.routing[lead.clientId] = { ...(P.routing[lead.clientId] || {}), cursor: rule.cursor }; }
    return { ownerId: owner.id, reason: rule.mode === 'load_balanced' ? 'Load-balanced to the least busy available telecaller' : 'Round robin to the next available telecaller' };
  }

  function insertLead(lead, actor) {
    db.leads.unshift(lead); P.newLeads.unshift(lead);
    byId.set(lead.id, lead);
    (byClient.get(lead.clientId) || byClient.set(lead.clientId, []).get(lead.clientId)).unshift(lead);
    (byBranch.get(lead.branchId) || byBranch.set(lead.branchId, []).get(lead.branchId)).unshift(lead);
    (byOwner.get(lead.ownerId || '_none') || byOwner.set(lead.ownerId || '_none', []).get(lead.ownerId || '_none')).unshift(lead);
    bump(); save();
    addActivity(lead.id, { type: 'created', actorId: actor?.id || null, text: actor ? `Added manually by ${actor.name}` : `Arrived from ${SOURCE[lead.source]?.label || lead.source}` });
  }

  // =====================================================================
  //  Public API — every function takes the signed-in user id first.
  // =====================================================================
  const api = {
    events,
    mode: 'demo',
    settings: () => ({ ...settings }),
    setSettings(patch) { Object.assign(settings, patch); save(); emit('settings', settings); },
    async resetDemo() {
      wiped = true;
      clearTimeout(saveTimer);
      api.setSimulation(false);
      await AsyncStorage.removeItem(STORE_KEY);
    },
    isWiped: () => wiped,
    setOnline(v) { online = !!v; },
    setForeground(v) { foreground = !!v; },

    demoAccounts() {
      const pickRole = (role, pred = () => true) => db.staff.find((u) => u.role === role && u.active && pred(u));
      const order = ['super_admin', 'bdm', 'owner', 'area_manager', 'manager', 'head_telecaller', 'telecaller', 'viewer'];
      return order.map((role) => {
        const u = pickRole(role, (x) => role === 'super_admin' || role === 'bdm' || x.clientId === 'c1');
        const where = u.clientIds ? u.clientIds.map((c) => clientById.get(c).name).join(', ') : u.clientId ? `${clientById.get(u.clientId).name}${u.branchId ? `, ${branchById.get(u.branchId).city}` : u.branchIds && role !== 'viewer' ? `, ${u.branchIds.map((b) => branchById.get(b).city).join(' and ')}` : ''}` : 'All clients';
        return { id: u.id, name: u.name, role, where };
      });
    },

    signIn: (uid) => call(() => {
      const u = userOf(uid);
      return { user: { ...u }, clients: clientsFor(u), branches: branchesFor(u) };
    }),

    me: (uid) => { const u = staffById.get(uid); return u && u.active ? { ...u } : null; },

    // ----- directory -----
    people: (uid, { client } = {}) => call(() => {
      const u = userOf(uid);
      const s = scopeOf(u, client);
      const list = u.role === 'telecaller' ? db.staff.filter((x) => x.branchId === u.branchId && x.clientId === u.clientId) : scopedStaff(u, client);
      return list.filter((x) => x.active && (!s.clients || !x.clientId || s.clients.has(x.clientId)))
        .map((x) => ({ id: x.id, name: x.name, role: x.role, branchId: x.branchId, clientId: x.clientId, availability: x.availability }));
    }),
    branches: (uid, { client } = {}) => call(() => branchesFor(userOf(uid), client)),
    clients: (uid) => call(() => clientsFor(userOf(uid))),

    // ----- leads -----
    listLeads: (uid, f = {}, { offset = 0, limit = 100 } = {}) => call(() => {
      const u = userOf(uid);
      const { ids, statusCounts } = query(u, f);
      return { total: ids.length, offset, rows: ids.slice(offset, offset + limit).map((l) => present(u, l)), statusCounts };
    }),

    exportLeads: (uid, f = {}) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'lead.export')) throw new ApiError('forbidden', 'Your role can’t export leads.');
      const { ids } = query(u, f);
      return ids.slice(0, 20000).map((l) => present(u, l));
    }),

    getLead: (uid, id) => call(() => {
      const u = userOf(uid);
      const l = leadFor(u, id);
      const fups = (fByLead.get(id) || []).slice().sort((a, b) => b.dueAt - a.dueAt);
      const canEdit = can(u, 'lead.edit') && (u.role !== 'telecaller' || l.ownerId === u.id);
      const assignees = can(u, 'lead.assign') ? db.staff.filter((x) => x.active && x.branchId === l.branchId && (x.role === 'telecaller' || x.role === 'head_telecaller'))
        .map((x) => ({ id: x.id, name: x.name, role: x.role, availability: x.availability, open: openCount(x.id) })) : [];
      return {
        lead: present(u, l),
        client: clientById.get(l.clientId), branch: branchById.get(l.branchId),
        owner: l.ownerId ? (({ id, name, role, availability }) => ({ id, name, role, availability }))(staffById.get(l.ownerId)) : null,
        campaign: l.campaignId ? campaignById.get(l.campaignId) : null,
        followups: fups.map((f) => ({ ...f, ownerName: staffById.get(f.ownerId)?.name })),
        timeline: timeline(u, l, fups),
        perms: { edit: canEdit, assign: can(u, 'lead.assign'), followup: canEdit && can(u, 'followup.manage'), message: canEdit && can(u, 'comms.send'), pii: can(u, 'pii.view') },
        assignees,
        templates: db.templates.filter((t) => !t.clientId || t.clientId === l.clientId),
        channels: { whatsapp: integ('whatsapp'), sms: integ('sms'), email: integ('email') },
      };
    }),

    createLead: (uid, data) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'lead.create')) throw new ApiError('forbidden', 'Your role can’t add leads.');
      const errors = {};
      const name = String(data.name || '').trim();
      const digits = String(data.phone || '').replace(/\D/g, '');
      const phone = digits.length === 10 ? `91${digits}` : digits.length === 12 && digits.startsWith('91') ? digits : null;
      if (name.length < 2) errors.name = 'Enter the lead’s name.';
      if (!phone) errors.phone = 'Enter a 10-digit mobile number.';
      if (data.email && !/^\S+@\S+\.\S+$/.test(data.email)) errors.email = 'Enter a valid email or leave it blank.';
      const b = branchById.get(data.branchId);
      const s = scopeOf(u);
      if (!b || !inScope({ ...s, owner: null }, { clientId: b.clientId, branchId: b.id })) errors.branchId = 'Choose a branch you work with.';
      if (!SOURCE[data.source]) errors.source = 'Choose where this lead came from.';
      if (Object.keys(errors).length) throw new ApiError('validation', 'Some details need fixing.', { fields: errors });
      const dup = (byClient.get(b.clientId) || []).find((l) => l.phone === phone);
      if (dup) {
        // Only reveal the existing record if the user is allowed to see it.
        const visible = inScope(s, dup);
        throw new ApiError('conflict', visible ? `This number already belongs to ${dup.name} (${dup.id}).` : 'This number already exists for this client. Ask your manager to check who owns it.', { existingId: visible ? dup.id : null });
      }
      const now = Date.now();
      const lead = {
        id: `BV-${String(200000 + db.leads.length + P.seq)}`, name, phone, email: (data.email || '').trim(), city: data.city || b.city,
        clientId: b.clientId, branchId: b.id, source: data.source, campaignId: null, status: 'new', statusAt: now, ownerId: null,
        score: 50, createdAt: now, firstResponseAt: null, lastActivityAt: now, value: clientById.get(b.clientId).deal, lostReason: null,
        nextFollowUpAt: null, interest: data.interest || clientById.get(b.clientId).product, tags: [],
      };
      let reason;
      if (u.role === 'telecaller' && data.assignToMe !== false) { lead.ownerId = u.id; reason = `Kept by ${u.name}`; }
      else { const r = route(lead); lead.ownerId = r.ownerId; reason = r.reason; }
      P.seq++;
      insertLead(lead, u);
      if (lead.ownerId) addActivity(lead.id, { type: 'assigned', actorId: null, text: `Assigned to ${staffById.get(lead.ownerId).name}. ${reason}.` });
      if (data.note) addActivity(lead.id, { type: 'note', actorId: u.id, text: String(data.note).slice(0, 2000) });
      if (lead.ownerId && lead.ownerId !== u.id) notify([lead.ownerId], { kind: 'assignment', title: `New lead assigned: ${lead.name}`, body: `${SOURCE[lead.source].label}, ${b.city}`, link: `/leads/${lead.id}` });
      if (!lead.ownerId) notify(managersOfBranch(b.id, ['head_telecaller']).map((x) => x.id), { kind: 'queue', title: `${lead.name} is waiting in the ${b.city} queue`, body: reason, link: `/leads/${lead.id}` });
      return { lead: present(u, lead), reason, ownerName: lead.ownerId ? staffById.get(lead.ownerId).name : null };
    }, { write: true }),

    setStatus: (uid, id, status, { lostReason, value, note } = {}) => call(() => {
      const u = userOf(uid);
      const l = leadFor(u, id, { write: true });
      if (!STATUS[status]) throw new ApiError('validation', 'Unknown status.');
      if (status === 'lost' && !LOST_REASONS.includes(lostReason)) throw new ApiError('validation', 'Choose why the lead was lost.', { fields: { lostReason: 'Choose a reason.' } });
      const prev = l.status;
      const now = Date.now();
      const patch = { status, statusAt: now, lastActivityAt: now, lostReason: status === 'lost' ? lostReason : null };
      if (status === 'converted' && value) patch.value = Math.max(0, Math.round(Number(value)));
      if (!l.firstResponseAt && status !== 'new' && status !== 'junk') patch.firstResponseAt = now;
      patchLead(l, patch);
      // closing a lead cancels its open follow-ups (lifecycle rule)
      if (!OPEN.has(status)) {
        for (const f of fByLead.get(id) || []) if (f.status === 'scheduled') patchFollowup(f, { status: 'cancelled', completedAt: now, outcome: `Lead marked ${STATUS[status].label.toLowerCase()}` });
        syncNextFollowUp(id);
      }
      addActivity(id, { type: 'status', actorId: u.id, text: `${STATUS[prev].label} → ${STATUS[status].label}${status === 'lost' ? ` (${lostReason})` : ''}`, meta: { from: prev, to: status } });
      if (note) addActivity(id, { type: 'note', actorId: u.id, text: String(note).slice(0, 2000) });
      return { lead: present(u, l), prev };
    }, { write: true }),

    addNote: (uid, id, text) => call(() => {
      const u = userOf(uid);
      const l = leadFor(u, id, { write: true });
      const t = String(text || '').trim();
      if (!t) throw new ApiError('validation', 'Write a note first.');
      patchLead(l, { lastActivityAt: Date.now() });
      return addActivity(id, { type: 'note', actorId: u.id, text: t.slice(0, 2000) });
    }, { write: true }),

    logCall: (uid, id, { outcome, minutes = 0, note } = {}) => call(() => {
      const u = userOf(uid);
      const l = leadFor(u, id, { write: true });
      const now = Date.now();
      const patch = { lastActivityAt: now };
      if (!l.firstResponseAt) patch.firstResponseAt = now;
      if (l.status === 'new') { patch.status = outcome === 'No answer' ? 'not_reachable' : 'contacted'; patch.statusAt = now; }
      patchLead(l, patch);
      addActivity(id, { type: 'call', actorId: u.id, text: `Call: ${outcome || 'logged'}${minutes ? `, ${minutes} min` : ''}${note ? `. ${note}` : ''}` });
      if (patch.status) addActivity(id, { type: 'status', actorId: u.id, text: `New → ${STATUS[patch.status].label}`, meta: { from: 'new', to: patch.status } });
      return { lead: present(u, l) };
    }, { write: true }),

    assign: (uid, ids, ownerId) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'lead.assign')) throw new ApiError('forbidden', 'Your role can’t assign leads.');
      const target = ownerId ? staffById.get(ownerId) : null;
      if (ownerId && (!target || !target.active)) throw new ApiError('validation', 'That person is no longer active.');
      const moved = [], skipped = [];
      const prevOwners = {};
      for (const id of ids) {
        const l = byId.get(id);
        if (!l || !inScope(scopeOf(u), l)) { skipped.push(id); continue; }
        if (target && target.branchId !== l.branchId) { skipped.push(id); continue; } // ownership stays within the branch
        prevOwners[id] = l.ownerId;
        const old = byOwner.get(l.ownerId || '_none'); if (old) old.splice(old.indexOf(l), 1);
        patchLead(l, { ownerId: target ? target.id : null });
        push(byOwner, l.ownerId || '_none', l);
        for (const f of fByLead.get(id) || []) if (f.status === 'scheduled' && target) patchFollowup(f, { ownerId: target.id });
        addActivity(id, { type: 'assigned', actorId: u.id, text: target ? `Assigned to ${target.name} by ${u.name}` : `Moved to the unassigned queue by ${u.name}` });
        moved.push(id);
      }
      indexFollowups();
      if (target && moved.length && target.id !== u.id) notify([target.id], { kind: 'assignment', title: moved.length === 1 ? `Lead assigned: ${byId.get(moved[0]).name}` : `${moved.length} leads assigned to you`, body: `By ${u.name}`, link: moved.length === 1 ? `/leads/${moved[0]}` : '/leads?owner=me&sort=newest' });
      return { moved, skipped, prevOwners, ownerName: target?.name || null };
    }, { write: true }),

    restoreOwners: (uid, prevOwners) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'lead.assign')) throw new ApiError('forbidden', 'Your role can’t assign leads.');
      for (const [id, owner] of Object.entries(prevOwners)) {
        const l = byId.get(id); if (!l || !inScope(scopeOf(u), l)) continue;
        patchLead(l, { ownerId: owner });
        addActivity(id, { type: 'assigned', actorId: u.id, text: 'Assignment undone' });
      }
      indexLeads(); indexFollowups();
      return true;
    }, { write: true }),

    bulkStatus: (uid, ids, status) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'lead.bulk')) throw new ApiError('forbidden', 'Your role can’t update leads in bulk.');
      if (status === 'lost') throw new ApiError('validation', 'Mark leads lost one at a time so each gets a reason.');
      const prev = {};
      for (const id of ids) {
        const l = byId.get(id); if (!l || !inScope(scopeOf(u), l)) continue;
        prev[id] = l.status;
        patchLead(l, { status, statusAt: Date.now(), lastActivityAt: Date.now() });
        addActivity(id, { type: 'status', actorId: u.id, text: `${STATUS[prev[id]].label} → ${STATUS[status].label} (bulk update)` });
      }
      return { count: Object.keys(prev).length, prev };
    }, { write: true }),

    restoreStatuses: (uid, prev) => call(() => {
      const u = userOf(uid);
      for (const [id, s] of Object.entries(prev)) { const l = byId.get(id); if (l && inScope(scopeOf(u), l)) { patchLead(l, { status: s }); addActivity(id, { type: 'status', actorId: u.id, text: 'Bulk update undone' }); } }
      return true;
    }, { write: true }),

    // ----- follow-ups -----
    scheduleFollowup: (uid, leadId, { type = 'call', dueAt, note = '' } = {}) => call(() => {
      const u = userOf(uid);
      const l = leadFor(u, leadId, { write: true });
      if (!can(u, 'followup.manage')) throw new ApiError('forbidden', 'Your role can’t schedule follow-ups.');
      if (!OPEN.has(l.status)) throw new ApiError('validation', 'Reopen the lead before scheduling a follow-up.');
      const t = Number(dueAt);
      if (!t || t < Date.now() - 5 * MIN) throw new ApiError('validation', 'Pick a time in the future.', { fields: { dueAt: 'Pick a time in the future.' } });
      if (!FOLLOWUP_TYPE[type]) throw new ApiError('validation', 'Choose a follow-up type.');
      const f = { id: nextId('f'), leadId, ownerId: l.ownerId || u.id, clientId: l.clientId, branchId: l.branchId, type, dueAt: t, status: 'scheduled', completedAt: null, outcome: null, note: String(note).slice(0, 500) };
      db.followups.push(f); P.newFups.push(f); push(fByLead, leadId, f); push(fByOwner, f.ownerId, f); save();
      syncNextFollowUp(leadId);
      if (l.status === 'new' || l.status === 'contacted' || l.status === 'interested') patchLead(l, { status: type === 'meeting' ? 'meeting' : 'follow_up', statusAt: Date.now(), firstResponseAt: l.firstResponseAt || Date.now() });
      addActivity(leadId, { type: 'followup', actorId: u.id, text: `${FOLLOWUP_TYPE[type].label} scheduled for ${dateTime(t)}${note ? `: ${note}` : ''}` });
      if (f.ownerId !== u.id) notify([f.ownerId], { kind: 'followup', title: `Follow-up scheduled with ${l.name}`, body: `By ${u.name}`, link: `/leads/${leadId}` });
      return f;
    }, { write: true }),

    completeFollowup: (uid, fid, { outcome, note = '' } = {}) => call(() => {
      const u = userOf(uid);
      const f = db.followups.find((x) => x.id === fid);
      if (!f) throw new ApiError('not_found', 'Follow-up not found.');
      leadFor(u, f.leadId, { write: true });
      if (f.status !== 'scheduled') throw new ApiError('conflict', 'This follow-up was already closed.');
      if (!outcome) throw new ApiError('validation', 'Choose an outcome.', { fields: { outcome: 'Choose an outcome.' } });
      const now = Date.now();
      patchFollowup(f, { status: 'done', completedAt: now, outcome, note: note || f.note });
      const l = byId.get(f.leadId);
      patchLead(l, { lastActivityAt: now, firstResponseAt: l.firstResponseAt || now });
      syncNextFollowUp(f.leadId);
      addActivity(f.leadId, { type: 'followup_done', actorId: u.id, text: `${FOLLOWUP_TYPE[f.type].label} done: ${outcome}${note ? `. ${note}` : ''}` });
      return { followup: f, lead: present(u, l) };
    }, { write: true }),

    rescheduleFollowup: (uid, fid, dueAt) => call(() => {
      const u = userOf(uid);
      const f = db.followups.find((x) => x.id === fid);
      if (!f) throw new ApiError('not_found', 'Follow-up not found.');
      leadFor(u, f.leadId, { write: true });
      if (f.status !== 'scheduled') throw new ApiError('conflict', 'This follow-up was already closed.');
      const t = Number(dueAt);
      if (!t || t < Date.now() - 5 * MIN) throw new ApiError('validation', 'Pick a time in the future.');
      const prev = f.dueAt;
      patchFollowup(f, { dueAt: t });
      syncNextFollowUp(f.leadId);
      addActivity(f.leadId, { type: 'followup', actorId: u.id, text: `${FOLLOWUP_TYPE[f.type].label} moved to ${dateTime(t)}` });
      return { followup: f, prev };
    }, { write: true }),

    cancelFollowup: (uid, fid) => call(() => {
      const u = userOf(uid);
      const f = db.followups.find((x) => x.id === fid);
      if (!f) throw new ApiError('not_found', 'Follow-up not found.');
      leadFor(u, f.leadId, { write: true });
      patchFollowup(f, { status: 'cancelled', completedAt: Date.now(), outcome: 'Cancelled' });
      syncNextFollowUp(f.leadId);
      addActivity(f.leadId, { type: 'followup', actorId: u.id, text: `${FOLLOWUP_TYPE[f.type].label} cancelled` });
      return f;
    }, { write: true }),

    listFollowups: (uid, { client, bucket = 'today', owner, branch, type, limit = 300 } = {}) => call(() => {
      const u = userOf(uid);
      const s = scopeOf(u, client);
      const now = Date.now(), t0 = sod(now), t1 = t0 + DAY;
      let all = scopedFollowups(s);
      if (owner) { const o = owner === 'me' ? u.id : owner; all = all.filter((f) => f.ownerId === o); }
      if (branch) all = all.filter((f) => f.branchId === branch);
      if (type) all = all.filter((f) => f.type === type);
      const B = {
        overdue: (f) => f.status === 'scheduled' && f.dueAt < now,
        today: (f) => f.status === 'scheduled' && f.dueAt >= now && f.dueAt < t1,
        upcoming: (f) => f.status === 'scheduled' && f.dueAt >= t1,
        done: (f) => (f.status === 'done' || f.status === 'missed') && (f.completedAt || f.dueAt) >= t0 - 6 * DAY,
      };
      const counts = Object.fromEntries(Object.entries(B).map(([k, p]) => [k, all.reduce((a, f) => a + (p(f) ? 1 : 0), 0)]));
      let rows = all.filter(B[bucket] || B.today);
      rows.sort(bucket === 'done' ? (a, b) => (b.completedAt || b.dueAt) - (a.completedAt || a.dueAt) : bucket === 'overdue' ? (a, b) => a.dueAt - b.dueAt : (a, b) => a.dueAt - b.dueAt);
      const total = rows.length;
      rows = rows.slice(0, limit).map((f) => {
        const l = byId.get(f.leadId);
        const pl = present(u, l);
        return { ...f, ownerName: staffById.get(f.ownerId)?.name, lead: { id: l.id, name: l.name, phone: pl.phone, status: l.status, score: l.score, clientName: pl.clientName, clientCode: pl.clientCode, branchName: pl.branchName, source: l.source } };
      });
      return { counts, rows, total };
    }),

    calendar: (uid, { client, from, to, owner } = {}) => call(() => {
      const u = userOf(uid);
      const s = scopeOf(u, client);
      let all = scopedFollowups(s).filter((f) => f.dueAt >= from && f.dueAt < to && f.status !== 'cancelled');
      if (owner) { const o = owner === 'me' ? u.id : owner; all = all.filter((f) => f.ownerId === o); }
      const days = {};
      for (const f of all) {
        const k = dayKey(f.dueAt);
        const d = (days[k] ||= { total: 0, meeting: 0, call: 0, whatsapp: 0, email: 0, overdue: 0, items: [] });
        d.total++; d[f.type]++;
        if (f.status === 'scheduled' && f.dueAt < Date.now()) d.overdue++;
        d.items.push(f);
      }
      for (const d of Object.values(days)) {
        d.items.sort((a, b) => a.dueAt - b.dueAt);
        d.items = d.items.slice(0, 60).map((f) => { const l = byId.get(f.leadId); return { ...f, leadName: l.name, leadStatus: l.status, clientCode: clientById.get(l.clientId).code, ownerName: staffById.get(f.ownerId)?.name }; });
      }
      return { days };
    }),

    // ----- dashboards & analytics (server-side aggregates over the scoped set) -----
    dashboard: (uid, { client, days = 30 } = {}) => call(() => {
      const u = userOf(uid);
      const s = scopeOf(u, client);
      const now = Date.now(), t0 = sod(now), from = now - days * DAY, prevFrom = from - days * DAY, w0 = now - 7 * DAY;
      const leads = scopedLeads(s);
      const k = { newToday: 0, newWeek: 0, newWeekPrev: 0, untouched: 0, unassigned: 0, open: 0, created: 0, createdPrev: 0, converted: 0, convertedPrev: 0, cohortConv: 0, cohortConvPrev: 0, revenue: 0, revenuePrev: 0, breached: 0, stale: 0 };
      const resp = [], respPrev = [];
      const series = new Map();
      for (let i = days - 1; i >= 0; i--) series.set(dayKey(t0 - i * DAY), { t: t0 - i * DAY, leads: 0, converted: 0 });
      const statusOpen = {}, src = {}, funnelC = [0, 0, 0, 0, 0];
      const reached = new Set(['contacted', 'interested', 'follow_up', 'meeting', 'negotiation', 'converted']);
      const interested = new Set(['interested', 'follow_up', 'meeting', 'negotiation', 'converted']);
      const meetingPlus = new Set(['meeting', 'negotiation', 'converted']);
      const perOwner = new Map(), perClient = new Map(), perBranch = new Map();
      const hours = new Array(24).fill(0);
      for (const l of leads) {
        const open = OPEN.has(l.status);
        if (l.createdAt >= t0) { k.newToday++; hours[new Date(l.createdAt).getHours()]++; }
        if (l.createdAt >= w0) k.newWeek++; else if (l.createdAt >= w0 - 7 * DAY) k.newWeekPrev++;
        if (l.status === 'new' && !l.firstResponseAt && now - l.createdAt > SLA) k.untouched++;
        if (!l.ownerId && open) k.unassigned++;
        if (open) { k.open++; statusOpen[l.status] = (statusOpen[l.status] || 0) + 1; if (now - l.lastActivityAt > 72 * HOUR) k.stale++; }
        const isConv = l.status === 'converted';
        if (isConv && l.statusAt >= from) { k.converted++; k.revenue += l.value; const sk = series.get(dayKey(l.statusAt)); if (sk) sk.converted++; }
        else if (isConv && l.statusAt >= prevFrom && l.statusAt < from) { k.convertedPrev++; k.revenuePrev += l.value; }
        if (l.createdAt >= from) {
          k.created++;
          const sk = series.get(dayKey(l.createdAt)); if (sk) sk.leads++;
          if (isConv) k.cohortConv++;
          const r = responseMin(l); if (r != null) resp.push(r);
          if (isBreached(l, now)) k.breached++;
          funnelC[0]++; if (reached.has(l.status)) funnelC[1]++; if (interested.has(l.status)) funnelC[2]++; if (meetingPlus.has(l.status)) funnelC[3]++; if (isConv) funnelC[4]++;
          const so = (src[l.source] ||= { leads: 0, converted: 0 }); so.leads++; if (isConv) so.converted++;
          const pc = (perClient.get(l.clientId) || perClient.set(l.clientId, { leads: 0, converted: 0, revenue: 0, resp: [], untouched: 0 }).get(l.clientId));
          pc.leads++; if (isConv) { pc.converted++; pc.revenue += l.value; } if (r != null) pc.resp.push(r);
          const pb = (perBranch.get(l.branchId) || perBranch.set(l.branchId, { leads: 0, converted: 0, resp: [] }).get(l.branchId));
          pb.leads++; if (isConv) pb.converted++; if (r != null) pb.resp.push(r);
        } else if (l.createdAt >= prevFrom) {
          k.createdPrev++; if (isConv) k.cohortConvPrev++;
          const r = responseMin(l); if (r != null) respPrev.push(r);
        }
        if (l.status === 'new' && !l.firstResponseAt && now - l.createdAt > SLA) { const pc = perClient.get(l.clientId); if (pc) pc.untouched++; }
        if (l.ownerId) {
          const po = (perOwner.get(l.ownerId) || perOwner.set(l.ownerId, { open: 0, converted: 0, created: 0, resp: [], revenue: 0 }).get(l.ownerId));
          if (open) po.open++;
          if (l.createdAt >= from) { po.created++; const r = responseMin(l); if (r != null) po.resp.push(r); }
          if (isConv && l.statusAt >= from) { po.converted++; po.revenue += l.value; }
        }
      }
      // follow-ups
      const fups = scopedFollowups(s);
      let overdue = 0, dueToday = 0, doneOnTime = 0, closed = 0;
      const ownerOverdue = new Map();
      const agenda = [];
      for (const f of fups) {
        if (f.status === 'scheduled') {
          if (f.dueAt < now) { overdue++; ownerOverdue.set(f.ownerId, (ownerOverdue.get(f.ownerId) || 0) + 1); }
          else if (f.dueAt < t0 + DAY) dueToday++;
          if (f.ownerId === u.id && f.dueAt < t0 + DAY) agenda.push(f);
        } else if ((f.status === 'done' || f.status === 'missed') && f.dueAt >= from) {
          closed++; if (f.status === 'done' && f.completedAt - f.dueAt <= 2 * HOUR) doneOnTime++;
        }
      }
      agenda.sort((a, b) => a.dueAt - b.dueAt);
      const team = [...perOwner.entries()].map(([id, v]) => {
        const p = staffById.get(id);
        return { id, name: p?.name, role: p?.role, availability: p?.availability, branch: branchById.get(p?.branchId)?.city, open: v.open, converted: v.converted, revenue: v.revenue, created: v.created, rate: v.created ? v.converted / v.created : 0, response: median(v.resp), overdue: ownerOverdue.get(id) || 0, target: p?.target };
      }).filter((x) => x.name).sort((a, b) => b.converted - a.converted || b.rate - a.rate);
      const clients = [...perClient.entries()].map(([id, v]) => ({ id, name: clientById.get(id).name, code: clientById.get(id).code, industry: clientById.get(id).industry, leads: v.leads, converted: v.converted, rate: v.leads ? v.converted / v.leads : 0, revenue: v.revenue, response: median(v.resp), untouched: v.untouched })).sort((a, b) => b.leads - a.leads);
      const branches = [...perBranch.entries()].map(([id, v]) => ({ id, name: branchById.get(id).city, client: clientById.get(branchById.get(id).clientId).code, leads: v.leads, converted: v.converted, rate: v.leads ? v.converted / v.leads : 0, response: median(v.resp) })).sort((a, b) => b.leads - a.leads);
      const myNew = u.role === 'telecaller' ? (byOwner.get(u.id) || []).filter((l) => l.status === 'new' && inScope(s, l)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 8).map((l) => present(u, l)) : [];
      const me = perOwner.get(u.id);
      return {
        days, kpis: { ...k, responseMedian: median(resp), responseMedianPrev: median(respPrev), overdue, dueToday, compliance: closed ? doneOnTime / closed : null, rate: k.created ? k.cohortConv / k.created : 0, ratePrev: k.createdPrev ? k.cohortConvPrev / k.createdPrev : 0 },
        series: [...series.values()], statusOpen, funnel: funnelC,
        sources: Object.entries(src).map(([key, v]) => ({ key, label: SOURCE[key]?.label || key, ...v, rate: v.leads ? v.converted / v.leads : 0 })).sort((a, b) => b.leads - a.leads),
        team: team.slice(0, 50), clients, branches, hoursToday: hours,
        agenda: agenda.slice(0, 40).map((f) => { const l = byId.get(f.leadId); return { ...f, lead: present(u, l) }; }),
        myNew, me: me ? { ...me, response: median(me.resp), target: u.target } : null,
      };
    }),

    analytics: (uid, { client, branch, days = 30 } = {}) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'analytics.view')) throw new ApiError('forbidden', 'Your role can’t view analytics.');
      const s = scopeOf(u, client);
      const now = Date.now(), from = now - days * DAY, t0 = sod(now);
      let leads = scopedLeads(s).filter((l) => l.createdAt >= from);
      if (branch) leads = leads.filter((l) => l.branchId === branch);
      const bySrc = {}, heat = Array.from({ length: 7 }, () => new Array(24).fill(0));
      const buckets = [['Under 5 min', 0, 5], ['5–15 min', 5, 15], ['15–60 min', 15, 60], ['1–4 hours', 60, 240], ['4–24 hours', 240, 1440], ['Over a day', 1440, Infinity]].map(([label, a, b]) => ({ label, a, b, n: 0 }));
      let never = 0, reachedN = 0, conv = 0, revenue = 0; const resp = [];
      const series = new Map();
      for (let i = days - 1; i >= 0; i--) series.set(dayKey(t0 - i * DAY), { t: t0 - i * DAY, leads: 0, converted: 0 });
      const lost = {};
      for (const l of leads) {
        const so = (bySrc[l.source] ||= { leads: 0, reached: 0, converted: 0, revenue: 0, resp: [], junk: 0 });
        so.leads++;
        const r = responseMin(l);
        if (r != null) { so.resp.push(r); resp.push(r); so.reached++; reachedN++; const b = buckets.find((x) => r >= x.a && r < x.b); if (b) b.n++; } else never++;
        if (l.status === 'converted') { so.converted++; so.revenue += l.value; conv++; revenue += l.value; }
        if (l.status === 'junk') so.junk++;
        if (l.status === 'lost' && l.lostReason) lost[l.lostReason] = (lost[l.lostReason] || 0) + 1;
        const d = new Date(l.createdAt); heat[(d.getDay() + 6) % 7][d.getHours()]++;
        const sk = series.get(dayKey(l.createdAt)); if (sk) { sk.leads++; if (l.status === 'converted') sk.converted++; }
      }
      const camps = db.campaigns.filter((k) => !s.clients || s.clients.has(k.clientId));
      const spend = camps.reduce((a, k) => a + spendInRange(k, from, now), 0);
      return {
        days, totals: { leads: leads.length, reached: reachedN, reachRate: leads.length ? reachedN / leads.length : 0, converted: conv, rate: leads.length ? conv / leads.length : 0, revenue, response: median(resp), spend, cpl: leads.length ? spend / leads.length : 0, never },
        sources: Object.entries(bySrc).map(([key, v]) => ({ key, label: SOURCE[key]?.label || key, leads: v.leads, reachRate: v.reached / v.leads, rate: v.converted / v.leads, revenue: v.revenue, response: median(v.resp), junkRate: v.junk / v.leads })).sort((a, b) => b.leads - a.leads),
        series: [...series.values()], heat, buckets, lost: Object.entries(lost).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
      };
    }),

    campaigns: (uid, { client, days = 30 } = {}) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'campaigns.view')) throw new ApiError('forbidden', 'Your role can’t view campaigns.');
      const s = scopeOf(u, client);
      const now = Date.now(), from = now - days * DAY, t0 = sod(now);
      const camps = db.campaigns.filter((k) => !s.clients || s.clients.has(k.clientId));
      const stats = new Map(camps.map((k) => [k.id, { leads: 0, reached: 0, converted: 0, revenue: 0, daily: new Array(14).fill(0) }]));
      // Same scope as the lead list, so every campaign number matches its drill-down.
      for (const l of scopedLeads(s)) {
        if (!l.campaignId || l.createdAt < Math.min(from, t0 - 13 * DAY)) continue;
        const st = stats.get(l.campaignId); if (!st) continue;
        const di = 13 - Math.floor((t0 - sod(l.createdAt)) / DAY); if (di >= 0 && di < 14) st.daily[di]++;
        if (l.createdAt < from) continue;
        st.leads++; if (l.firstResponseAt) st.reached++;
        if (l.status === 'converted') { st.converted++; st.revenue += l.value; }
      }
      return camps.map((k) => {
        const st = stats.get(k.id); const spend = spendInRange(k, from, now);
        return { ...k, clientName: clientById.get(k.clientId).name, clientCode: clientById.get(k.clientId).code, spendRange: spend, ...st, cpl: st.leads ? spend / st.leads : null, rate: st.leads ? st.converted / st.leads : 0, roas: spend ? st.revenue / spend : null, cpa: st.converted ? spend / st.converted : null };
      }).sort((a, b) => b.leads - a.leads);
    }),

    team: (uid, { client, branch, q } = {}) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'staff.view')) throw new ApiError('forbidden', 'Your role can’t view the team.');
      const now = Date.now(), from = now - 30 * DAY, t0 = sod(now);
      let list = scopedStaff(u, client);
      if (branch) list = list.filter((x) => x.branchId === branch || x.branchIds?.includes(branch));
      if (q) { const qq = q.toLowerCase(); list = list.filter((x) => x.name.toLowerCase().includes(qq) || ROLES[x.role].label.toLowerCase().includes(qq)); }
      return list.map((x) => {
        const own = byOwner.get(x.id) || [];
        let open = 0, created = 0, conv = 0, todayNew = 0; const resp = [];
        for (const l of own) {
          if (OPEN.has(l.status)) open++;
          if (l.createdAt >= t0) todayNew++;
          if (l.createdAt >= from) { created++; if (l.status === 'converted') conv++; const r = responseMin(l); if (r != null) resp.push(r); }
        }
        const f = fByOwner.get(x.id) || [];
        let overdue = 0, due = 0;
        for (const y of f) if (y.status === 'scheduled') { if (y.dueAt < now) overdue++; else if (y.dueAt < t0 + DAY) due++; }
        return { ...x, email: x.email, clientName: x.clientId ? clientById.get(x.clientId).name : 'Brandvaro', branchName: x.branchId ? branchById.get(x.branchId).city : x.branchIds ? x.branchIds.map((b) => branchById.get(b).city).join(', ') : x.clientIds ? `${x.clientIds.length} clients` : 'All branches',
          open, created, converted: conv, rate: created ? conv / created : null, response: median(resp), overdue, dueToday: due, todayNew,
          canManage: can(u, 'staff.manage') && x.id !== u.id && assignableRoles(u).includes(x.role),
          canSetAvailability: (x.id === u.id && can(u, 'availability.self')) || (can(u, 'availability.team') && ROLES[x.role].rank < ROLES[u.role].rank && ['telecaller', 'head_telecaller'].includes(x.role)) };
      }).sort((a, b) => ROLES[b.role].rank - ROLES[a.role].rank || a.name.localeCompare(b.name));
    }),

    setAvailability: (uid, staffId, value) => call(() => {
      const u = userOf(uid);
      const x = staffById.get(staffId);
      if (!x || !['available', 'break', 'offline'].includes(value)) throw new ApiError('validation', 'Unknown availability.');
      const self = x.id === u.id && can(u, 'availability.self');
      const team = can(u, 'availability.team') && scopedStaff(u).some((y) => y.id === x.id) && ROLES[x.role].rank < ROLES[u.role].rank;
      if (!self && !team) throw new ApiError('forbidden', 'You can’t change this person’s availability.');
      x.availability = value; P.staff[x.id] = { ...(P.staff[x.id] || {}), availability: value }; save();
      emit('availability', { staffId: x.id, value });
      return { ...x };
    }, { write: true }),

    saveStaff: (uid, data) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'staff.manage')) throw new ApiError('forbidden', 'Your role can’t manage the team.');
      const errors = {};
      const name = String(data.name || '').trim();
      if (name.length < 2) errors.name = 'Enter a full name.';
      if (!/^\S+@\S+\.\S+$/.test(data.email || '')) errors.email = 'Enter a work email.';
      if (!assignableRoles(u).includes(data.role)) errors.role = 'You can only give roles below your own.';
      const needsBranch = ['manager', 'head_telecaller', 'telecaller'].includes(data.role);
      const b = data.branchId ? branchById.get(data.branchId) : null;
      if (needsBranch && (!b || !branchesFor(u).some((x) => x.id === b.id))) errors.branchId = 'Choose a branch you manage.';
      const dupe = db.staff.find((x) => x.email === data.email && x.id !== data.id);
      if (dupe) errors.email = 'Someone on the team already uses this email.';
      if (Object.keys(errors).length) throw new ApiError('validation', 'Some details need fixing.', { fields: errors });
      const clientId = b ? b.clientId : (u.clientId || data.clientId || null);
      if (['owner', 'area_manager', 'viewer'].includes(data.role) && !clientsFor(u).some((c) => c.id === clientId)) {
        throw new ApiError('validation', 'Some details need fixing.', { fields: { clientId: 'Choose the client this person works for.' } });
      }
      if (data.id) {
        const x = staffById.get(data.id);
        if (!x || !scopedStaff(u).some((y) => y.id === x.id) || !assignableRoles(u).includes(x.role)) throw new ApiError('forbidden', 'You can’t edit this person.');
        const patch = { name, email: data.email, role: data.role, branchId: needsBranch ? b.id : null, clientId };
        if (x.branchId && patch.branchId !== x.branchId && openCount(x.id)) throw new ApiError('validation', `Reassign ${x.name}’s ${openCount(x.id)} open leads before moving them to another branch.`);
        Object.assign(x, patch); P.staff[x.id] = { ...(P.staff[x.id] || {}), ...patch }; save();
        return { ...x };
      }
      const x = { id: nextId('u'), name, email: data.email, phone: '', role: data.role, clientId, clientIds: null, branchId: needsBranch ? b.id : null, branchIds: data.role === 'area_manager' || data.role === 'viewer' ? branchesFor(u, clientId).map((y) => y.id) : null, active: true, availability: 'offline', joinedAt: Date.now(), target: data.role === 'telecaller' ? 20 : null };
      db.staff.push(x); P.newStaff.push(x); staffById.set(x.id, x); save();
      return { ...x };
    }, { write: true }),

    deactivateStaff: (uid, staffId) => call(() => {
      const u = userOf(uid);
      const x = staffById.get(staffId);
      if (!x || !can(u, 'staff.manage') || !scopedStaff(u).some((y) => y.id === x.id) || !assignableRoles(u).includes(x.role)) throw new ApiError('forbidden', 'You can’t deactivate this person.');
      const leadsMoved = (byOwner.get(x.id) || []).filter((l) => OPEN.has(l.status));
      const head = managersOfBranch(x.branchId, ['head_telecaller']).find((h) => h.id !== x.id);
      for (const l of leadsMoved) { patchLead(l, { ownerId: null }); addActivity(l.id, { type: 'assigned', actorId: u.id, text: `${x.name} was deactivated; lead moved to the branch queue` }); }
      for (const f of fByOwner.get(x.id) || []) if (f.status === 'scheduled' && head) patchFollowup(f, { ownerId: head.id });
      x.active = false; x.availability = 'offline'; P.staff[x.id] = { ...(P.staff[x.id] || {}), active: false, availability: 'offline' }; save();
      indexLeads(); indexFollowups();
      if (head && leadsMoved.length) notify([head.id], { kind: 'queue', title: `${leadsMoved.length} leads need a new owner`, body: `${x.name} was deactivated`, link: '/leads?owner=unassigned&open=1' });
      return { moved: leadsMoved.length, followupsTo: head?.name || null };
    }, { write: true }),

    impactOfDeactivation: (uid, staffId) => call(() => {
      const x = staffById.get(staffId);
      const head = managersOfBranch(x.branchId, ['head_telecaller']).find((h) => h.id !== x.id);
      return { open: (byOwner.get(x.id) || []).filter((l) => OPEN.has(l.status)).length, followups: (fByOwner.get(x.id) || []).filter((f) => f.status === 'scheduled').length, head: head?.name || null };
    }),

    // ----- communication -----
    templates: (uid) => call(() => { userOf(uid); return db.templates.slice(); }),
    saveTemplate: (uid, t) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'comms.templates')) throw new ApiError('forbidden', 'Your role can’t edit templates.');
      const errors = {};
      if (!String(t.name || '').trim()) errors.name = 'Name the template.';
      if (!String(t.body || '').trim()) errors.body = 'Write the message.';
      if (t.channel === 'sms' && String(t.body).length > 320) errors.body = 'SMS templates must be 320 characters or fewer.';
      if (Object.keys(errors).length) throw new ApiError('validation', 'Some details need fixing.', { fields: errors });
      if (t.id) { const x = db.templates.find((y) => y.id === t.id); Object.assign(x, { name: t.name.trim(), body: t.body, channel: t.channel }); P.tpl[x.id] = { name: x.name, body: x.body, channel: x.channel }; save(); return x; }
      const x = { id: nextId('t'), name: t.name.trim(), body: t.body, channel: t.channel, clientId: null };
      db.templates.push(x); P.newTpl.push(x); save(); return x;
    }, { write: true }),
    messages: (uid, { client, channel, q, limit = 200 } = {}) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'comms.view')) throw new ApiError('forbidden', 'Your role can’t view messages.');
      const s = scopeOf(u, client);
      let rows = db.messages.filter((m) => inScope({ ...s, owner: null }, m) && (!s.owner || m.senderId === u.id));
      if (channel) rows = rows.filter((m) => m.channel === channel);
      if (q) { const qq = q.toLowerCase(); rows = rows.filter((m) => byId.get(m.leadId)?.name.toLowerCase().includes(qq)); }
      const counts = { total: rows.length, failed: rows.filter((m) => m.status === 'failed').length };
      return { counts, rows: rows.slice(0, limit).map((m) => ({ ...m, leadName: byId.get(m.leadId)?.name, senderName: staffById.get(m.senderId)?.name, clientCode: clientById.get(m.clientId)?.code, templateName: db.templates.find((t) => t.id === m.templateId)?.name })) };
    }),
    sendMessage: (uid, leadId, { channel, templateId, body }) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'comms.send')) throw new ApiError('forbidden', 'Your role can’t send messages.');
      const l = leadFor(u, leadId, { write: true });
      if (!integ(channel)) throw new ApiError('validation', `${channel === 'email' ? 'Email' : channel === 'sms' ? 'SMS' : 'WhatsApp'} isn’t connected. Ask a Super Admin to connect it in Integrations.`);
      const text = String(body || '').trim();
      if (!text) throw new ApiError('validation', 'Write a message first.');
      if (channel === 'email' && !l.email) throw new ApiError('validation', 'This lead has no email address.');
      const m = { id: nextId('m'), leadId, clientId: l.clientId, branchId: l.branchId, channel, templateId: templateId || null, senderId: u.id, body: text.slice(0, 2000), at: Date.now(), status: 'sent' };
      db.messages.unshift(m); P.msgs.unshift(m); if (P.msgs.length > 300) P.msgs.length = 300; save();
      patchLead(l, { lastActivityAt: m.at, firstResponseAt: l.firstResponseAt || m.at });
      addActivity(leadId, { type: 'message', actorId: u.id, text: `${channel === 'whatsapp' ? 'WhatsApp' : channel.toUpperCase()} sent: “${text.slice(0, 140)}${text.length > 140 ? '…' : ''}”` });
      return m;
    }, { write: true }),

    // ----- notifications -----
    notifications: (uid, { filter = 'all' } = {}) => call(() => {
      const u = userOf(uid);
      const list = [...P.notifs.filter((n) => n.userId === u.id), ...derivedNotifications(u)].sort((a, b) => b.at - a.at);
      const read = new Set(P.read[u.id] || []);
      const rows = list.map((n) => ({ ...n, read: read.has(n.id) }));
      const unread = rows.filter((n) => !n.read).length;
      const f = filter === 'unread' ? rows.filter((n) => !n.read) : filter === 'all' ? rows : rows.filter((n) => n.kind === filter || (filter === 'followup' && n.kind === 'overdue'));
      return { unread, rows: f.slice(0, 120) };
    }),
    markRead: (uid, ids) => call(() => {
      const u = userOf(uid);
      const set = new Set(P.read[u.id] || []);
      ids.forEach((i) => set.add(i));
      P.read[u.id] = [...set].slice(-800); save();
      return true;
    }),

    // ----- insights (rule-based, computed from live data, each links to its exact filter) -----
    insights: (uid, { client } = {}) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'insights.view')) throw new ApiError('forbidden', 'Your role can’t view insights.');
      return computeInsights(u, client);
    }),

    // ----- reports -----
    report: (uid, { type, client, days = 30 }) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'reports.view')) throw new ApiError('forbidden', 'Your role can’t view reports.');
      return buildReport(u, type, client, days);
    }),

    // ----- integrations (credentials never leave the server; only the last 4 characters) -----
    integrations: (uid, { client } = {}) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'integrations.view')) throw new ApiError('forbidden', 'Your role can’t view integrations.');
      const from = Date.now() - 30 * DAY;
      const s = scopeOf(u, client); // same scope as the lead list each count opens
      const counts = {};
      for (const l of scopedLeads(s)) if (l.createdAt >= from) counts[l.source] = (counts[l.source] || 0) + 1;
      return db.integrations.map((i) => ({ id: i.id, name: i.name, kind: i.kind, source: i.source, status: i.status, lastSync: i.lastSync, keyHint: i.keyTail ? `•••• ${i.keyTail}` : null, error: i.error || null, fields: i.fields, leads30: i.source ? counts[i.source] || 0 : null, canManage: can(u, 'integrations.manage') }));
    }),
    connectIntegration: (uid, id, creds) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'integrations.manage')) throw new ApiError('forbidden', 'Only a Super Admin can connect integrations.');
      const i = db.integrations.find((x) => x.id === id);
      const errors = {};
      i.fields.forEach((f, n) => { const v = String(creds?.[n] || '').trim(); if (v.length < 6) errors[n] = `Enter the ${f.toLowerCase()}.`; });
      if (Object.keys(errors).length) throw new ApiError('validation', 'Some details need fixing.', { fields: errors });
      const last = String(creds[creds.length - 1] || creds[0]).trim();
      const patch = { status: 'connected', lastSync: Date.now(), keyTail: last.slice(-4).toUpperCase(), error: null };
      Object.assign(i, patch); P.integ[id] = patch; save(); // only the masked tail is kept
      return { ok: true };
    }, { write: true }),
    disconnectIntegration: (uid, id) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'integrations.manage')) throw new ApiError('forbidden', 'Only a Super Admin can disconnect integrations.');
      const i = db.integrations.find((x) => x.id === id);
      const patch = { status: 'disconnected', keyTail: null, error: null };
      Object.assign(i, patch); P.integ[id] = patch; save();
      return { ok: true };
    }, { write: true }),
    testIntegration: (uid, id) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'integrations.view')) throw new ApiError('forbidden', 'Your role can’t test integrations.');
      const i = db.integrations.find((x) => x.id === id);
      if (i.status === 'disconnected') throw new ApiError('validation', `${i.name} isn’t connected yet.`);
      if (i.status === 'error') throw new ApiError('validation', i.error);
      const patch = { lastSync: Date.now() }; Object.assign(i, patch); P.integ[id] = { ...(P.integ[id] || {}), ...patch }; save();
      return { ok: true, at: i.lastSync };
    }, { write: true }),

    // ----- routing rules -----
    routing: (uid, { client } = {}) => call(() => {
      const u = userOf(uid);
      return clientsFor(u).filter((c) => !client || client === 'all' || c.id === client).map((c) => ({ clientId: c.id, clientName: c.name, ...db.routing[c.id],
        available: db.staff.filter((x) => x.active && x.clientId === c.id && x.role === 'telecaller' && x.availability === 'available').length,
        callers: db.staff.filter((x) => x.active && x.clientId === c.id && x.role === 'telecaller').length,
        canEdit: can(u, 'routing.manage') }));
    }),
    saveRouting: (uid, clientId, rule) => call(() => {
      const u = userOf(uid);
      if (!can(u, 'routing.manage') || !clientsFor(u).some((c) => c.id === clientId)) throw new ApiError('forbidden', 'You can’t change routing for this client.');
      if (!['round_robin', 'load_balanced', 'manual'].includes(rule.mode)) throw new ApiError('validation', 'Choose a routing mode.');
      const sla = Math.round(Number(rule.slaMinutes));
      if (!(sla >= 1 && sla <= 240)) throw new ApiError('validation', 'First-response target must be between 1 and 240 minutes.');
      const patch = { mode: rule.mode, respectAvailability: !!rule.respectAvailability, slaMinutes: sla };
      Object.assign(db.routing[clientId], patch); P.routing[clientId] = { ...(P.routing[clientId] || {}), ...patch }; save();
      return db.routing[clientId];
    }, { write: true }),

    // ----- search (command palette) -----
    search: (uid, q, { client } = {}) => call(() => {
      const u = userOf(uid);
      if (!q || q.trim().length < 2) return [];
      const { ids } = query(u, { q, client });
      return ids.slice(0, 8).map((l) => present(u, l));
    }),

    navCounts: (uid, { client } = {}) => call(() => {
      const u = userOf(uid);
      const s = scopeOf(u, client);
      const now = Date.now();
      let newLeads = 0;
      for (const l of scopedLeads(s)) { if (l.createdAt < now - 2 * DAY) break; if (l.status === 'new') newLeads++; }
      let overdue = 0;
      for (const f of (u.role === 'telecaller' ? fByOwner.get(u.id) || [] : scopedFollowups(s))) if (f.status === 'scheduled' && f.dueAt < now && inScope(s, f)) overdue++;
      return { newLeads, overdue };
    }),
  };

  // ---------- helpers that need the closure ----------
  function integ(channel) { const i = db.integrations.find((x) => x.id === channel); return !!i && i.status === 'connected'; }
  function spendInRange(k, from, to) {
    const start = k.start, end = k.end || NOW0;
    const total = Math.max(DAY, end - start);
    const overlap = Math.max(0, Math.min(to, end) - Math.max(from, start));
    return Math.round(k.spend * Math.min(1, overlap / total));
  }

  function timeline(user, l, fups) {
    const items = [];
    const src = SOURCE[l.source]?.label || l.source;
    const k = l.campaignId ? campaignById.get(l.campaignId) : null;
    const persisted = P.acts[l.id] || [];
    const isNew = P.newLeads.some((x) => x.id === l.id);
    if (!isNew) {
      items.push({ id: `${l.id}-c`, type: 'created', at: l.createdAt, text: `Arrived from ${src}${k ? `, campaign “${k.name}”` : ''}` });
      const original = P.leads[l.id]?.ownerId !== undefined ? null : l.ownerId;
      if (original) items.push({ id: `${l.id}-a`, type: 'assigned', at: l.createdAt + MIN, text: `Assigned to ${staffById.get(original)?.name} by routing` });
      if (l.firstResponseAt && !P.leads[l.id]?.firstResponseAt) items.push({ id: `${l.id}-r`, type: 'call', at: l.firstResponseAt, actorId: l.ownerId, text: `First call: ${l.status === 'not_reachable' ? 'No answer' : 'Connected'}` });
      if (l.status !== 'new' && !P.leads[l.id]?.status) items.push({ id: `${l.id}-s`, type: 'status', at: l.statusAt, actorId: l.ownerId, text: `Status set to ${STATUS[l.status].label}${l.lostReason ? ` (${l.lostReason})` : ''}` });
    }
    for (const f of fups) {
      if (P.newFups.some((x) => x.id === f.id)) continue;
      if (f.status === 'done') items.push({ id: `${f.id}-d`, type: 'followup_done', at: f.completedAt, actorId: f.ownerId, text: `${FOLLOWUP_TYPE[f.type].label} done: ${f.outcome}` });
      if (f.status === 'missed') items.push({ id: `${f.id}-m`, type: 'missed', at: f.dueAt, actorId: f.ownerId, text: `${FOLLOWUP_TYPE[f.type].label} missed` });
    }
    for (const m of db.messages) if (m.leadId === l.id && !P.msgs.some((x) => x.id === m.id)) items.push({ id: m.id, type: 'message', at: m.at, actorId: m.senderId, text: `${m.channel === 'whatsapp' ? 'WhatsApp' : m.channel.toUpperCase()} sent: “${m.body.slice(0, 120)}${m.body.length > 120 ? '…' : ''}”` });
    items.push(...persisted);
    return items.sort((a, b) => b.at - a.at).map((a) => ({ ...a, actorName: a.actorId ? staffById.get(a.actorId)?.name : null }));
  }

  function derivedNotifications(u) {
    // Built from current data so they are always accurate; stable ids keep read state.
    const out = [];
    const now = Date.now(), t0 = sod(now);
    const s = scopeOf(u);
    const day = dayKey(now);
    if (u.role === 'telecaller') {
      const mine = (fByOwner.get(u.id) || []).filter((f) => f.status === 'scheduled' && f.dueAt < now).sort((a, b) => b.dueAt - a.dueAt).slice(0, 6);
      for (const f of mine) { const l = byId.get(f.leadId); out.push({ id: `od-${f.id}`, kind: 'overdue', title: `Overdue: ${FOLLOWUP_TYPE[f.type].label.toLowerCase()} with ${l.name}`, body: `Was due ${dateTime(f.dueAt)}`, link: `/leads/${l.id}`, at: f.dueAt }); }
      const fresh = (byOwner.get(u.id) || []).filter((l) => l.createdAt >= t0);
      if (fresh.length) out.push({ id: `as-${day}-${fresh.length}`, kind: 'assignment', title: `${fresh.length} new leads assigned to you today`, body: 'Call the newest first to stay inside the 15-minute target.', link: '/leads?owner=me&created=today', at: fresh[0].createdAt });
    } else {
      const ls = scopedLeads(s);
      let untouched = 0, unassigned = 0;
      for (const l of ls) { if (l.createdAt < now - 3 * DAY) break; if (l.status === 'new' && !l.firstResponseAt && now - l.createdAt > SLA) untouched++; if (!l.ownerId && OPEN.has(l.status)) unassigned++; }
      if (untouched && can(u, 'lead.assign')) out.push({ id: `ut-${day}-${Math.floor(untouched / 5)}`, kind: 'sla', title: `${untouched} leads are past the first-call target`, body: 'They arrived more than 15 minutes ago and nobody has called yet.', link: '/leads?untouched=1', at: now - 10 * MIN });
      if (unassigned && can(u, 'lead.assign')) out.push({ id: `ua-${day}-${unassigned}`, kind: 'queue', title: `${unassigned} leads have no owner`, body: 'Assign them so they get called.', link: '/leads?owner=unassigned&open=1', at: now - 25 * MIN });
      const fs = scopedFollowups(s);
      const per = new Map();
      for (const f of fs) if (f.status === 'scheduled' && f.dueAt < now) per.set(f.ownerId, (per.get(f.ownerId) || 0) + 1);
      [...per.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).forEach(([id, n]) => { if (n >= 5) out.push({ id: `ov-${day}-${id}`, kind: 'overdue', title: `${staffById.get(id)?.name} has ${n} overdue follow-ups`, body: 'Consider reassigning some, or checking in.', link: `/follow-ups?bucket=overdue&owner=${id}`, at: now - 50 * MIN }); });
    }
    if (u.role === 'super_admin' || u.role === 'bdm') {
      for (const i of db.integrations) if (i.status === 'error') out.push({ id: `ig-${i.id}-${dayKey(i.lastSync)}`, kind: 'system', title: `${i.name} stopped importing leads`, body: i.error, link: '/integrations', at: i.lastSync + HOUR });
    }
    return out;
  }

  function computeInsights(u, client) {
    const s = scopeOf(u, client);
    const now = Date.now(), from = now - 30 * DAY;
    const leads = scopedLeads(s);
    const out = [];
    const recent = leads.filter((l) => l.createdAt >= from);
    // 1. untouched past SLA
    const untouched = leads.filter((l) => l.status === 'new' && !l.firstResponseAt && now - l.createdAt > SLA);
    if (untouched.length) out.push({ id: 'untouched', tone: 'risk', icon: 'hourglass', title: `${untouched.length} leads are waiting for a first call`, body: `They arrived more than ${SLA_FIRST_RESPONSE_MIN} minutes ago. Leads called within 15 minutes convert ${rateLift(recent)} in your data.`, metric: untouched.length, href: '/leads?untouched=1&sort=oldest', cta: 'Call them now' });
    // 2. hot leads with nothing scheduled
    const hotIdle = leads.filter((l) => l.score >= 75 && OPEN.has(l.status) && l.status !== 'new' && !l.nextFollowUpAt);
    if (hotIdle.length) out.push({ id: 'hot-idle', tone: 'opportunity', icon: 'flame', title: `${hotIdle.length} hot leads have no next step`, body: 'They score 75 or more but have no follow-up booked. A scheduled call keeps them from going cold.', metric: hotIdle.length, href: '/leads?temp=hot&followup=none&sort=score', cta: 'Schedule follow-ups' });
    // 3. best / worst source by conversion
    const src = {};
    for (const l of recent) { const x = (src[l.source] ||= { n: 0, c: 0 }); x.n++; if (l.status === 'converted') x.c++; }
    const srcRows = Object.entries(src).filter(([, v]) => v.n >= 40).map(([k, v]) => ({ k, rate: v.c / v.n, n: v.n }));
    const avg = recent.length ? recent.filter((l) => l.status === 'converted').length / recent.length : 0;
    const best = srcRows.sort((a, b) => b.rate - a.rate)[0];
    if (best && avg && best.rate > avg * 1.2) out.push({ id: 'best-src', tone: 'opportunity', icon: 'trendUp', title: `${SOURCE[best.k].label} converts ${(best.rate / avg).toFixed(1)}× your average`, body: `${(best.rate * 100).toFixed(1)}% of its ${best.n} leads in the last 30 days converted, against ${(avg * 100).toFixed(1)}% overall. Worth a bigger share of budget.`, metric: `${(best.rate * 100).toFixed(1)}%`, href: `/leads?source=${best.k}&created=30d`, cta: 'See these leads' });
    // 4. overdue follow-ups concentrated on one person
    const per = new Map();
    for (const f of scopedFollowups(s)) if (f.status === 'scheduled' && f.dueAt < now) per.set(f.ownerId, (per.get(f.ownerId) || 0) + 1);
    const worst = [...per.entries()].sort((a, b) => b[1] - a[1])[0];
    if (worst && worst[1] >= 6 && u.role !== 'telecaller') out.push({ id: 'overdue-owner', tone: 'risk', icon: 'followup', title: `${staffById.get(worst[0])?.name} has ${worst[1]} overdue follow-ups`, body: 'That’s the highest on the team. Reassign a few or check whether they need help.', metric: worst[1], href: `/follow-ups?bucket=overdue&owner=${worst[0]}`, cta: 'Review follow-ups' });
    // 5. peak arrival hour
    const hours = new Array(24).fill(0);
    for (const l of recent) hours[new Date(l.createdAt).getHours()]++;
    const peak = hours.indexOf(Math.max(...hours));
    if (recent.length > 50) {
      const share = hours.slice(peak - 1 < 0 ? 0 : peak - 1, peak + 2).reduce((a, b) => a + b, 0) / recent.length;
      out.push({ id: 'peak', tone: 'info', icon: 'clock', title: `Most leads arrive around ${fmtHour(peak)}`, body: `${(share * 100).toFixed(0)}% of the last 30 days’ leads came between ${fmtHour(Math.max(0, peak - 1))} and ${fmtHour(Math.min(23, peak + 2))}. Keep the most callers available in that window.`, metric: fmtHour(peak), href: '/analytics', cta: 'Open arrival heatmap' });
    }
    // 6. stale open leads
    const stale = leads.filter((l) => OPEN.has(l.status) && now - l.lastActivityAt > 120 * HOUR);
    if (stale.length) out.push({ id: 'stale', tone: 'risk', icon: 'activity', title: `${stale.length} open leads have gone quiet`, body: 'No calls, messages or notes for over five days. A short WhatsApp check-in often revives them.', metric: stale.length, href: '/leads?stale=120&sort=activity', cta: 'Review quiet leads' });
    // 7. top lost reason
    const lost = {};
    for (const l of leads) if (l.status === 'lost' && l.lostReason && l.statusAt >= from) lost[l.lostReason] = (lost[l.lostReason] || 0) + 1;
    const topLost = Object.entries(lost).sort((a, b) => b[1] - a[1])[0];
    const lostTotal = Object.values(lost).reduce((a, b) => a + b, 0);
    if (topLost && lostTotal > 20) out.push({ id: 'lost', tone: 'info', icon: 'target', title: `“${topLost[0]}” is the top reason leads are lost`, body: `${topLost[1]} of ${lostTotal} lost leads (${((topLost[1] / lostTotal) * 100).toFixed(0)}%) this month. Address it in your first-call script.`, metric: `${((topLost[1] / lostTotal) * 100).toFixed(0)}%`, href: `/leads?status=lost&changed=30d&lostReason=${encodeURIComponent(topLost[0])}`, cta: 'See these leads' });
    return out;
  }
  function rateLift(leads) {
    const fast = leads.filter((l) => l.firstResponseAt && l.firstResponseAt - l.createdAt <= SLA);
    const slow = leads.filter((l) => l.firstResponseAt && l.firstResponseAt - l.createdAt > SLA);
    const r = (a) => (a.length ? a.filter((l) => l.status === 'converted').length / a.length : 0);
    const f = r(fast), sl = r(slow);
    return sl > 0 && f > sl ? `${(f / sl).toFixed(1)}× better` : 'better';
  }
  const fmtHour = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`;

  function buildReport(u, type, client, days) {
    const s = scopeOf(u, client);
    const now = Date.now(), from = now - days * DAY;
    const leads = scopedLeads(s).filter((l) => l.createdAt >= from);
    const pct = (a, b) => (b ? a / b : 0);
    if (type === 'source') {
      const m = {};
      for (const l of leads) { const x = (m[l.source] ||= { leads: 0, reached: 0, converted: 0, revenue: 0, resp: [] }); x.leads++; if (l.firstResponseAt) { x.reached++; x.resp.push(responseMin(l)); } if (l.status === 'converted') { x.converted++; x.revenue += l.value; } }
      return { columns: [['label', 'Source'], ['leads', 'Leads', 'num'], ['reachRate', 'Reached', 'pct'], ['rate', 'Converted', 'pct'], ['revenue', 'Revenue', 'money'], ['response', 'Median first call', 'dur']],
        rows: Object.entries(m).map(([k, x]) => ({ label: SOURCE[k].label, leads: x.leads, reachRate: pct(x.reached, x.leads), rate: pct(x.converted, x.leads), revenue: x.revenue, response: median(x.resp), href: `/leads?source=${k}&created=${days}d` })).sort((a, b) => b.leads - a.leads) };
    }
    if (type === 'team') {
      const m = new Map();
      for (const l of leads) { if (!l.ownerId) continue; const x = m.get(l.ownerId) || m.set(l.ownerId, { leads: 0, converted: 0, revenue: 0, resp: [] }).get(l.ownerId); x.leads++; if (l.status === 'converted') { x.converted++; x.revenue += l.value; } const r = responseMin(l); if (r != null) x.resp.push(r); }
      const f = new Map();
      for (const y of scopedFollowups(s)) if (y.dueAt >= from && (y.status === 'done' || y.status === 'missed')) { const z = f.get(y.ownerId) || f.set(y.ownerId, { done: 0, missed: 0 }).get(y.ownerId); z[y.status]++; }
      return { columns: [['label', 'Team member'], ['branch', 'Branch'], ['leads', 'Leads', 'num'], ['rate', 'Converted', 'pct'], ['revenue', 'Revenue', 'money'], ['response', 'Median first call', 'dur'], ['compliance', 'Follow-ups on time', 'pct']],
        rows: [...m.entries()].map(([id, x]) => { const st = staffById.get(id); const z = f.get(id) || { done: 0, missed: 0 }; return { label: st.name, branch: branchById.get(st.branchId)?.city || '', leads: x.leads, rate: pct(x.converted, x.leads), revenue: x.revenue, response: median(x.resp), compliance: pct(z.done, z.done + z.missed), href: `/leads?owner=${id}&created=${days}d` }; }).sort((a, b) => b.revenue - a.revenue) };
    }
    if (type === 'followup') {
      const m = new Map();
      for (const y of scopedFollowups(s)) {
        if (y.dueAt > now) continue;
        // "Still overdue" counts every overdue follow-up, like the overdue list it opens.
        if (y.status !== 'scheduled' && y.dueAt < from) continue;
        if (!['done', 'missed', 'scheduled'].includes(y.status)) continue;
        const z = m.get(y.ownerId) || m.set(y.ownerId, { done: 0, late: 0, missed: 0, overdue: 0 }).get(y.ownerId);
        if (y.status === 'done') { if (y.completedAt - y.dueAt > 2 * HOUR) z.late++; else z.done++; }
        else if (y.status === 'missed') z.missed++;
        else z.overdue++;
      }
      return { columns: [['label', 'Team member'], ['done', 'On time', 'num'], ['late', 'Late', 'num'], ['missed', 'Missed', 'num'], ['overdue', 'Still overdue', 'num'], ['compliance', 'On-time rate', 'pct']],
        rows: [...m.entries()].filter(([id]) => staffById.get(id)).map(([id, z]) => ({ label: staffById.get(id).name, ...z, compliance: pct(z.done, z.done + z.late + z.missed + z.overdue), href: `/follow-ups?bucket=overdue&owner=${id}` })).sort((a, b) => a.compliance - b.compliance) };
    }
    if (type === 'lost') {
      const m = {}; let total = 0;
      for (const l of scopedLeads(s)) if (l.status === 'lost' && l.statusAt >= from) { m[l.lostReason] = (m[l.lostReason] || 0) + 1; total++; }
      return { columns: [['label', 'Reason'], ['count', 'Leads', 'num'], ['share', 'Share', 'pct']],
        rows: Object.entries(m).map(([k, v]) => ({ label: k, count: v, share: pct(v, total), href: `/leads?status=lost&changed=${days}d&lostReason=${encodeURIComponent(k)}` })).sort((a, b) => b.count - a.count) };
    }
    if (type === 'branch') {
      const m = new Map();
      for (const l of leads) { const x = m.get(l.branchId) || m.set(l.branchId, { leads: 0, converted: 0, revenue: 0, resp: [], breached: 0 }).get(l.branchId); x.leads++; if (l.status === 'converted') { x.converted++; x.revenue += l.value; } const r = responseMin(l); if (r != null) x.resp.push(r); if (isBreached(l, now)) x.breached++; }
      return { columns: [['label', 'Branch'], ['client', 'Client'], ['leads', 'Leads', 'num'], ['rate', 'Converted', 'pct'], ['revenue', 'Revenue', 'money'], ['response', 'Median first call', 'dur'], ['breachRate', 'Missed 15-min target', 'pct']],
        rows: [...m.entries()].map(([id, x]) => ({ label: branchById.get(id).city, client: clientById.get(branchById.get(id).clientId).name, leads: x.leads, rate: pct(x.converted, x.leads), revenue: x.revenue, response: median(x.resp), breachRate: pct(x.breached, x.leads), href: `/leads?branch=${id}&created=${days}d` })).sort((a, b) => b.leads - a.leads) };
    }
    if (type === 'campaign') {
      if (!can(u, 'campaigns.view')) throw new ApiError('forbidden', 'Your role can’t view campaign data.');
      const m = new Map();
      for (const l of leads) if (l.campaignId) { const x = m.get(l.campaignId) || m.set(l.campaignId, { leads: 0, converted: 0, revenue: 0 }).get(l.campaignId); x.leads++; if (l.status === 'converted') { x.converted++; x.revenue += l.value; } }
      return { columns: [['label', 'Campaign'], ['client', 'Client'], ['spend', 'Spend', 'money'], ['leads', 'Leads', 'num'], ['cpl', 'Cost per lead', 'money'], ['rate', 'Converted', 'pct'], ['roas', 'Return on spend', 'x']],
        rows: db.campaigns.filter((k) => !s.clients || s.clients.has(k.clientId)).map((k) => { const x = m.get(k.id) || { leads: 0, converted: 0, revenue: 0 }; const sp = spendInRange(k, from, now); return { label: k.name, client: clientById.get(k.clientId).name, spend: sp, leads: x.leads, cpl: x.leads ? sp / x.leads : null, rate: pct(x.converted, x.leads), roas: sp ? x.revenue / sp : null, href: `/leads?campaign=${k.id}&created=${days}d` }; }).sort((a, b) => b.leads - a.leads) };
    }
    throw new ApiError('not_found', 'Unknown report.');
  }

  // ---------- realtime simulation (demo only, off by default) ----------
  let simTimer = null;
  function simulateOne() {
    const c = db.clients[Math.floor(Math.random() * db.clients.length)];
    const bs = db.branches.filter((b) => b.clientId === c.id);
    const b = bs[Math.floor(Math.random() * bs.length)];
    const srcs = ['meta', 'google', 'instagram', 'website', 'whatsapp'];
    const first = ['Aditya', 'Bhavana', 'Chetan', 'Divya', 'Esha', 'Faisal', 'Gita', 'Hrithik', 'Isha', 'Jaya'][Math.floor(Math.random() * 10)];
    const last = ['Nair', 'Rao', 'Menon', 'Shetty', 'Iyer', 'Thomas'][Math.floor(Math.random() * 6)];
    const now = Date.now();
    const lead = { id: `BV-${String(300000 + P.seq++)}`, name: `${first} ${last}`, phone: `91${Math.floor(6000000000 + Math.random() * 3999999999)}`, email: '', city: b.city, clientId: c.id, branchId: b.id, source: srcs[Math.floor(Math.random() * srcs.length)], campaignId: null, status: 'new', statusAt: now, ownerId: null, score: 40 + Math.floor(Math.random() * 50), createdAt: now, firstResponseAt: null, lastActivityAt: now, value: c.deal, lostReason: null, nextFollowUpAt: null, interest: c.product, tags: [] };
    const r = route(lead);
    lead.ownerId = r.ownerId;
    insertLead(lead, null);
    if (lead.ownerId) {
      addActivity(lead.id, { type: 'assigned', actorId: null, text: `Assigned to ${staffById.get(lead.ownerId).name}. ${r.reason}.` });
      notify([lead.ownerId], { kind: 'assignment', title: `New lead assigned: ${lead.name}`, body: `${SOURCE[lead.source].label}, ${b.city}`, link: `/leads/${lead.id}` });
    }
    emit('lead', { lead, clientId: c.id, branchId: b.id, ownerId: lead.ownerId });
  }
  api.setSimulation = (on) => {
    settings.simulate = !!on; save();
    clearInterval(simTimer); simTimer = null;
    if (on) simTimer = setInterval(() => { if (foreground && online) simulateOne(); }, 20000);
  };
  if (settings.simulate) api.setSimulation(true);

  return api;
}
