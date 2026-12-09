const nf = new Intl.NumberFormat('en-IN');
const nf1 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

export const num = (n) => nf.format(Math.round(n || 0));
export const num1 = (n) => nf1.format(n || 0);
export const pct = (n, digits = 1) => `${(Number.isFinite(n) ? n * 100 : 0).toFixed(digits).replace(/\.0$/, '')}%`;

// Indian currency, compact: ₹4.2L, ₹1.3Cr
export function money(n, { compact = true } = {}) {
  n = n || 0;
  if (!compact) return `₹${nf.format(Math.round(n))}`;
  const a = Math.abs(n);
  if (a >= 1e7) return `₹${nf1.format(n / 1e7)}Cr`;
  if (a >= 1e5) return `₹${nf1.format(n / 1e5)}L`;
  if (a >= 1e3) return `₹${nf1.format(n / 1e3)}K`;
  return `₹${nf.format(Math.round(n))}`;
}

export function compact(n) {
  const a = Math.abs(n || 0);
  if (a >= 1e7) return `${nf1.format(n / 1e7)}Cr`;
  if (a >= 1e5) return `${nf1.format(n / 1e5)}L`;
  if (a >= 1e4) return `${nf1.format(n / 1e3)}K`;
  return nf.format(Math.round(n || 0));
}

export function duration(mins) {
  if (mins == null || !Number.isFinite(mins)) return '—';
  if (mins < 1) return '<1m';
  if (mins < 60) return `${Math.round(mins)}m`;
  const h = Math.floor(mins / 60), m = Math.round(mins % 60);
  if (h < 24) return m ? `${h}h ${m}m` : `${h}h`;
  const d = Math.floor(h / 24), rh = h % 24;
  return rh ? `${d}d ${rh}h` : `${d}d`;
}

const DAY = 864e5;
export const startOfDay = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const endOfDay = (t = Date.now()) => startOfDay(t) + DAY - 1;
export const addDays = (t, n) => t + n * DAY;
export const sameDay = (a, b) => startOfDay(a) === startOfDay(b);

const dtf = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const dtfY = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const tf = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const wdf = new Intl.DateTimeFormat('en-IN', { weekday: 'short' });
const mf = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' });

export const date = (t) => (new Date(t).getFullYear() === new Date().getFullYear() ? dtf : dtfY).format(t);
export const time = (t) => tf.format(t).replace(' ', ' ');
export const weekday = (t) => wdf.format(t);
export const monthTitle = (t) => mf.format(t);
export const dateTime = (t) => `${date(t)}, ${time(t)}`;

export function relDay(t) {
  const diff = Math.round((startOfDay(t) - startOfDay()) / DAY);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return weekday(t);
  return date(t);
}

export function ago(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 0) return inFuture(-s);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return date(t);
}
function inFuture(s) {
  const m = Math.round(s / 60);
  if (m < 60) return `in ${Math.max(1, m)}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `in ${h}h`;
  return `in ${Math.round(h / 24)}d`;
}

export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export function maskPhone(p = '') {
  const d = p.replace(/\D/g, '');
  return d.length < 6 ? '•••• ••••' : `+${d.slice(0, 2)} ${d.slice(2, 4)}••• ••${d.slice(-3)}`;
}
export function maskEmail(e = '') {
  const [u, dom] = e.split('@');
  if (!dom) return '••••';
  return `${u[0]}•••@${dom}`;
}
export const phoneDisplay = (p = '') => {
  const d = p.replace(/\D/g, '');
  return d.length === 12 ? `+${d.slice(0, 2)} ${d.slice(2, 7)} ${d.slice(7)}` : p;
};

export const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
