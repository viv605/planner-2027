// Brings entries from the private "planner inbox" Google Sheet into the planner, and keeps a
// read-only copy of the planner in the sheet's Planner tab. Run by .github/workflows/reminders.yml
// right after the reminders, with the same keyless Google sign-in (the reminder-sender service account).
//
// The sheet has to be shared with reminder-sender@planner-2027-fkwgn.iam.gserviceaccount.com as an
// editor, and the Google Sheets API has to be turned on for the planner-2027-fkwgn project.
// See "Planner inbox sheet" in README.md and scripts/sheet-lib.mjs for the sheet's layout.
// Logs only counts: GitHub Actions logs of a public repo are public.
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { GoogleAuth } from 'google-auth-library';
import { createHash } from 'node:crypto';
import { applySheet, snapshot, headerOk, ENTRY_HEAD, REMOVE_HEAD, PLANNER_HEAD } from './sheet-lib.mjs';

const PROJECT = process.env.FIREBASE_PROJECT || 'planner-2027-fkwgn';
const SHEET = process.env.PLANNER_SHEET_ID || '1eRPY-OzrxOoIDRSH4Wqj5XMPOiK-StVkc7RU0DALMQ0';
const API = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET}`;

initializeApp({ credential: applicationDefault(), projectId: PROJECT });
const db = getFirestore();
const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets'] });

async function sheets(path, init = {}) {
  const token = await auth.getAccessToken();
  const res = await fetch(API + path, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers } });
  if (!res.ok) {
    // Only Google's short reason codes go in the log (like SERVICE_DISABLED), never its message,
    // which can name the project or the account.
    const body = await res.json().catch(() => ({}));
    const codes = [body.error?.status, ...(body.error?.details || []).map((d) => d.reason)]
      .filter((c) => typeof c === 'string' && /^[A-Z_]{3,60}$/.test(c));
    const why = codes.length ? ` [${[...new Set(codes)].join(', ')}]` : '';
    const hint = res.status === 403 ? ' (is the sheet shared with the service account, and is the Sheets API turned on?)' : '';
    throw new Error(`Sheets API answered ${res.status}${why}${hint}`);
  }
  return res.json();
}

// Which person's planner: the only one there, unless PLANNER_UID says otherwise.
async function findUser() {
  if (process.env.PLANNER_UID) return process.env.PLANNER_UID;
  const users = await db.collection('users').listDocuments();
  if (users.length !== 1) throw new Error(`found ${users.length} planners; set PLANNER_UID to pick one`);
  return users[0].id;
}

const sydneyToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(new Date());
const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

const uid = await findUser();
const plannerCol = db.collection(`users/${uid}/planner`);
const stateRef = db.doc(`users/${uid}/sync/sheet`);

// 1. Read the sheet. A missing tab or a changed header row means "leave that tab alone".
const meta = await sheets('?fields=sheets.properties.title');
const tabs = new Set((meta.sheets || []).map(s => s.properties.title));
const want = ['Entries', 'Remove'].filter(t => tabs.has(t));
const got = {};
if (want.length) {
  const q = want.map(t => `ranges=${encodeURIComponent(t === 'Entries' ? 'Entries!A1:J' : 'Remove!A1:C')}`).join('&');
  const r = await sheets(`/values:batchGet?${q}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`);
  want.forEach((t, i) => { got[t] = r.valueRanges?.[i]?.values || []; });
}
const rowsOf = (t, head) => (got[t] && headerOk(got[t][0], head) ? got[t].slice(1) : null);
const entryRows = rowsOf('Entries', ENTRY_HEAD);
const removeRows = rowsOf('Remove', REMOVE_HEAD);
if (tabs.has('Entries') && !entryRows) console.error('Entries tab header row has changed, so it was skipped');
if (tabs.has('Remove') && !removeRows) console.error('Remove tab header row has changed, so it was skipped');

// 2. Apply it to the planner in one transaction, so a change made in the app at the same moment isn't lost.
const result = await db.runTransaction(async tx => {
  const [snap, state] = await Promise.all([tx.get(plannerCol), tx.get(stateRef)]);
  const docs = {};
  snap.forEach(d => { docs[d.id] = d.data(); });
  const prev = state.data() || {};
  const out = applySheet(docs, entryRows, removeRows, prev.map || {});
  for (const k of out.touched) tx.set(plannerCol.doc(k), docs[k]);
  tx.set(stateRef, { map: out.map, at: Date.now() }, { merge: true });
  return { ...out, docs, snapHash: prev.snap };
});

// 3. Write the status columns back, and refresh the Planner tab when the planner has changed.
const data = [];
const col = rows => rows.map(v => [v]);
if (result.entryStatus && JSON.stringify(result.entryStatus) !== JSON.stringify(entryRows.map(r => String(r[9] ?? '').trim())))
  data.push({ range: `Entries!J2:J${result.entryStatus.length + 1}`, values: col(result.entryStatus) });
if (result.removeStatus && JSON.stringify(result.removeStatus) !== JSON.stringify(removeRows.map(r => String(r[2] ?? '').trim())))
  data.push({ range: `Remove!C2:C${result.removeStatus.length + 1}`, values: col(result.removeStatus) });

let copied = false;
if (tabs.has('Planner')) {
  const rows = snapshot(result.docs, sydneyToday()).slice(0, 990); // the tab has 1000 rows
  const h = hash(rows);
  if (h !== result.snapHash) {
    await sheets(`/values/${encodeURIComponent('Planner!A2:L')}:clear`, { method: 'POST', body: '{}' });
    const stamp = 'Copied ' + new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', dateStyle: 'medium', timeStyle: 'short' }).format(new Date());
    data.push({ range: 'Planner!A1:L1', values: [[...PLANNER_HEAD, stamp]] });
    if (rows.length) data.push({ range: `Planner!A2:K${rows.length + 1}`, values: rows });
    copied = h;
  }
}
if (data.length) await sheets('/values:batchUpdate', { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data }) });
if (copied) await stateRef.set({ snap: copied }, { merge: true });

for (const n of result.notes) console.error(n);
const errors = (result.entryStatus || []).filter(s => s.startsWith('error')).length;
console.log(`sheet sync: changed ${result.touched.size} planner section(s), ${errors} row(s) with errors, planner copy ${copied ? 'refreshed' : 'unchanged'}`);
