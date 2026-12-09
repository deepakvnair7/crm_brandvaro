// Lead workflows as bottom sheets. Every one validates, reports success or failure,
// refreshes dependent screens (afterWrite) and offers Undo where the change is reversible.
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { api, afterWrite, key } from '../data/api';
import { useSession } from '../lib/session';
import { useQuery } from '../lib/query';
import { haptic } from '../lib/prefs';
import { C, R, S } from '../theme/tokens';
import { T } from '../ui/Text';
import { Icon } from '../ui/Icon';
import { AvailTag, Avatar, Button, Chip, ChoiceChips, Field, Press, Segmented, StatusPill, SwitchRow } from '../ui/primitives';
import { closeSheet, openMenu, openSheet } from '../ui/Sheet';
import { toast, toastError } from '../ui/Toast';
import { ErrorState, SkeletonRows } from '../ui/States';
import { AVAILABILITY, FOLLOWUP_OUTCOMES, FOLLOWUP_TYPE, FOLLOWUP_TYPES, LOST_REASONS, OPEN_STATUSES, SOURCES, STATUS, STATUSES } from '../config/vocabulary';
import { ROLES } from '../config/roles';
import { dateTime, money, num, phoneDisplay, plural, relDay, startOfDay, time } from '../lib/format';
import { showLead } from '../lib/links';

const OPEN = new Set(OPEN_STATUSES);
// "today" / "tomorrow" read naturally mid-sentence; other days keep their capitals.
const dayWord = (t) => { const d = relDay(t); return ['Today', 'Tomorrow', 'Yesterday'].includes(d) ? d.toLowerCase() : d; };

function fail(e, setErrors) {
  haptic.error();
  if (e?.code === 'validation' && e.fields && setErrors) { setErrors(e.fields); return; }
  toastError(e);
}
function done() { haptic.success(); afterWrite(); }
const undoable = (label, run) => ({
  label: 'Undo',
  fn: async () => {
    try { await run(); afterWrite(); toast(label, { type: 'info' }); } catch (e) { toastError(e); }
  },
});

function Actions({ label, onSubmit, disabled, variant, icon }) {
  return (
    <View style={{ flexDirection: 'row', gap: S[3], marginTop: S[1] }}>
      <Button variant="secondary" label="Cancel" onPress={closeSheet} style={{ flex: 1 }} />
      <Button variant={variant} icon={icon} label={label} onPress={onSubmit} disabled={disabled} style={{ flex: 1.5 }} />
    </View>
  );
}

function Notice({ icon = 'info', tone = 'info', children }) {
  const color = tone === 'bad' ? C.bad : tone === 'warn' ? C.warn : C.gold300;
  return (
    <View style={[st.notice, { borderColor: tone === 'bad' ? 'rgba(242,105,92,0.3)' : C.line2 }]}>
      <Icon name={icon} size={18} color={color} />
      <View style={{ flex: 1, gap: S[2] }}>{typeof children === 'string' ? <T v="sm" color={C.text2}>{children}</T> : children}</View>
    </View>
  );
}

// ---------------------------------------------------------------- add lead
export function newLead() {
  openSheet(<NewLeadForm />, { title: 'Add a lead', sub: 'Routing gives it to an available telecaller unless you keep it.' });
}

