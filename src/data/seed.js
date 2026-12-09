// Deterministic demo dataset. Same seed → same agency, clients, staff and leads on every load,
// with timestamps anchored to "now" so the data always looks current.
import { LOST_REASONS } from '../config/vocabulary.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pickW = (r, entries) => {
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let x = r() * total;
  for (const [v, w] of entries) { if ((x -= w) <= 0) return v; }
  return entries[entries.length - 1][0];
};
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const HOUR = 36e5, DAY = 864e5, MIN = 6e4;

const FIRST = ['Aarav','Aditi','Akhil','Ananya','Anjali','Arjun','Asha','Deepa','Devika','Dhruv','Farhan','Fathima','Gautham','Gayathri','Harish','Ishaan','Jasmine','Karthik','Kavya','Lakshmi','Manoj','Meera','Midhun','Neha','Nikhil','Nithya','Pooja','Pranav','Priya','Rahul','Rajesh','Reshma','Rohan','Sameer','Sandeep','Sana','Shreya','Siddharth','Sneha','Sreejith','Swathi','Tanvi','Varun','Vidya','Vishnu','Yash','Zainab','Abdul','Bindu','Chitra','Elena','Hari','Irfan','Joel','Krishna','Leena','Mohit','Navya','Omar','Riya'];
const LAST = ['Menon','Nair','Pillai','Iyer','Varghese','Kurian','Thomas','Rao','Reddy','Sharma','Gupta','Shetty','Kamath','Krishnan','Joseph','Mathew','Rasheed','Khan','Das','Patel','Bose','Chandran','Hegde','Naidu','Pai','George','Abraham','Raj','Mehta','Kapoor'];

export const CLIENTS = [
  { id: 'c1', name: 'Aurum Realty',        code: 'AR', industry: 'Real estate',  deal: 450000, weight: 30, product: 'apartment booking' },
  { id: 'c2', name: 'Lumen Dental Studio', code: 'LD', industry: 'Healthcare',   deal: 38000,  weight: 18, product: 'treatment plan' },
  { id: 'c3', name: 'Northwind Motors',    code: 'NM', industry: 'Automobile',   deal: 120000, weight: 12, product: 'vehicle purchase' },
  { id: 'c4', name: 'Saffron Stays',       code: 'SS', industry: 'Hospitality',  deal: 28000,  weight: 12, product: 'package booking' },
  { id: 'c5', name: 'Vertex Academy',      code: 'VA', industry: 'Education',    deal: 85000,  weight: 18, product: 'course enrolment' },
  { id: 'c6', name: 'Kairo Interiors',     code: 'KI', industry: 'Interiors',    deal: 320000, weight: 10, product: 'interior project' },
];

const BRANCH_DEF = {
  c1: [['Kochi', 'Kerala'], ['Bengaluru', 'Karnataka'], ['Chennai', 'Tamil Nadu']],
  c2: [['Kochi', 'Kerala'], ['Kozhikode', 'Kerala'], ['Thiruvananthapuram', 'Kerala']],
  c3: [['Coimbatore', 'Tamil Nadu'], ['Kochi', 'Kerala']],
  c4: [['Mumbai', 'Maharashtra'], ['Goa', 'Goa']],
  c5: [['Hyderabad', 'Telangana'], ['Pune', 'Maharashtra'], ['Bengaluru', 'Karnataka']],
  c6: [['Kochi', 'Kerala'], ['Bengaluru', 'Karnataka']],
};

const SOURCE_W = {
  c1: [['meta', 34], ['google', 20], ['portal', 16], ['website', 10], ['instagram', 8], ['whatsapp', 5], ['referral', 5], ['walkin', 2]],
  c2: [['meta', 30], ['google', 28], ['instagram', 14], ['website', 10], ['whatsapp', 10], ['referral', 6], ['walkin', 2]],
  c3: [['google', 30], ['meta', 26], ['portal', 14], ['website', 12], ['walkin', 8], ['whatsapp', 6], ['referral', 4]],
  c4: [['instagram', 30], ['meta', 28], ['google', 16], ['website', 12], ['whatsapp', 10], ['referral', 4]],
  c5: [['meta', 36], ['google', 26], ['instagram', 12], ['website', 12], ['whatsapp', 8], ['referral', 6]],
  c6: [['meta', 30], ['instagram', 24], ['google', 18], ['website', 12], ['referral', 10], ['walkin', 6]],
};
const PAID = new Set(['meta', 'google', 'instagram', 'portal']);
const CPL = { meta: 210, google: 340, instagram: 180, portal: 420 };
const IND_CPL = { c1: 2.2, c2: 0.9, c3: 1.4, c4: 0.8, c5: 1.0, c6: 1.6 };

