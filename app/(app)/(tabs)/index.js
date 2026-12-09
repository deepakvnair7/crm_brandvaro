import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '../../../src/lib/session';
import { useQuery } from '../../../src/lib/query';
import { api, key } from '../../../src/data/api';
import { ROLES } from '../../../src/config/roles';
import { FUNNEL, STATUS, PIPELINE_COLUMNS, FOLLOWUP_TYPE, SLA_FIRST_RESPONSE_MIN } from '../../../src/config/vocabulary';
import { C, F, R, S } from '../../../src/theme/tokens';
import { T } from '../../../src/ui/Text';
import { Icon } from '../../../src/ui/Icon';
import { Screen } from '../../../src/ui/Screen';
import { AvailTag, Avatar, Button, Chip, Columns, Grid, IconButton, Kpi, ListRow, Panel, Press, Segmented, TempTag } from '../../../src/ui/primitives';
import { Load, SkeletonDash, EmptyState } from '../../../src/ui/States';
import { BarList, ColumnChart, Funnel, LineChart } from '../../../src/ui/charts';
import { openMenu } from '../../../src/ui/Sheet';
import { completeFollowup, openSearch } from '../../../src/flows/leadActions';
import { openLink, showFollowups, showLead, showLeads } from '../../../src/lib/links';
import { ago, date, duration, money, num, pct, plural, time } from '../../../src/lib/format';

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export default function Home() {
  const { user, clients, branches, workspace, setWorkspace, can } = useSession();
  const [days, setDays] = useState(30);
  const home = ROLES[user.role].home;
  const q = useQuery(key('dash', { days }), () => api.dashboard({ days }));
  const unread = useQuery(key('notif', { count: true }), () => api.notifications({ filter: 'unread' }), { staleTime: 60_000 });
  const where = [ROLES[user.role].label, clients.length === 1 ? clients[0].name : `${clients.length} clients`, branches.length === 1 ? branches[0].city : null].filter(Boolean).join(', ');
  const wsName = workspace === 'all' ? 'All clients' : clients.find((c) => c.id === workspace)?.name;

  return (
    <Screen
      large title={`${greeting()}, ${user.name.split(' ')[0]}`} sub={where}
      right={(
        <>
          <IconButton icon="search" label="Find a lead" onPress={openSearch} />
          <IconButton icon="bell" label="Notifications" badge={unread.data?.unread} onPress={() => router.push('/notifications')} />
        </>
      )}
      onRefresh={q.refetch} refreshing={q.refreshing}
    >
      {clients.length > 1 ? (
        <View style={{ flexDirection: 'row' }}>
          <Chip
            icon="building" label={wsName} onPress={() => openMenu({
              title: 'Workspace', sub: 'Everything in the app follows this choice.', value: workspace,
              options: [{ value: 'all', label: 'All clients', hint: `${clients.length} clients you work with` }, ...clients.map((c) => ({ value: c.id, label: c.name, hint: c.industry }))],
              onPick: setWorkspace,
            })}
          />
        </View>
      ) : null}
      <Load q={q} skeleton={<SkeletonDash />}>
        {(d) => <Body d={d} days={days} setDays={setDays} home={home} can={can} user={user} />}
      </Load>
    </Screen>
  );
}

// ----------------------------------------------------------------- hero sentence
function Num({ n, onPress, label, format = num }) {
  return (
    <T v="hero" style={st.heroNum} onPress={onPress} accessibilityRole="link" accessibilityHint={label ? `Opens ${label}` : undefined} suppressHighlighting={false}>
      {format(n)}
    </T>
  );
}

function Hero({ children, foot }) {
  return (
    <View style={st.hero} accessibilityRole="summary">
      <T v="hero">{children}</T>
      {foot ? <T v="sm" color={C.gold900} style={{ fontFamily: F.uiM }}>{foot}</T> : null}
    </View>
  );
}

const w = (n, one, many = `${one}s`) => (n === 1 ? one : many);