function NewLeadForm() {
  const { user, branches, clients } = useSession();
  const [f, setF] = useState({
    name: '', phone: '', email: '', interest: '', note: '', source: null, assignToMe: true,
    branchId: user.branchId || (branches.length === 1 ? branches[0].id : null),
  });
  const [errors, setErrors] = useState({});
  const [conflict, setConflict] = useState(null);
  const set = (k) => (v) => { setF((x) => ({ ...x, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); setConflict(null); };
  const codeOf = (cid) => clients.find((c) => c.id === cid)?.code;
  const client = clients.find((c) => c.id === branches.find((b) => b.id === f.branchId)?.clientId);
  const multiClient = new Set(branches.map((b) => b.clientId)).size > 1;

  const submit = async () => {
    try {
      const res = await api.createLead({ ...f, assignToMe: user.role === 'telecaller' ? f.assignToMe : false });
      closeSheet();
      done();
      const detail = res.ownerName === user.name ? 'It’s on your list.' : res.ownerName ? `Assigned to ${res.ownerName}. ${res.reason}.` : `${res.reason}.`;
      toast(`${res.lead.name} added`, { detail, action: { label: 'Open', href: `/lead/${res.lead.id}` } });
    } catch (e) {
      if (e.code === 'conflict') { haptic.warn(); setConflict(e); return; }
      fail(e, setErrors);
    }
  };

  return (
    <>
      <Field label="Name" value={f.name} onChangeText={set('name')} error={errors.name} autoCapitalize="words" autoComplete="name" textContentType="name" placeholder="Full name" returnKeyType="next" />
      <Field label="Mobile number" value={f.phone} onChangeText={set('phone')} error={errors.phone} keyboardType="phone-pad" textContentType="telephoneNumber" placeholder="10-digit mobile" maxLength={16} />
      <Field label="Email (optional)" value={f.email} onChangeText={set('email')} error={errors.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="name@example.com" />
      {branches.length > 1 ? (
        <ChoiceChips
          label="Branch" value={f.branchId} onChange={set('branchId')} error={errors.branchId}
          options={branches.map((b) => ({ value: b.id, label: multiClient ? `${codeOf(b.clientId)} ${b.city}` : b.city }))}
        />
      ) : null}
      <ChoiceChips label="Where did this lead come from?" value={f.source} onChange={set('source')} error={errors.source} options={SOURCES.map((s) => ({ value: s.key, label: s.label }))} />
      <Field label="Interested in (optional)" value={f.interest} onChangeText={set('interest')} placeholder={client ? `For example, ${client.product}` : 'What they asked about'} />
      <Field label="Note (optional)" value={f.note} onChangeText={set('note')} multiline placeholder="Anything the caller should know" maxLength={2000} />
      {user.role === 'telecaller' ? (
        <SwitchRow label="Keep this lead myself" hint="Turn off to let routing assign it to the next available telecaller." value={f.assignToMe} onValueChange={set('assignToMe')} />
      ) : null}
      {conflict ? (
        <Notice icon="alert" tone="warn">
          <T v="sm" color={C.text2}>{conflict.message}</T>
          {conflict.existingId ? <Button size="sm" variant="quiet" label="Open the existing lead" onPress={() => { closeSheet(); showLead(conflict.existingId); }} style={{ alignSelf: 'flex-start' }} /> : null}
        </Notice>
      ) : null}
      <Actions label="Add lead" icon="plus" onSubmit={submit} />
    </>
  );
}

// ---------------------------------------------------------------- status
export function changeStatus(lead, { onChanged } = {}) {
  openMenu({
    title: 'Move to', sub: `${lead.name} is ${STATUS[lead.status]?.label.toLowerCase()}.`,
    options: STATUSES.filter((s) => s.key !== lead.status).map((s) => ({ value: s.key, label: s.label, hint: s.hint, swatch: s.color })),
    onPick: (s) => {
      if (s === 'lost') openSheet(<LostForm lead={lead} onChanged={onChanged} />, { title: 'Why was it lost?', sub: 'The reason feeds the lost-reasons report.' });
      else if (s === 'converted') openSheet(<ConvertForm lead={lead} onChanged={onChanged} />, { title: 'Mark as converted', sub: lead.name });
      else applyStatus(lead, s, {}, onChanged);
    },
  });
}

async function applyStatus(lead, status, opts, onChanged, setErrors) {
  try {
    const res = await api.setStatus(lead.id, status, opts);
    done();
    onChanged?.(res.lead);
    const cancelled = OPEN.has(res.prev) && !OPEN.has(status) && lead.nextFollowUpAt;
    toast(`${lead.name} moved to ${STATUS[status].label}`, {
      detail: cancelled ? 'Its open follow-ups were cancelled.' : undefined,
      action: undoable('Status change undone', () => api.setStatus(lead.id, res.prev, { lostReason: lead.lostReason || undefined })),
    });
    return true;
  } catch (e) { fail(e, setErrors); return false; }
}

function LostForm({ lead, onChanged }) {
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const submit = async () => {
    if (!reason) { haptic.error(); setErrors({ lostReason: 'Choose a reason.' }); return; }
    if (await applyStatus(lead, 'lost', { lostReason: reason, note: note.trim() || undefined }, onChanged, setErrors)) closeSheet();
  };
  return (
    <>
      <ChoiceChips value={reason} onChange={(v) => { setReason(v); setErrors({}); }} error={errors.lostReason} options={LOST_REASONS.map((r) => ({ value: r, label: r }))} />
      <Field label="Note (optional)" value={note} onChangeText={setNote} multiline placeholder="What did they say?" />
      {lead.nextFollowUpAt ? <Notice icon="info">Its open follow-ups will be cancelled.</Notice> : null}
      <Actions label="Mark as lost" variant="danger" onSubmit={submit} />
    </>
  );
}

function ConvertForm({ lead, onChanged }) {
  const [value, setValue] = useState(String(lead.value || ''));
  const [errors, setErrors] = useState({});
  const n = Number(String(value).replace(/[^\d.]/g, ''));
  const submit = async () => {
    if (!n || n < 0) { haptic.error(); setErrors({ value: 'Enter the deal value in rupees.' }); return; }
    if (await applyStatus(lead, 'converted', { value: n }, onChanged, setErrors)) closeSheet();
  };
  return (
    <>
      <Field label="Deal value (₹)" value={value} onChangeText={(v) => { setValue(v); setErrors({}); }} keyboardType="number-pad" error={errors.value} hint={n ? `Recorded as ${money(n)}` : undefined} />
      <Actions label="Mark converted" icon="checkCircle" onSubmit={submit} />
    </>
  );
}

// ---------------------------------------------------------------- when picker
const at = (day, h, m = 0) => { const d = new Date(day); d.setHours(h, m, 0, 0); return d.getTime(); };
const plusDays = (day, n) => { const d = new Date(day); d.setDate(d.getDate() + n); return d.getTime(); };
const roundUp = (t, m = 15) => Math.ceil(t / (m * 6e4)) * m * 6e4;
const SLOTS = Array.from({ length: 27 }, (_, i) => [8 + Math.floor(i / 2), (i % 2) * 30]); // 8:00 to 21:00
const dayFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short' });

export function WhenPicker({ value, onChange, error }) {
  const now = Date.now();
  const today = startOfDay(now);
  const quick = useMemo(() => [
    { label: 'In 1 hour', t: roundUp(now + 36e5) },
    now < at(today, 17) ? { label: 'This evening', t: at(today, 18) } : null,
    { label: 'Tomorrow morning', t: at(plusDays(today, 1), 10) },
    { label: 'Tomorrow afternoon', t: at(plusDays(today, 1), 15) },
    { label: 'In 3 days', t: at(plusDays(today, 3), 11) },
    { label: 'Next week', t: at(plusDays(today, 7), 11) },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ].filter(Boolean), [today]);
  const [day, setDay] = useState(value ? startOfDay(value) : today);
  const days = useMemo(() => Array.from({ length: 21 }, (_, i) => plusDays(today, i)), [today]);
  useEffect(() => { if (value) setDay(startOfDay(value)); }, [value]);

  const pickDay = (d) => {
    setDay(d);
    if (value) {
      const v = new Date(value);
      const t = at(d, v.getHours(), v.getMinutes());
      onChange(t > now ? t : null);
    }
  };
  return (
    <View style={{ gap: S[3] }}>
      <T v="label">When</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {quick.map((q) => <Chip key={q.label} label={q.label} active={value === q.t} onPress={() => onChange(q.t)} />)}
      </View>
      <T v="sm">Or pick a day and time</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
        {days.map((d) => {
          const on = d === day;
          const label = d === today ? 'Today' : d === plusDays(today, 1) ? 'Tmrw' : dayFmt.format(d);
          return (
            <Press key={d} onPress={() => pickDay(d)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={relDay(d)} style={[st.day, on && st.dayOn]}>
              <T v="xs" color={on ? C.goldInk : C.text3}>{label}</T>
              <T v="h3" color={on ? C.goldInk : C.text1}>{new Date(d).getDate()}</T>
            </Press>
          );
        })}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
        {SLOTS.map(([h, m]) => {
          const t = at(day, h, m);
          const past = t <= now;
          return (
            <Press key={`${h}${m}`} disabled={past} onPress={() => onChange(t)} accessibilityRole="button" accessibilityState={{ selected: value === t, disabled: past }} style={[st.slot, value === t && st.dayOn, past && { opacity: 0.3 }]}>
              <T v="smS" color={value === t ? C.goldInk : C.text2}>{time(t)}</T>
            </Press>
          );
        })}
      </ScrollView>
      {value ? (
        <View style={st.chosen}><Icon name="calendar" size={16} color={C.gold300} /><T v="strong" color={C.gold200}>{relDay(value)}, {time(value)}</T></View>
      ) : null}
      {error ? <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Icon name="alertCircle" size={14} color={C.bad} /><T v="sm" color={C.bad}>{error}</T></View> : null}
    </View>
  );
}

// ---------------------------------------------------------------- follow-ups
export function scheduleFollowup(lead, { onDone, type } = {}) {
  openSheet(<ScheduleForm lead={lead} initialType={type} onDone={onDone} />, { title: 'Schedule a follow-up', sub: lead.name });
}

function ScheduleForm({ lead, initialType = 'call', onDone }) {
  const [type, setType] = useState(initialType);
  const [when, setWhen] = useState(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const submit = async () => {
    if (!when) { haptic.error(); setErrors({ dueAt: 'Pick when to follow up.' }); return; }
    try {
      const f = await api.scheduleFollowup(lead.id, { type, dueAt: when, note: note.trim() });
      closeSheet();
      done();
      onDone?.(f);
      toast(`${FOLLOWUP_TYPE[type].label} booked for ${dayWord(when)}, ${time(when)}`, { detail: lead.name });
    } catch (e) { fail(e, setErrors); }
  };
  return (
    <>
      <Segmented options={FOLLOWUP_TYPES.map((t) => ({ value: t.key, label: t.label }))} value={type} onChange={setType} />
      <WhenPicker value={when} onChange={(t) => { setWhen(t); setErrors({}); }} error={errors.dueAt} />
      <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="What should happen on this follow-up?" maxLength={500} />
      <Actions label="Schedule" icon="calendar" onSubmit={submit} />
    </>
  );
}

export function completeFollowup(f, lead, { onDone } = {}) {
  openSheet(<CompleteForm f={f} lead={lead} onDone={onDone} />, { title: `How did the ${FOLLOWUP_TYPE[f.type].label.toLowerCase()} go?`, sub: lead.name });
}

function CompleteForm({ f, lead, onDone }) {
  const [outcome, setOutcome] = useState(null);
  const [note, setNote] = useState('');
  const [next, setNext] = useState(true);
  const [errors, setErrors] = useState({});
  const notInterested = outcome === 'Not interested';
  const submit = async () => {
    if (!outcome) { haptic.error(); setErrors({ outcome: 'Choose an outcome.' }); return; }
    try {
      const res = await api.completeFollowup(f.id, { outcome, note: note.trim() });
      done();
      onDone?.(res);
      const open = OPEN.has(res.lead.status);
      if (next && !notInterested && open) {
        toast('Follow-up marked done');
        openSheet(<ScheduleForm lead={res.lead} initialType={f.type} onDone={onDone} />, { title: 'Book the next follow-up', sub: res.lead.name });
        return;
      }
      closeSheet();
      toast('Follow-up marked done', notInterested && open ? {
        detail: `Close ${lead.name} as lost?`,
        action: { label: 'Mark lost', fn: () => openSheet(<LostForm lead={res.lead} />, { title: 'Why was it lost?', sub: res.lead.name }) },
      } : undefined);
    } catch (e) { fail(e, setErrors); }
  };
  return (
    <>
      <ChoiceChips value={outcome} onChange={(v) => { setOutcome(v); setErrors({}); }} error={errors.outcome} options={FOLLOWUP_OUTCOMES.map((o) => ({ value: o, label: o }))} />
      <Field label="Note (optional)" value={note} onChangeText={setNote} multiline placeholder="What was agreed?" />
      {!notInterested ? <SwitchRow label="Book the next follow-up" hint="Opens the scheduler straight after saving." value={next} onValueChange={setNext} /> : null}
      <Actions label="Mark done" icon="check" onSubmit={submit} />
    </>
  );
}

export function rescheduleFollowup(f, leadName, { onDone } = {}) {
  openSheet(<RescheduleForm f={f} onDone={onDone} />, { title: 'Move this follow-up', sub: `${leadName}, due ${dateTime(f.dueAt)}` });
}

function RescheduleForm({ f, onDone }) {
  const [when, setWhen] = useState(null);
  const [errors, setErrors] = useState({});
  const submit = async () => {
    if (!when) { haptic.error(); setErrors({ dueAt: 'Pick a new time.' }); return; }
    try {
      const res = await api.rescheduleFollowup(f.id, when);
      closeSheet();
      done();
      onDone?.(res);
      toast(`Moved to ${dayWord(when)}, ${time(when)}`, res.prev > Date.now() + 6e4 ? { action: undoable('Move undone', () => api.rescheduleFollowup(f.id, res.prev)) } : undefined);
    } catch (e) { fail(e, setErrors); }
  };
  const cancel = async () => {
    try {
      await api.cancelFollowup(f.id);
      closeSheet();
      done();
      onDone?.();
      toast('Follow-up cancelled', { type: 'info' });
    } catch (e) { fail(e); }
  };
  return (
    <>
      <WhenPicker value={when} onChange={(t) => { setWhen(t); setErrors({}); }} error={errors.dueAt} />
      <Actions label="Move" icon="calendar" onSubmit={submit} />
      <Button variant="ghost" label="Cancel this follow-up instead" onPress={cancel} />
    </>
  );
}

// ---------------------------------------------------------------- assignment
export function assignLeads({ ids, lead, assignees, currentOwnerId, onDone }) {
  openSheet(<AssignPicker ids={ids} lead={lead} assignees={assignees} currentOwnerId={currentOwnerId} onDone={onDone} />, {
    title: ids.length === 1 ? 'Assign to' : `Assign ${num(ids.length)} leads`,
    sub: 'Available people are listed first. Leads stay within their own branch.',
  });
}

const AV_ORDER = { available: 0, break: 1, offline: 2 };
function AssignPicker({ ids, lead, assignees, currentOwnerId, onDone }) {
  const { branches } = useSession();
  const q = useQuery(key('people', { for: 'assign' }), () => api.people(), { enabled: !assignees });
  const [busy, setBusy] = useState(null);
  if (!assignees && q.data === undefined) return q.error ? <ErrorState compact error={q.error} onRetry={q.retry} /> : <SkeletonRows rows={4} />;
  const list = (assignees || q.data.filter((p) => p.role === 'telecaller' || p.role === 'head_telecaller'))
    .slice().sort((a, b) => AV_ORDER[a.availability] - AV_ORDER[b.availability] || (a.open ?? 0) - (b.open ?? 0) || a.name.localeCompare(b.name));
  const city = (id) => branches.find((b) => b.id === id)?.city;

  const pick = async (ownerId) => {
    if (busy) return;
    setBusy(ownerId || 'none');
    try {
      const res = await api.assign(ids, ownerId);
      closeSheet();
      done();
      onDone?.(res);
      const who = res.ownerName ? `assigned to ${res.ownerName}` : 'moved to the unassigned queue';
      const what = res.moved.length === 1 && lead ? lead.name : plural(res.moved.length, 'lead');
      if (!res.moved.length) { toast('Nothing was reassigned', { type: 'warn', detail: 'Leads can only go to people in their own branch.' }); return; }
      toast(`${what} ${who}`, {
        detail: res.skipped.length ? `${plural(res.skipped.length, 'lead')} skipped: they belong to another branch.` : undefined,
        action: undoable('Assignment undone', () => api.restoreOwners(res.prevOwners)),
      });
    } catch (e) { setBusy(null); fail(e); }
  };

  return (
    <View style={{ marginHorizontal: -S[5] }}>
      {list.map((p) => {
        const current = p.id === currentOwnerId;
        return (
          <Press key={p.id} disabled={current || !!busy} onPress={() => pick(p.id)} accessibilityRole="button"
            accessibilityLabel={`${p.name}, ${ROLES[p.role].label}, ${AVAILABILITY[p.availability]?.label}${p.open != null ? `, ${p.open} open leads` : ''}${current ? ', current owner' : ''}`}
            style={[st.person, current && { opacity: 0.5 }]}
          >
            <Avatar name={p.name} size={38} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="strong" numberOfLines={1}>{p.name}{current ? ' (current)' : ''}</T>
              <T v="sm" numberOfLines={1}>{[ROLES[p.role].label, city(p.branchId), p.open != null ? `${num(p.open)} open` : null].filter(Boolean).join(', ')}</T>
            </View>
            {busy === p.id ? <ActivityIndicator color={C.gold400} /> : <AvailTag value={p.availability} />}
          </Press>
        );
      })}
      {!list.length ? <T v="sm" style={{ paddingHorizontal: S[5] }}>Nobody in this branch can take leads right now.</T> : null}
      <Press disabled={!!busy || currentOwnerId === null} onPress={() => pick(null)} accessibilityRole="button" style={st.person}>
        <View style={st.queueIcon}><Icon name="inbox" size={18} color={C.gold300} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="strong">Move to the unassigned queue</T>
          <T v="sm">The head telecaller picks it up from there.</T>
        </View>
        {busy === 'none' ? <ActivityIndicator color={C.gold400} /> : null}
      </Press>
    </View>
  );
}

// ---------------------------------------------------------------- calls, notes, messages
const CALL_OUTCOMES = ['Spoke — interested', 'Spoke — call back later', 'No answer', 'Not interested', 'Wrong number'];

export async function callLead(detail, { onDone } = {}) {
  const { lead, perms } = detail;
  if (!perms.pii || lead.masked) { toast('Contact details are hidden for your role.', { type: 'warn' }); return; }
  const digits = String(lead.phone).replace(/\D/g, '');
  try { await Linking.openURL(`tel:+${digits}`); }
  catch { toast('This device can’t place calls', { type: 'warn', detail: phoneDisplay(lead.phone) }); }
  if (perms.edit) openSheet(<LogCallForm lead={lead} onDone={onDone} />, { title: 'Log this call', sub: `${lead.name}, ${phoneDisplay(lead.phone)}` });
}

function LogCallForm({ lead, onDone }) {
  const [outcome, setOutcome] = useState(null);
  const [minutes, setMinutes] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const submit = async () => {
    if (!outcome) { haptic.error(); setErrors({ outcome: 'Choose how the call went.' }); return; }
    try {
      const res = await api.logCall(lead.id, { outcome, minutes: Math.max(0, Math.round(Number(minutes) || 0)), note: note.trim() });
      closeSheet();
      done();
      onDone?.(res);
      const open = OPEN.has(res.lead.status);
      const action = !open ? undefined
        : outcome === 'Not interested' || outcome === 'Wrong number'
          ? { label: 'Close lead', fn: () => changeStatus(res.lead, { onChanged: onDone }) }
          : { label: 'Book follow-up', fn: () => scheduleFollowup(res.lead, { onDone }) };
      toast('Call logged', { detail: lead.name, action });
    } catch (e) { fail(e, setErrors); }
  };
  return (
    <>
      <ChoiceChips value={outcome} onChange={(v) => { setOutcome(v); setErrors({}); }} error={errors.outcome} options={CALL_OUTCOMES.map((o) => ({ value: o, label: o }))} />
      <Field label="Minutes on the call (optional)" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" maxLength={3} />
      <Field label="Note (optional)" value={note} onChangeText={setNote} multiline placeholder="Budget, timing, objections…" />
      <Actions label="Save call" icon="phone" onSubmit={submit} />
    </>
  );
}

export function addNote(lead, { onDone } = {}) {
  openSheet(<NoteForm lead={lead} onDone={onDone} />, { title: 'Add a note', sub: lead.name });
}

function NoteForm({ lead, onDone }) {
  const [text, setText] = useState('');
  const [errors, setErrors] = useState({});
  const submit = async () => {
    if (!text.trim()) { haptic.error(); setErrors({ text: 'Write a note first.' }); return; }
    try {
      await api.addNote(lead.id, text);
      closeSheet();
      done();
      onDone?.();
      toast('Note added', { detail: lead.name });
    } catch (e) { fail(e); }
  };
  return (
    <>
      <Field value={text} onChangeText={(v) => { setText(v); setErrors({}); }} multiline autoFocus placeholder="What happened, what’s next" error={errors.text} maxLength={2000} accessibilityLabel="Note" />
      <Actions label="Save note" onSubmit={submit} />
    </>
  );
}

export function messageLead(detail, { channel } = {}) {
  openSheet(<MessageForm detail={detail} initialChannel={channel} />, { title: 'Send a message', sub: detail.lead.name });
}

const CH_LABEL = { whatsapp: 'WhatsApp', sms: 'SMS', email: 'Email' };
function MessageForm({ detail, initialChannel = 'whatsapp' }) {
  const { user } = useSession();
  const { lead, client, templates = [], channels = {} } = detail;
  const [channel, setChannel] = useState(initialChannel);
  const [tpl, setTpl] = useState(null);
  const [body, setBody] = useState('');
  const fill = (t) => t.body
    .replace(/\{\{name\}\}/g, lead.name.split(' ')[0])
    .replace(/\{\{client\}\}/g, client?.name || '')
    .replace(/\{\{agent\}\}/g, user.name.split(' ')[0]);
  const list = templates.filter((t) => t.channel === channel);
  const connected = !!channels[channel];
  const noEmail = channel === 'email' && !lead.email;
  const tooLong = channel === 'sms' && body.length > 320;
  const send = async () => {
    try {
      await api.sendMessage(lead.id, { channel, templateId: tpl, body });
      closeSheet();
      done();
      toast(api.mode === 'demo' ? `${CH_LABEL[channel]} recorded on the lead` : `${CH_LABEL[channel]} sent to ${lead.name}`, {
        detail: api.mode === 'demo' ? 'Demo mode records messages without delivering them.' : undefined,
      });
    } catch (e) { fail(e); }
  };
  return (
    <>
      <Segmented options={['whatsapp', 'sms', 'email'].map((c) => ({ value: c, label: CH_LABEL[c] }))} value={channel} onChange={(c) => { setChannel(c); setTpl(null); }} />
      {!connected ? <Notice icon="plug" tone="warn">{`${CH_LABEL[channel]} isn’t connected. A Super Admin can connect it in Integrations.`}</Notice> : null}
      {noEmail ? <Notice icon="mail" tone="warn">This lead has no email address.</Notice> : null}
      {list.length ? (
        <View style={{ gap: 8 }}>
          <T v="label">Start from a template</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {list.map((t) => <Chip key={t.id} label={t.name} active={tpl === t.id} onPress={() => { setTpl(t.id); setBody(fill(t)); }} />)}
          </View>
        </View>
      ) : null}
      <Field label="Message" value={body} onChangeText={setBody} multiline placeholder={`Write a ${CH_LABEL[channel]} message`} maxLength={2000}
        error={tooLong ? 'SMS must be 320 characters or fewer.' : undefined} hint={channel === 'sms' ? `${body.length} of 320 characters` : undefined} />
      <Actions label="Send" icon="send" onSubmit={send} disabled={!connected || noEmail || tooLong || !body.trim()} />
    </>
  );
}

// ---------------------------------------------------------------- availability
const AV_COLOR = { available: C.ok, break: C.warn, offline: C.text4 };
export function changeAvailability(person, { self, onChanged } = {}) {
  openMenu({
    title: self ? 'Your availability' : `${person.name}’s availability`,
    sub: 'Only people marked available receive new leads automatically.',
    value: person.availability,
    options: Object.entries(AVAILABILITY).map(([k, a]) => ({ value: k, label: a.label, icon: a.icon, iconColor: AV_COLOR[k] })),
    onPick: async (v) => {
      if (v === person.availability) return;
      try {
        const res = await api.setAvailability(person.id, v);
        done();
        onChanged?.(res);
        toast(self ? `You’re now ${AVAILABILITY[v].label.toLowerCase()}` : `${person.name} is now ${AVAILABILITY[v].label.toLowerCase()}`, {
          detail: v === 'available' ? 'New leads can be routed again.' : 'New leads go to others until this changes.',
        });
      } catch (e) { fail(e); }
    },
  });
}

// ---------------------------------------------------------------- search
export function openSearch() {
  openSheet(<SearchSheet />, { title: 'Find a lead', sub: 'Search by name, lead ID or phone number.' });
}

function SearchSheet() {
  const [q, setQ] = useState('');
  const [state, setState] = useState({ rows: [], loading: false, error: null });
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setState({ rows: [], loading: false, error: null }); return undefined; }
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    const t = setTimeout(() => {
      api.search(term).then((rows) => live && setState({ rows, loading: false, error: null }), (error) => live && setState({ rows: [], loading: false, error }));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  return (
    <>
      <Field value={q} onChangeText={setQ} autoFocus placeholder="Name, BV-ID or phone" autoCorrect={false} returnKeyType="search" accessibilityLabel="Search leads"
        right={state.loading ? <ActivityIndicator color={C.gold400} /> : <Icon name="search" size={18} color={C.text3} />} />
      {state.error ? <T v="sm" color={C.bad}>{state.error.message}</T> : null}
      {q.trim().length >= 2 && !state.loading && !state.rows.length && !state.error ? <T v="sm">No leads match “{q.trim()}”.</T> : null}
      <View style={{ marginHorizontal: -S[5] }}>
        {state.rows.map((l) => (
          <Press key={l.id} onPress={() => { closeSheet(); showLead(l.id); }} accessibilityRole="button" style={st.person}>
            <Avatar name={l.name} size={36} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="strong" numberOfLines={1}>{l.name}</T>
              <T v="sm" numberOfLines={1}>{[l.id, l.clientCode, l.branchName].filter(Boolean).join(', ')}</T>
            </View>
            <StatusPill status={l.status} />
          </Press>
        ))}
      </View>
    </>
  );
}

const st = StyleSheet.create({
  notice: { flexDirection: 'row', gap: S[3], padding: S[3], borderRadius: R.sm, borderWidth: 1, backgroundColor: C.ink1 },
  day: { width: 56, paddingVertical: S[2], borderRadius: R.sm, alignItems: 'center', gap: 2, backgroundColor: C.ink1, borderWidth: 1, borderColor: C.line2 },
  dayOn: { backgroundColor: C.gold400, borderColor: C.gold400 },
  slot: { paddingHorizontal: S[3], minHeight: 40, justifyContent: 'center', borderRadius: R.sm, backgroundColor: C.ink1, borderWidth: 1, borderColor: C.line2 },
  chosen: { flexDirection: 'row', gap: S[2], alignItems: 'center', padding: S[3], borderRadius: R.sm, backgroundColor: C.goldA08 },
  person: { flexDirection: 'row', alignItems: 'center', gap: S[3], minHeight: 60, paddingHorizontal: S[5], paddingVertical: S[2], overflow: 'hidden' },
  queueIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.goldA12, alignItems: 'center', justifyContent: 'center' },
});