const CAMPAIGN_NAMES = {
  c1: ['Skyline Residences launch', 'Ready-to-move 2BHK', 'NRI investor series', 'Festive booking offer', 'Villa plots retargeting'],
  c2: ['Smile makeover consult', 'Aligners — free scan', 'Implant awareness', 'Family check-up week'],
  c3: ['SUV test drive weekend', 'Exchange bonus', 'EV launch interest', 'Service plan renewal'],
  c4: ['Monsoon getaway', 'Honeymoon packages', 'Corporate offsites', 'Long weekend deals'],
  c5: ['Data science cohort', 'Full-stack bootcamp', 'Scholarship test', 'Weekend UX course'],
  c6: ['Modular kitchen offer', 'Full-home interiors', 'Wardrobe design week', 'Office fit-outs'],
};
const PLATFORM_OF = (name, i) => ['meta', 'google', 'instagram', 'meta', 'portal'][i % 5];

const STATUS_BY_AGE = [
  [1,   [['new', 45], ['contacted', 18], ['not_reachable', 10], ['interested', 12], ['follow_up', 9], ['junk', 6]]],
  [7,   [['new', 3], ['contacted', 14], ['not_reachable', 12], ['interested', 15], ['follow_up', 22], ['meeting', 8], ['negotiation', 4], ['converted', 5], ['lost', 10], ['junk', 7]]],
  [30,  [['new', 0.6], ['contacted', 5], ['not_reachable', 7], ['interested', 7], ['follow_up', 13], ['meeting', 6], ['negotiation', 5], ['converted', 13], ['lost', 33], ['junk', 10]]],
  [999, [['new', 0.15], ['contacted', 0.8], ['not_reachable', 3], ['interested', 1.2], ['follow_up', 2.5], ['meeting', 0.6], ['negotiation', 1.5], ['converted', 19], ['lost', 58], ['junk', 13]]],
];

