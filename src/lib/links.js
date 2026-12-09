// Maps backend links (the same ones the server puts in notifications, insights and reports)
// onto app routes. Filtered lead and follow-up lists open as pushed screens so Back returns
// to the number that was tapped.
import { router } from 'expo-router';

function parseQuery(qs = '') {
  const out = {};
  for (const kv of qs.split('&')) {
    if (!kv) continue;
    const i = kv.indexOf('=');
    const k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i));
    out[k] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1));
  }
  return out;
}

export function hrefFor(link) {
  if (!link) return null;
  const [path, qs] = link.split('?');
  const params = parseQuery(qs);
  const m = path.match(/^\/leads\/([^/]+)$/);
  if (m) return { pathname: '/lead/[id]', params: { id: m[1] } };
  if (path === '/leads') return { pathname: '/lead-list', params };
  if (path === '/follow-ups') return { pathname: '/followup-list', params };
  return { pathname: path, params };
}

export function openLink(link, title) {
  const h = hrefFor(link);
  if (!h) return;
  if (title && (h.pathname === '/lead-list' || h.pathname === '/followup-list')) h.params.title = title;
  router.push(h);
}

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)]));

/** Open a lead list filtered exactly like the number that was tapped. */
export const showLeads = (filters, title) => router.push({ pathname: '/lead-list', params: clean({ ...filters, title }) });
export const showFollowups = (params, title) => router.push({ pathname: '/followup-list', params: clean({ ...params, title }) });
export const showLead = (id) => router.push({ pathname: '/lead/[id]', params: { id } });