function HeroFor({ d, home, days, user }) {
  const k = d.kpis;
  if (home === 'personal') {
    const fresh = d.statusOpen.new || 0;
    if (!fresh && !k.overdue && !k.dueToday) return <Hero foot="New leads appear here the moment they’re assigned to you.">You’re all caught up. Nothing new or overdue right now.</Hero>;
    return (
      <Hero foot="Tap a number to open the list behind it.">
        You have <Num n={fresh} label="your new leads" onPress={() => showLeads({ owner: 'me', status: 'new', sort: 'oldest' }, 'New leads to call')} /> new {w(fresh, 'lead')} to call,{' '}
        <Num n={k.overdue} label="overdue follow-ups" onPress={() => showFollowups({ bucket: 'overdue', owner: 'me' }, 'Overdue follow-ups')} /> overdue {w(k.overdue, 'follow-up')} and{' '}
        <Num n={k.dueToday} label="follow-ups due today" onPress={() => showFollowups({ bucket: 'today', owner: 'me' }, 'Due today')} /> more due today.
      </Hero>
    );
  }
  if (home === 'team') {
    return (
      <Hero foot="Tap a number to open the list behind it.">
        <Num n={k.newToday} label="today’s leads" onPress={() => showLeads({ created: 'today' }, 'Arrived today')} /> {w(k.newToday, 'lead')} arrived today.{' '}
        {k.untouched ? (
          <>
            <Num n={k.untouched} label="leads waiting for a first call" onPress={() => showLeads({ untouched: '1', sort: 'oldest' }, 'Waiting for a first call')} /> {w(k.untouched, 'is', 'are')} waiting past the {SLA_FIRST_RESPONSE_MIN}-minute call target
          </>
        ) : <>Every new lead has had a first call</>}
        {k.unassigned ? (
          <> and <Num n={k.unassigned} label="unassigned leads" onPress={() => showLeads({ owner: 'unassigned', open: '1' }, 'No owner yet')} /> {w(k.unassigned, 'has', 'have')} no owner.</>
        ) : <>, and every open lead has an owner.</>}
      </Hero>
    );
  }
  return (
    <Hero foot="Tap a number to open the list behind it.">
      <Num n={k.created} label={`leads from the last ${days} days`} onPress={() => showLeads({ created: `${days}d` }, `New in ${days} days`)} /> {w(k.created, 'lead')} in the last {days} days,{' '}
      <Num n={k.converted} label="conversions" onPress={() => showLeads({ status: 'converted', changed: `${days}d`, sort: 'value' }, `Converted in ${days} days`)} /> converted for {money(k.revenue)}.{' '}
      {k.untouched ? (
        <><Num n={k.untouched} label="leads waiting for a first call" onPress={() => showLeads({ untouched: '1', sort: 'oldest' }, 'Waiting for a first call')} /> {w(k.untouched, 'is', 'are')} still waiting for a first call.</>
      ) : <>Every new lead has had a first call.</>}
    </Hero>
  );
}