export function generate({ seed = 20261209, leadCount = 24000, days = 120, now = Date.now() } = {}) {
  const r = rng(seed);
  const person = () => `${pick(r, FIRST)} ${pick(r, LAST)}`;

  // ---------- Branches ----------
  const branches = [];
  let bn = 1;
  for (const c of CLIENTS) for (const [city, region] of BRANCH_DEF[c.id]) branches.push({ id: `b${bn++}`, clientId: c.id, city, region, name: `${city}` });
  const branchesOf = (cid) => branches.filter((b) => b.clientId === cid);

  // ---------- Staff ----------
  const staff = [];
  let un = 1;
  const mk = (o) => {
    const name = o.name || person();
    const u = {
      id: `u${un++}`, name, role: o.role, clientId: o.clientId || null, clientIds: o.clientIds || null,
      branchId: o.branchId || null, branchIds: o.branchIds || null, active: true,
      availability: o.availability || 'offline', joinedAt: now - Math.floor(60 + r() * 700) * DAY,
      email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@${o.clientId ? CLIENTS.find((c) => c.id === o.clientId).name.toLowerCase().replace(/[^a-z]+/g, '') + '.in' : 'brandvaro.com'}`,
      phone: `91${Math.floor(7000000000 + r() * 2999999999)}`, target: o.target || null,
    };
    staff.push(u); return u;
  };
  mk({ role: 'super_admin', name: 'Arjun Menon', availability: 'available' });
  mk({ role: 'bdm', name: 'Nisha Varghese', clientIds: ['c1', 'c2', 'c3'], availability: 'available' });
  mk({ role: 'bdm', name: 'Rahul Iyer', clientIds: ['c4', 'c5', 'c6'], availability: 'available' });
  for (const c of CLIENTS) {
    const bs = branchesOf(c.id);
    mk({ role: 'owner', clientId: c.id, name: c.id === 'c1' ? 'Meera Pillai' : undefined, availability: 'available' });
    if (bs.length >= 3) mk({ role: 'area_manager', clientId: c.id, branchIds: bs.slice(0, 2).map((b) => b.id), name: c.id === 'c1' ? 'Karthik Rao' : undefined, availability: 'available' });
    for (const b of bs) {
      mk({ role: 'manager', clientId: c.id, branchId: b.id, name: b.id === 'b1' ? 'Deepa Nair' : undefined, availability: 'available' });
      mk({ role: 'head_telecaller', clientId: c.id, branchId: b.id, name: b.id === 'b1' ? 'Sreejith Kumar' : undefined, availability: pickW(r, [['available', 8], ['break', 1], ['offline', 1]]) });
      const n = 2 + Math.floor(r() * 3) + (c.weight >= 18 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        mk({ role: 'telecaller', clientId: c.id, branchId: b.id, name: b.id === 'b1' && i === 0 ? 'Fathima Rasheed' : undefined,
          availability: b.id === 'b1' && i === 0 ? 'available' : pickW(r, [['available', 65], ['break', 15], ['offline', 20]]), target: 18 + Math.floor(r() * 14) });
      }
    }
    mk({ role: 'viewer', clientId: c.id, branchIds: bs.map((b) => b.id), name: c.id === 'c1' ? 'Elena George' : undefined, availability: 'offline' });
  }
  const callersOf = (bid) => staff.filter((u) => u.branchId === bid && u.role === 'telecaller');

  // ---------- Campaigns ----------
  const campaigns = [];
  let cn = 1;
  for (const c of CLIENTS) {
    CAMPAIGN_NAMES[c.id].forEach((name, i) => {
      const start = now - Math.floor(20 + r() * (days - 10)) * DAY;
      const ended = r() < 0.25;
      campaigns.push({
        id: `k${cn++}`, clientId: c.id, name, platform: PLATFORM_OF(name, i),
        start, end: ended ? Math.min(now - 3 * DAY, start + Math.floor(20 + r() * 40) * DAY) : null,
        status: ended ? 'ended' : r() < 0.15 ? 'paused' : 'active', spend: 0, budget: 0, leads: 0,
      });
    });
  }

  // ---------- Leads ----------
  const leads = new Array(leadCount);
  const clientW = CLIENTS.map((c) => [c, c.weight]);
  const hourW = Array.from({ length: 24 }, (_, h) => [h, h < 7 ? 0.6 : h < 10 ? 2.2 : h < 14 ? 5 : h < 17 ? 3.6 : h < 23 ? 5.6 : 1.6]);
  const startToday = new Date(now); startToday.setHours(0, 0, 0, 0);
  const todayStart = startToday.getTime();

  for (let i = 0; i < leadCount; i++) {
    // recency-weighted age with gentle growth
    let ageDay;
    do { ageDay = Math.floor(r() * days); } while (r() > 0.55 + ((days - ageDay) / days) * 0.45);
    const hour = pickW(r, hourW);
    let createdAt = todayStart - ageDay * DAY + hour * HOUR + Math.floor(r() * 60) * MIN;
    if (createdAt > now) createdAt = todayStart + Math.floor(r() * Math.max(1, now - todayStart)); // today's leads arrive up to now
    const age = (now - createdAt) / DAY;

    const c = pickW(r, clientW);
    const bs = branchesOf(c.id);
    const b = bs[Math.floor(Math.pow(r(), 1.3) * bs.length)];
    const source = pickW(r, SOURCE_W[c.id]);
    const status = pickW(r, STATUS_BY_AGE.find(([d]) => age < d)[1]);
    const callers = callersOf(b.id);
    const unassigned = status === 'new' && age < 0.6 && r() < 0.18;
    const owner = unassigned ? null : pick(r, callers);

    const respMin = status === 'new' ? null : Math.max(1, Math.round(Math.exp(2.3 + r() * 2.2 + (r() < 0.12 ? 2 : 0))));
    const firstResponseAt = respMin ? Math.min(now, createdAt + respMin * MIN) : null;
    const stageDays = Math.min(age, 0.2 + r() * Math.max(0.5, age * 0.8));
    const statusAt = status === 'new' ? createdAt : Math.min(now, createdAt + stageDays * DAY);
    // Leads still being worked have recent activity; how recent depends on the stage.
    const recency = { contacted: 9, not_reachable: 12, interested: 6, follow_up: 4, meeting: 3, negotiation: 4 }[status];
    const lastActivityAt = recency
      ? Math.min(now, Math.max(statusAt, firstResponseAt || 0, now - r() * recency * DAY))
      : Math.max(statusAt, firstResponseAt || 0);

    const stageBoost = { new: 10, contacted: 18, not_reachable: 0, interested: 34, follow_up: 30, meeting: 44, negotiation: 52, converted: 60, lost: -10, junk: -30 }[status];
    const srcBoost = { referral: 14, walkin: 12, website: 8, google: 6, whatsapp: 6, meta: 0, instagram: -2, portal: 2 }[source];
    const score = Math.max(3, Math.min(99, Math.round(26 + stageBoost + srcBoost + r() * 30 - (age > 30 ? 10 : 0))));

    const name = person();
    const phone = `91${Math.floor(6000000000 + r() * 3999999999)}`;
    let campaignId = null;
    if (PAID.has(source)) {
      const options = campaigns.filter((k) => k.clientId === c.id && k.platform === source && k.start <= createdAt && (!k.end || k.end >= createdAt));
      const fallback = campaigns.filter((k) => k.clientId === c.id && k.start <= createdAt && (!k.end || k.end >= createdAt));
      const k = options.length ? pick(r, options) : fallback.length ? pick(r, fallback) : null;
      if (k) campaignId = k.id;
    }

    leads[i] = {
      id: `BV-${String(100001 + i)}`, name, phone,
      email: r() < 0.72 ? `${name.toLowerCase().replace(/[^a-z]+/g, '.')}${Math.floor(r() * 90 + 10)}@${pick(r, ['gmail.com', 'outlook.com', 'yahoo.in', 'icloud.com'])}` : '',
      city: r() < 0.8 ? b.city : pick(r, ['Thrissur', 'Kollam', 'Mysuru', 'Madurai', 'Kottayam', 'Mangaluru']),
      clientId: c.id, branchId: b.id, source, campaignId, status, statusAt, ownerId: owner ? owner.id : null,
      score, createdAt, firstResponseAt, lastActivityAt,
      value: Math.round((c.deal * (0.6 + r() * 1.1)) / 500) * 500,
      lostReason: status === 'lost' ? pick(r, LOST_REASONS) : null,
      nextFollowUpAt: null,
      interest: c.product,
      tags: r() < 0.12 ? ['Priority'] : r() < 0.08 ? ['NRI'] : [],
    };
  }
  leads.sort((a, b) => b.createdAt - a.createdAt);

  // ---------- Campaign spend (from attributed lead volume × platform CPL) ----------
  const byCampaign = new Map();
  for (const l of leads) if (l.campaignId) byCampaign.set(l.campaignId, (byCampaign.get(l.campaignId) || 0) + 1);
  for (const k of campaigns) {
    const n = byCampaign.get(k.id) || 0;
    k.spend = Math.round(n * CPL[k.platform] * IND_CPL[k.clientId] * (0.75 + r() * 0.6));
    k.budget = Math.round((k.spend * (k.status === 'active' ? 1.35 : 1.02)) / 1000) * 1000;
  }

  // ---------- Follow-ups ----------
  const followups = [];
  let fn = 1;
  const fType = (s) => (s === 'meeting' ? 'meeting' : pickW(r, [['call', 70], ['whatsapp', 22], ['email', 8]]));
  for (const l of leads) {
    if (!l.ownerId) continue;
    const age = (now - l.createdAt) / DAY;
    // history
    if (l.status !== 'new' && age > 1 && age < 75) {
      const n = 1 + Math.floor(r() * 2.2);
      for (let k = 0; k < n; k++) {
        const due = l.createdAt + (0.5 + r() * Math.max(1, age - 0.5)) * DAY;
        if (due > now - HOUR) continue;
        const missed = r() < 0.14;
        followups.push({ id: `f${fn++}`, leadId: l.id, ownerId: l.ownerId, clientId: l.clientId, branchId: l.branchId, type: fType(l.status), dueAt: due,
          status: missed ? 'missed' : 'done', completedAt: missed ? null : due + Math.floor(r() * (r() < 0.8 ? 40 : 600)) * MIN,
          outcome: missed ? null : pick(r, ['Spoke — interested', 'Spoke — call back later', 'No answer', 'Meeting confirmed']), note: '' });
      }
    }
    // the open, scheduled follow-up
    const wants = { follow_up: 1, meeting: 1, interested: 0.7, negotiation: 0.8, contacted: 0.45, not_reachable: 0.5 }[l.status] || 0;
    if (r() < wants) {
      const offsetDays = l.status === 'meeting' ? -0.3 + r() * 7 : -1.5 + r() * 7.5;
      let due = now + offsetDays * DAY;
      const d = new Date(due); d.setHours(9 + Math.floor(r() * 10), r() < 0.5 ? 0 : 30, 0, 0); due = d.getTime();
      followups.push({ id: `f${fn++}`, leadId: l.id, ownerId: l.ownerId, clientId: l.clientId, branchId: l.branchId, type: fType(l.status), dueAt: due,
        status: 'scheduled', completedAt: null, outcome: null, note: l.status === 'meeting' ? `Site visit / meeting for ${l.interest}` : pick(r, ['Share price sheet', 'Confirm budget', 'Call after 6 pm', 'Send brochure on WhatsApp', 'Check family decision', '']) });
      l.nextFollowUpAt = due;
    }
  }

  // ---------- Templates & message log ----------
  const templates = [
    { id: 't1', channel: 'whatsapp', name: 'First touch', body: 'Hi {{name}}, thanks for your interest in {{client}}. I’m {{agent}} — is now a good time for a quick call?', clientId: null },
    { id: 't2', channel: 'whatsapp', name: 'Brochure', body: 'Hi {{name}}, here’s the brochure you asked for. Happy to walk you through it whenever suits you.', clientId: null },
    { id: 't3', channel: 'whatsapp', name: 'Meeting reminder', body: 'Hi {{name}}, a reminder about your visit with {{client}} tomorrow. Reply here if you need to reschedule.', clientId: null },
    { id: 't4', channel: 'sms', name: 'Missed call', body: '{{client}}: We tried calling you about your enquiry. Reply CALL and we’ll ring you back.', clientId: null },
    { id: 't5', channel: 'email', name: 'Proposal follow-up', body: 'Hi {{name}},\n\nFollowing up on the proposal we shared. Let me know if you’d like to adjust anything.\n\n{{agent}}, {{client}}', clientId: null },
    { id: 't6', channel: 'sms', name: 'Visit confirmation', body: '{{client}}: Your visit is confirmed. Our team will call you 30 minutes before.', clientId: null },
  ];
  const messages = [];
  let mn = 1;
  for (let i = 0; i < 420; i++) {
    const l = leads[Math.floor(Math.pow(r(), 2) * Math.min(leads.length, 6000))];
    if (!l.ownerId) continue;
    const t = pick(r, templates);
    const at = Math.max(l.createdAt + 5 * MIN, now - r() * 14 * DAY);
    if (at > now) continue;
    messages.push({ id: `m${mn++}`, leadId: l.id, clientId: l.clientId, branchId: l.branchId, channel: t.channel, templateId: t.id, senderId: l.ownerId,
      body: t.body, at, status: pickW(r, [['delivered', 70], ['read', 22], ['failed', 4], ['sent', 4]]) });
  }
  messages.sort((a, b) => b.at - a.at);

  // ---------- Integrations ----------
  const integrations = [
    { id: 'meta', name: 'Meta lead ads', kind: 'Lead source', source: 'meta', status: 'connected', lastSync: now - 4 * MIN, keyTail: 'Q7F2', fields: ['Page access token', 'App secret'] },
    { id: 'google', name: 'Google Ads lead forms', kind: 'Lead source', source: 'google', status: 'connected', lastSync: now - 11 * MIN, keyTail: '9KD1', fields: ['Webhook key'] },
    { id: 'instagram', name: 'Instagram messages', kind: 'Lead source', source: 'instagram', status: 'connected', lastSync: now - 7 * MIN, keyTail: 'M0A4', fields: ['Account token'] },
    { id: 'website', name: 'Website forms', kind: 'Lead source', source: 'website', status: 'connected', lastSync: now - 2 * MIN, keyTail: 'W3B8', fields: ['Form signing secret'] },
    { id: 'portal', name: 'Property and listing portals', kind: 'Lead source', source: 'portal', status: 'error', lastSync: now - 26 * HOUR, keyTail: 'P1X9', error: 'The portal rejected our access key on its last sync. Replace the key to resume imports.', fields: ['Partner API key'] },
    { id: 'whatsapp', name: 'WhatsApp Business', kind: 'Messaging', source: 'whatsapp', status: 'connected', lastSync: now - 1 * MIN, keyTail: 'WA55', fields: ['Phone number ID', 'Access token'] },
    { id: 'sms', name: 'SMS gateway', kind: 'Messaging', status: 'connected', lastSync: now - 30 * MIN, keyTail: 'S2T6', fields: ['Sender ID', 'API key'] },
    { id: 'email', name: 'Email (SMTP)', kind: 'Messaging', status: 'disconnected', lastSync: null, keyTail: null, fields: ['SMTP host', 'Username', 'Password'] },
    { id: 'sheets', name: 'Google Sheets export', kind: 'Data', status: 'disconnected', lastSync: null, keyTail: null, fields: ['Service account key'] },
  ];

  const routing = Object.fromEntries(CLIENTS.map((c) => [c.id, { mode: c.id === 'c3' ? 'load_balanced' : 'round_robin', respectAvailability: true, fallback: 'head_telecaller', slaMinutes: 15, cursor: 0 }]));

  return { clients: CLIENTS, branches, staff, campaigns, leads, followups, templates, messages, integrations, routing, now };
}
