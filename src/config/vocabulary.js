// Business vocabulary. This is the single place the UI reads lead statuses, sources,
// follow-up lifecycle and availability from. When connecting the production backend,
// align these keys with the backend's enum values — the UI never hard-codes them elsewhere.

export const STATUSES = [
  { key: 'new',           label: 'New',            color: '#f6f4ee', stage: 0, open: true,  hint: 'Arrived, not contacted yet' },
  { key: 'contacted',     label: 'Contacted',      color: '#e9cd86', stage: 1, open: true,  hint: 'First conversation done' },
  { key: 'not_reachable', label: 'Not reachable',  color: '#a0967c', stage: 1, open: true,  hint: 'Tried, no answer' },
  { key: 'interested',    label: 'Interested',     color: '#d1a64a', stage: 2, open: true,  hint: 'Wants to know more' },
  { key: 'follow_up',     label: 'Follow-up',      color: '#7fa7f5', stage: 2, open: true,  hint: 'Next step scheduled' },
  { key: 'meeting',       label: 'Meeting set',    color: '#b9a0f2', stage: 3, open: true,  hint: 'Visit, demo or meeting booked' },
  { key: 'negotiation',   label: 'Negotiation',    color: '#f59e4b', stage: 4, open: true,  hint: 'Discussing price or terms' },
  { key: 'converted',     label: 'Converted',      color: '#4cc38a', stage: 5, open: false, hint: 'Became a customer' },
  { key: 'lost',          label: 'Lost',           color: '#f2695c', stage: -1, open: false, hint: 'Chose not to proceed' },
  { key: 'junk',          label: 'Junk',           color: '#5e5a50', stage: -1, open: false, hint: 'Spam, duplicate or invalid' },
];
export const STATUS = Object.fromEntries(STATUSES.map((s) => [s.key, s]));
export const OPEN_STATUSES = STATUSES.filter((s) => s.open).map((s) => s.key);
export const PIPELINE_COLUMNS = ['new', 'contacted', 'not_reachable', 'interested', 'follow_up', 'meeting', 'negotiation', 'converted', 'lost'];

// Funnel stages used by dashboards — every stage maps to a lead filter.
export const FUNNEL = [
  { label: 'All leads',            filter: {} },
  { label: 'Reached',              filter: { status: 'contacted,interested,follow_up,meeting,negotiation,converted' } },
  { label: 'Interested',           filter: { status: 'interested,follow_up,meeting,negotiation,converted' } },
  { label: 'Meeting or beyond',    filter: { status: 'meeting,negotiation,converted' } },
  { label: 'Converted',            filter: { status: 'converted' } },
];

export const LOST_REASONS = ['Price too high', 'Chose a competitor', 'Not the decision maker', 'Timing — not now', 'Location not suitable', 'Stopped responding'];

export const SOURCES = [
  { key: 'meta',      label: 'Meta lead ads' },
  { key: 'google',    label: 'Google Ads' },
  { key: 'instagram', label: 'Instagram DM' },
  { key: 'website',   label: 'Website form' },
  { key: 'whatsapp',  label: 'WhatsApp' },
  { key: 'portal',    label: 'Listing portals' },
  { key: 'referral',  label: 'Referral' },
  { key: 'walkin',    label: 'Walk-in' },
];
export const SOURCE = Object.fromEntries(SOURCES.map((s) => [s.key, s]));

export const TEMPERATURE = {
  hot:  { label: 'Hot',  color: '#f2695c', min: 75 },
  warm: { label: 'Warm', color: '#d1a64a', min: 45 },
  cold: { label: 'Cold', color: '#7fa7f5', min: 0 },
};
export const tempOf = (score) => (score >= 75 ? 'hot' : score >= 45 ? 'warm' : 'cold');

// Follow-up lifecycle: scheduled → done | missed | cancelled. "Overdue" is scheduled + past due.
export const FOLLOWUP_TYPES = [
  { key: 'call',     label: 'Call',     icon: 'phone' },
  { key: 'whatsapp', label: 'WhatsApp', icon: 'whatsapp' },
  { key: 'meeting',  label: 'Meeting',  icon: 'users' },
  { key: 'email',    label: 'Email',    icon: 'mail' },
];
export const FOLLOWUP_TYPE = Object.fromEntries(FOLLOWUP_TYPES.map((t) => [t.key, t]));
export const FOLLOWUP_OUTCOMES = ['Spoke — interested', 'Spoke — call back later', 'No answer', 'Meeting confirmed', 'Not interested'];

// Availability drives routing: only "available" staff receive new leads automatically.
export const AVAILABILITY = {
  available: { label: 'Available', cls: 'avail-available', icon: 'checkCircle' },
  break:     { label: 'On a break', cls: 'avail-break', icon: 'coffee' },
  offline:   { label: 'Offline', cls: 'avail-offline', icon: 'moon' },
};

export const CHANNELS = [
  { key: 'whatsapp', label: 'WhatsApp', icon: 'whatsapp' },
  { key: 'sms',      label: 'SMS',      icon: 'sms' },
  { key: 'email',    label: 'Email',    icon: 'mail' },
];

export const SLA_FIRST_RESPONSE_MIN = 15; // first contact target