// ----------------------------------------------------------------- body
function Body({ d, days, setDays, home, can, user }) {
  const k = d.kpis;
  const hourNow = new Date().getHours();
  const hourLabel = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`;
  const totalToday = d.hoursToday.reduce((a, b) => a + b, 0);
  const dayLabel = (t) => date(t);
  const rangeLabel = days === 7 ? '7 days' : days === 30 ? '30 days' : '90 days';
  const responseTone = k.responseMedian == null ? undefined : k.responseMedian <= SLA_FIRST_RESPONSE_MIN ? 'ok' : 'warn';

  const kpis = [];
  if (home === 'personal') {
    const me = d.me || {};
    kpis.push(
      <Kpi key="open" label="My open leads" value={num(k.open)} foot="Everything not yet won or closed" onPress={() => showLeads({ owner: 'me', open: '1', sort: 'followup' }, 'My open leads')} />,
      <Kpi key="conv" label={`Converted, ${rangeLabel}`} value={num(me.converted || 0)} foot={me.target ? `Monthly target ${me.target}` : undefined} tone={me.target && (me.converted || 0) >= me.target ? 'ok' : undefined}
        onPress={() => showLeads({ owner: 'me', status: 'converted', changed: `${days}d` }, 'My conversions')} />,
      <Kpi key="resp" label="My median first call" value={duration(me.response)} foot={`Target ${SLA_FIRST_RESPONSE_MIN}m`} tone={me.response == null ? undefined : me.response <= SLA_FIRST_RESPONSE_MIN ? 'ok' : 'warn'} />,
      <Kpi key="stale" label="Gone quiet, 3+ days" value={num(k.stale)} foot="Open, no activity since" tone={k.stale ? 'warn' : undefined} onPress={() => showLeads({ stale: '72', sort: 'activity' }, 'Gone quiet')} />,
    );
  } else {
    if (home !== 'team') {
      kpis.push(
        <Kpi key="rate" label="Conversion rate" value={pct(k.rate)} foot={`${num(k.cohortConv)} of ${num(k.created)} new leads so far`} onPress={() => showLeads({ created: `${days}d`, status: 'converted' }, 'Converted from this period')} />,
        <Kpi key="rev" label="Revenue won" value={money(k.revenue)} foot={plural(k.converted, 'conversion')} onPress={() => showLeads({ status: 'converted', changed: `${days}d`, sort: 'value' }, `Converted in ${days} days`)} />,
      );
    } else {
      kpis.push(
        <Kpi key="un" label="Waiting for a first call" value={num(k.untouched)} foot={`Past the ${SLA_FIRST_RESPONSE_MIN}-minute target`} tone={k.untouched ? 'bad' : 'ok'} onPress={() => showLeads({ untouched: '1', sort: 'oldest' }, 'Waiting for a first call')} />,
        <Kpi key="ua" label="No owner yet" value={num(k.unassigned)} foot="Open leads in the queue" tone={k.unassigned ? 'warn' : undefined} onPress={() => showLeads({ owner: 'unassigned', open: '1' }, 'No owner yet')} />,
      );
    }
    kpis.push(
      <Kpi key="resp" label="Median first call" value={duration(k.responseMedian)} foot={`Target ${SLA_FIRST_RESPONSE_MIN}m, leads from ${rangeLabel}`} tone={responseTone} onPress={can('analytics.view') ? () => router.push('/analytics') : undefined} />,
      <Kpi key="breach" label={`Missed the ${SLA_FIRST_RESPONSE_MIN}-minute target`} value={num(k.breached)} foot={`Of ${num(k.created)} new leads`} tone={k.breached ? 'warn' : undefined} onPress={() => showLeads({ created: `${days}d`, sla: 'breached' }, 'Missed the call target')} />,
      <Kpi key="od" label="Overdue follow-ups" value={num(k.overdue)} foot={`${num(k.dueToday)} more due today`} tone={k.overdue ? 'bad' : undefined} onPress={() => showFollowups({ bucket: 'overdue' }, 'Overdue follow-ups')} />,
      <Kpi key="stale" label="Gone quiet, 3+ days" value={num(k.stale)} foot={`Of ${num(k.open)} open leads`} tone={k.stale ? 'warn' : undefined} onPress={() => showLeads({ stale: '72', sort: 'activity' }, 'Gone quiet')} />,
    );
  }

  const today = (
    <Panel title="Leads today, by hour" sub={totalToday ? `${plural(totalToday, 'lead')} so far` : 'None yet today'}>
      <ColumnChart
        data={d.hoursToday.map((v, h) => ({ label: `${hourLabel(h)} to ${hourLabel((h + 1) % 24)}`, value: v }))}
        mutedFrom={hourNow + 1} summary="Tap a bar to read it" format={(v) => plural(v, 'lead')}
        xTicks={[0, 6, 12, 18].map((h) => ({ i: h, text: hourLabel(h) }))}
        onOpen={() => showLeads({ created: 'today' }, 'Arrived today')} openLabel="Today’s leads"
        accessibilityLabel={`Leads today by hour. ${totalToday} so far.`}
      />
    </Panel>
  );

  const left = [];
  const right = [];

  if (home === 'personal') {
    left.push(<Agenda key="agenda" items={d.agenda} />);
    left.push(<MyNew key="new" rows={d.myNew} total={d.statusOpen.new || 0} />);
    right.push(<View key="today">{today}</View>);
  } else {
    left.push(<View key="today">{today}</View>);
    left.push(
      <Panel key="trend" title="Daily trend" sub={`Last ${rangeLabel}`}>
        <View style={{ gap: S[5] }}>
          <View>
            <T v="smS" style={{ marginBottom: 2 }}>New leads per day</T>
            <LineChart points={d.series.map((p) => ({ t: p.t, v: p.leads, label: dayLabel(p.t) }))} height={128} summary={`${num(k.created)} in total`} format={(v) => plural(v, 'lead')}
              accessibilityLabel={`New leads per day over ${rangeLabel}, ${k.created} in total`} />
          </View>
          <View>
            <T v="smS" style={{ marginBottom: 2 }}>Conversions per day</T>
            <LineChart points={d.series.map((p) => ({ t: p.t, v: p.converted, label: dayLabel(p.t) }))} height={104} summary={`${num(k.converted)} in total`} format={(v) => plural(v, 'conversion')}
              accessibilityLabel={`Conversions per day over ${rangeLabel}, ${k.converted} in total`} />
          </View>
        </View>
      </Panel>,
    );
    left.push(
      <Panel key="funnel" title="Funnel" sub={`Leads that arrived in the last ${rangeLabel}, by how far they got`}>
        <Funnel stages={FUNNEL.map((f, i) => ({ label: f.label, value: d.funnel[i], onPress: () => showLeads({ ...f.filter, created: `${days}d` }, `${f.label}, ${rangeLabel}`) }))} />
      </Panel>,
    );
    const stages = PIPELINE_COLUMNS.filter((s) => STATUS[s].open && d.statusOpen[s]);
    right.push(
      <Panel key="stages" title="Open leads by stage" sub={plural(k.open, 'open lead')} action={{ label: 'Pipeline', onPress: () => router.push('/pipeline') }}>
        <BarList rows={stages.map((s) => ({ key: s, label: STATUS[s].label, value: d.statusOpen[s], onPress: () => showLeads({ status: s }, STATUS[s].label) }))} />
      </Panel>,
    );
    if (home !== 'team') {
      right.push(
        <Panel key="src" title="Sources" sub={`Leads and conversion, ${rangeLabel}`} action={can('analytics.view') ? { label: 'Analytics', onPress: () => router.push('/analytics') } : undefined}>
          <BarList rows={d.sources.map((s) => ({ key: s.key, label: s.label, value: s.leads, sub: `${pct(s.rate)} converted`, onPress: () => showLeads({ source: s.key, created: `${days}d` }, `${s.label}, ${rangeLabel}`) }))} />
        </Panel>,
      );
    }
    if (home === 'agency' && d.clients.length > 1) {
      right.push(
        <Panel key="clients" title="Clients" sub={`New leads in the last ${rangeLabel}`} action={can('clients.view') ? { label: 'All clients', onPress: () => router.push('/clients') } : undefined} flush>
          {d.clients.map((c) => (
            <ListRow key={c.id} onPress={() => showLeads({ client: c.id, created: `${days}d` }, c.name)} chevron
              title={c.name}
              sub={`${num(c.leads)} leads, ${pct(c.rate)} converted, first call in ${duration(c.response)}`}
              right={c.untouched ? <T v="xs" color={C.bad}>{num(c.untouched)} waiting</T> : null}
              accessibilityLabel={`${c.name}: ${c.leads} leads, ${pct(c.rate)} converted${c.untouched ? `, ${c.untouched} waiting for a first call` : ''}`}
            />
          ))}
        </Panel>,
      );
    }
    if (home === 'business' && d.branches.length > 1) {
      right.push(
        <Panel key="branches" title="Branches" sub={`New leads in the last ${rangeLabel}`} flush>
          {d.branches.map((b) => (
            <ListRow key={b.id} onPress={() => showLeads({ branch: b.id, created: `${days}d` }, b.name)} chevron
              title={b.name} sub={`${num(b.leads)} leads, ${pct(b.rate)} converted, first call in ${duration(b.response)}`} />
          ))}
        </Panel>,
      );
    }
    if (home === 'team' || home === 'business') right.push(<TeamPanel key="team" rows={d.team} can={can} />);
  }

  return (
    <View style={{ gap: S[4] }}>
      <HeroFor d={d} home={home} days={days} user={user} />
      <Segmented
        options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }]}
        value={days} onChange={setDays}
      />
      <Grid cols={2} wideCols={kpis.length > 4 ? 3 : 4}>{kpis}</Grid>
      {can('insights.view') ? <InsightTeaser /> : null}
      <Columns>
        <View style={{ gap: S[4] }}>{left}</View>
        <View style={{ gap: S[4] }}>{right}</View>
      </Columns>
    </View>
  );
}

// ----------------------------------------------------------------- panels
function Agenda({ items }) {
  const now = Date.now();
  return (
    <Panel title="Your follow-ups today" sub={items.length ? plural(items.length, 'follow-up') : undefined} action={{ label: 'All follow-ups', onPress: () => router.push('/follow-ups') }} flush>
      {!items.length ? <EmptyState compact kind="done" title="Nothing due today" body="Follow-ups you schedule show up here on the day." /> : items.slice(0, 8).map((f) => {
        const late = f.dueAt < now;
        return (
          <ListRow
            key={f.id} onPress={() => showLead(f.lead.id)}
            left={<View style={[st.timeBox, late && { backgroundColor: C.badA }]}><T v="smS" color={late ? C.bad : C.gold200}>{time(f.dueAt)}</T></View>}
            title={f.lead.name}
            sub={`${FOLLOWUP_TYPE[f.type].label}${late ? `, ${duration((now - f.dueAt) / 6e4)} late` : ''}${f.note ? `. ${f.note}` : ''}`}
            right={<Button size="sm" variant="quiet" label="Done" onPress={() => completeFollowup(f, f.lead)} accessibilityLabel={`Mark ${FOLLOWUP_TYPE[f.type].label.toLowerCase()} with ${f.lead.name} done`} />}
          />
        );
      })}
    </Panel>
  );
}

function MyNew({ rows, total }) {
  return (
    <Panel title="New leads to call" sub={total ? 'Newest first. Call within 15 minutes.' : undefined} action={total > rows.length ? { label: `All ${num(total)}`, onPress: () => showLeads({ owner: 'me', status: 'new' }, 'New leads to call') } : undefined} flush>
      {!rows.length ? <EmptyState compact kind="done" title="No new leads waiting" body="When a lead is routed to you, it appears here first." /> : rows.map((l) => (
        <ListRow key={l.id} onPress={() => showLead(l.id)} chevron
          left={<Avatar name={l.name} />}
          title={l.name}
          sub={`${l.branchName}, arrived ${ago(l.createdAt)}`}
          right={<TempTag temp={l.temp} />}
        />
      ))}
    </Panel>
  );
}

function TeamPanel({ rows, can }) {
  const list = [...rows].sort((a, b) => b.overdue - a.overdue || b.open - a.open).slice(0, 8);
  if (!list.length) return null;
  return (
    <Panel title="Team" sub="Most overdue follow-ups first" action={can('staff.view') ? { label: 'Team', onPress: () => router.push('/team') } : undefined} flush>
      {list.map((p) => (
        <ListRow key={p.id} onPress={() => showLeads({ owner: p.id, open: '1', sort: 'followup' }, `${p.name}’s open leads`)} chevron
          left={<Avatar name={p.name} />}
          title={p.name}
          sub={`${num(p.open)} open, ${num(p.converted)} converted, first call in ${duration(p.response)}`}
          meta={<View style={{ flexDirection: 'row', gap: S[2], marginTop: 4, alignItems: 'center' }}><AvailTag value={p.availability} />{p.overdue ? <T v="xs" color={C.bad}>{num(p.overdue)} overdue</T> : null}</View>}
        />
      ))}
    </Panel>
  );
}

function InsightTeaser() {
  const q = useQuery(key('insights'), () => api.insights(), { staleTime: 120_000 });
  const items = (q.data || []).filter((i) => i.tone !== 'info').slice(0, 2);
  if (!items.length) return null;
  return (
    <View style={{ gap: S[2] }}>
      {items.map((i) => (
        <Press key={i.id} onPress={() => openLink(i.href, i.title)} accessibilityRole="link" accessibilityLabel={`${i.title}. ${i.cta}`} style={st.insight}>
          <View style={[st.insIcon, { backgroundColor: i.tone === 'risk' ? C.badA : C.okA }]}>
            <Icon name={i.icon} size={18} color={i.tone === 'risk' ? C.bad : C.ok} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="strong">{i.title}</T>
            <T v="smS" color={C.gold300}>{i.cta}</T>
          </View>
          <Icon name="chevRight" size={18} color={C.text4} />
        </Press>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  hero: { backgroundColor: C.gold400, borderRadius: R.lg, padding: S[5], paddingTop: S[6], gap: S[4] },
  heroNum: { fontFamily: F.displayX, textDecorationLine: 'underline', textDecorationColor: C.goldInk, color: C.goldInk },
  timeBox: { minWidth: 72, paddingVertical: 6, paddingHorizontal: 8, borderRadius: R.xs, backgroundColor: C.goldA12, alignItems: 'center' },
  insight: { flexDirection: 'row', alignItems: 'center', gap: S[3], padding: S[4], borderRadius: R.md, backgroundColor: C.ink2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line2, overflow: 'hidden' },
  insIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
