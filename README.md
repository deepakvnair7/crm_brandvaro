# Brandvaro CRM (Android and iOS)

Every lead. Every opportunity.

A mobile CRM for digital marketing agencies and the businesses they serve. It covers capturing, routing, working and measuring leads across clients and branches. One React Native (Expo) codebase builds both the Android and the iOS app. There is no web app.

## Status: read this first

- **Nothing has been installed, built or run.** As instructed, this is source code only. No `npm install`, no build, no device test. Expect a first-run pass to fix whatever a real compile turns up.
- **The existing Brandvaro backend was not found.** The project folder was empty, the connected Supabase account had no projects, and this machine has no Node.js or Git. So the app runs on an **on-device demo backend** (`src/data/demo-backend.js`) behind a single adapter (`src/data/api.js`). It enforces the same rules the real server must enforce. Replacing it is described below.
- Status names, roles and permissions are in `src/config/` so they can be aligned with the real backend in one place.

## What’s in the app

| Area | Screen | Notes |
| --- | --- | --- |
| Home | `app/(app)/(tabs)/index.js` | A different home for each role (agency, business, team, personal). Every number in the summary sentence and the tiles opens exactly the records it counts. |
| Leads | `(tabs)/leads.js`, `lead-list.js`, `lead/[id].js` | Inbox with search, queues, filters, status counts, bulk assign and bulk status, and CSV export. The lead page covers call, WhatsApp, SMS, email, status, follow-ups, notes, owner and timeline. |
| Follow-ups | `(tabs)/follow-ups.js`, `followup-list.js` | Overdue, today, later and done. Complete, reschedule or cancel, with undo. |
| Pipeline | `(tabs)/pipeline.js` | Swipeable stage columns. Long press a card to move it. |
| Calendar | `calendar.js` | Month grid plus the selected day’s agenda. |
| Messages | `messages.js` | Sent messages with delivery status, plus message templates. |
| Analytics | `analytics.js` | Reach, speed, conversion, sources, arrival heatmap and lost reasons. |
| Campaigns | `campaigns.js` | Spend, cost per lead, conversion and return on spend for each campaign. |
| Insights | `insights.js` | Rules computed from live data. Each card opens the leads behind it. |
| Reports | `reports.js` | Source, team, follow-up, branch, lost-reason and campaign tables, sortable, exported as CSV through the share sheet. |
| Clients | `clients.js` | Every client at a glance. Switch the workspace to one client. |
| Team | `team.js` | Availability, workload, add, edit and deactivate (with a preview of what moves where). |
| Integrations | `integrations.js` | Lead sources and channels. Keys are shown masked, and only Super Admins change them. |
| Notifications | `notifications.js` | Assignments, overdue follow-ups, queue and call-target alerts. |
| Settings | `settings.js` | Comfort settings, lead routing rules, read-only status list and demo controls. |

Roles: Super Admin, BDM, Owner, Area Manager, Manager, Head Telecaller, Telecaller and Viewer. What each role can see and do is in `src/config/roles.js` (`MATRIX`). The bottom tabs per role are set by `tabsFor()`.

### Rules the code follows

- **Numbers are links to their records.** Each dashboard, analytics, report, insight and integration count is computed with the same filter its list uses, so the list length equals the number tapped.
- **Every action reports back.** Each save shows a toast that says what happened, and where it makes sense offers Undo. Failures say what went wrong and offer Retry. Offline, empty, loading and no-access states are handled on every screen.
- **Scope is enforced on the server side.** Client, branch and owner scope, permissions, and phone and email masking all live in the backend, not in the screens.
- **Large lists stay fast.** Lists are virtualised with fixed row heights, load in pages of 100, use a stale-while-revalidate cache, and refresh quietly after writes.
- **Accessibility.** Screen-reader labels throughout, 44 pt touch targets, text that scales up to 1.6×, and reduced motion and vibration preferences.

### Design

Dark theme, about 60% black, 30% gold and 10% white. Headings use Manrope and interface text uses Inter. Tokens are in `src/theme/tokens.js`. Charts use a single gold hue and a single axis, and you tap or drag to read values.

## Running it later

Install Node.js LTS first. Then, in this folder:

```
npm install
npx expo install --fix
npx expo start
```

Open the project in Expo Go, or in an Android emulator or iOS simulator. The sign-in screen lists one demo account for each role.

### Store builds (when you’re ready)

1. Add `assets/icon.png` (1024×1024) and `assets/splash.png`, then reference them in `app.json` (`icon`, `splash`, `android.adaptiveIcon`).
2. Install the EAS CLI (`npm i -g eas-cli`), run `eas login`, then `eas build:configure`.
3. Build:

```
eas build -p android
eas build -p ios
```

## Connecting the real Brandvaro backend

Screens only ever call `api` from `src/data/api.js`. To go live:

1. Create `src/data/http-backend.js` that exports `createHttpBackend()`. It returns an object with the same functions and return shapes as `createDemoBackend()`. Each function takes the signed-in user id first. The full list is the `api` object in `api.js`. The fields screens rely on are exactly what each function in `demo-backend.js` returns, so use those as the contract.
2. In `api.js`, change `initBackend()` to use `createHttpBackend()`, and give the returned object `mode: 'live'`. The demo data panel in Settings hides when `mode` isn’t `'demo'`.
3. Map errors to `{ code, message }`. The codes are `offline`, `network`, `forbidden`, `not_found`, `validation` (with `fields` for inline form errors) and `auth`.
4. For realtime, forward server events (WebSocket or SSE) into the backend object’s `events` emitter: `events.emit('lead', { lead, ownerId })` and `events.emit('notification', detail)`. The app already refreshes its data on these and tells the owner about a newly assigned lead (`src/lib/session.js`).
5. Replace the demo account picker in `app/sign-in.js` with the backend’s existing sign-in. Store the session token with `expo-secure-store`, never in AsyncStorage.

Keep these on the server, as the demo backend does: multi-client isolation, role permissions, phone and email masking for roles without `pii.view`, lead routing and availability, the follow-up lifecycle (`scheduled` to `done`, `missed` or `cancelled`), and integration credentials. The app never receives a full key, only the last four characters.

Align these with the existing backend before launch:

- `src/config/vocabulary.js`: lead statuses, lost reasons, sources, follow-up types and outcomes, availability values, and the 15-minute first-call target.
- `src/config/roles.js`: role keys, ranks and the permission matrix.

## Known limits

- **No push notifications yet.** This needs `expo-notifications` plus server-side sending. Notifications currently appear in the app.
- **Read-only offline.** Cached data stays readable, and changes made offline fail with a clear message rather than being queued.
- **Integration keys are simulated** in demo mode.
- **Reset needs a restart.** After Reset demo data, close and reopen the app.

## Project layout

```
app/                    screens (expo-router)
  _layout.js            fonts, splash, theme, sheet and toast hosts
  sign-in.js
  (app)/                signed-in area
    (tabs)/             Home, Leads, Follow-ups, Pipeline, More
    lead/[id].js        lead detail
    lead-list.js, followup-list.js   filtered lists opened from numbers
    calendar.js, messages.js, analytics.js, campaigns.js, insights.js,
    reports.js, clients.js, team.js, integrations.js, notifications.js, settings.js
src/
  config/               vocabulary and roles (align with the backend)
  data/                 api adapter, demo backend, seed data
  flows/leadActions.js  shared actions: status, follow-ups, assign, call, message
  lib/                  session, query cache, links, CSV, formatting, preferences
  theme/tokens.js       colours, type, spacing
  ui/                   components, charts, sheets, toasts, states
  views/                lead browser and follow-up board
```
