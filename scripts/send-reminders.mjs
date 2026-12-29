// Sends planner reminders as Web Push notifications. Run every few minutes by
// .github/workflows/reminders.yml. Each signed-in person's app keeps
//   users/{uid}/push/schedule  { items: [{ id, at, title, body, url, hab? }] }
//   users/{uid}/push/subs      { [deviceId]: { endpoint, keys } }
// and this script records what it has sent in users/{uid}/push/sent.
// Logs only counts: GitHub Actions logs of a public repo are public.
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import webpush from 'web-push';

const PROJECT = process.env.FIREBASE_PROJECT || 'planner-2027-fkwgn';
const SITE = 'https://viv605.github.io/planner-2027/';
const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env;
if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) throw new Error('VAPID keys are missing');

initializeApp({ credential: applicationDefault(), projectId: PROJECT });
const db = getFirestore();
webpush.setVapidDetails(SITE, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

const now = Date.now();
const EARLY = 4 * 60e3;                 // send up to 4 minutes before the time
const LATE_CLASS = 20 * 60e3;           // a class reminder is useless much after
const LATE_OTHER = 3 * 60 * 60e3;       // homework, countdowns and habits can be later
const KEEP = 2 * 24 * 60 * 60e3;
const TEST = process.env.TEST_PUSH === 'true'; // manual run with "test" ticked

const groups = new Map();
for (const d of (await db.collectionGroup('push').get()).docs) {
  const user = d.ref.parent.parent;
  if (!user || user.parent.id !== 'users') continue;
  if (!groups.has(user.id)) groups.set(user.id, {});
  groups.get(user.id)[d.id] = d.data();
}

let users = 0, devices = 0, delivered = 0, skipped = 0, dropped = 0;

// Returns false if every device failed for a reason that may pass (like the push service being down), so it's tried again next run.
async function send(uid, subs, gone, payload) {
  let ok = 0, retry = 0;
  for (const [sid, s] of subs) {
    if (gone.has(sid)) continue;
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: 3600, urgency: 'high' });
      delivered++;
      ok++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) {
        gone.add(sid);
        dropped++;
        await db.doc(`users/${uid}/push/subs`).update({ [sid]: FieldValue.delete() });
      } else {
        if (!(e.statusCode >= 400 && e.statusCode < 500) || e.statusCode === 429) retry++;
        console.error('push failed with status', e.statusCode || 'unknown');
      }
    }
  }
  return ok > 0 || !retry;
}
for (const [uid, u] of groups) {
  const subs = Object.entries(u.subs || {}).filter(([, s]) => s && s.endpoint && s.keys);
  const items = Array.isArray(u.schedule?.items) ? u.schedule.items : [];
  if (!subs.length) continue;
  users++;
  devices += subs.length;
  if (TEST) {
    await send(uid, subs, new Set(), JSON.stringify({ title: 'Test reminder', body: 'Your planner reminders are working.', tag: 'test', url: './' }));
    continue;
  }
  if (!items.length) continue;
  const sent = new Set(Array.isArray(u.sent?.ids) ? u.sent.ids : []);
  const due = items.filter(x => x && x.id && typeof x.at === 'number' && !sent.has(x.id)
    && x.at <= now + EARLY && x.at > now - (String(x.id).startsWith('b') ? LATE_CLASS : LATE_OTHER));
  if (!due.length) continue;

  let habitList = null;
  const gone = new Set();
  for (const x of due) {
    sent.add(x.id);
    let body = x.body || '';
    if (x.ck && x.day) { // morning plan / evening wrap-up: skip if it's already done
      const m = (await db.doc(`users/${uid}/planner/m${String(x.day).slice(0, 7)}`).get()).data() || {};
      if (m.ck?.[+String(x.day).slice(8)]?.[x.ck]) { skipped++; continue; }
    }
    if (x.hab) {
      habitList ??= (await db.doc(`users/${uid}/planner/habits`).get()).data()?.list || [];
      const m = (await db.doc(`users/${uid}/planner/m${String(x.hab).slice(0, 7)}`).get()).data() || {};
      const day = +String(x.hab).slice(8);
      // hid: one habit's own reminder. habs: the habits planned that day (older schedules have neither).
      const pool = x.hid ? habitList.filter(h => h.id === x.hid)
        : Array.isArray(x.habs) ? habitList.filter(h => x.habs.includes(h.id)) : habitList;
      const left = pool.filter(h => !(m.c?.[h.id] || []).includes(day) && !(m.s?.[h.id] || []).includes(day));
      if (!left.length) { skipped++; continue; }
      if (!x.hid) body = `${left.length} left today: ${left.slice(0, 3).map(h => h.name).join(', ')}${left.length > 3 ? '…' : ''}`;
    }
    const payload = JSON.stringify({ title: x.title || '2027 planner', body, tag: x.id, url: x.url || './' });
    if (!(await send(uid, subs, gone, payload))) sent.delete(x.id);
  }
  const keep = [...sent].filter(id => items.some(x => x.id === id && x.at > now - KEEP));
  await db.doc(`users/${uid}/push/sent`).set({ ids: keep, at: now }, { merge: true });
}

// Once a day (Sydney time) copy each person's planner into users/{uid}/backups/{date}, keeping the newest 14.
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(new Date(now));
let backups = 0;
for (const [uid, u] of groups) {
  if (u.sent?.bk === day) continue;
  try {
    const snap = await db.collection(`users/${uid}/planner`).get();
    if (!snap.empty) {
      const docs = {};
      snap.forEach(d => { docs[d.id] = d.data(); });
      if (Buffer.byteLength(JSON.stringify(docs)) > 900000) { console.error('a backup was too large and was skipped'); continue; }
      await db.doc(`users/${uid}/backups/${day}`).set({ at: now, n: snap.size, docs });
      const all = (await db.collection(`users/${uid}/backups`).select().get()).docs.sort((a, b) => (a.id < b.id ? 1 : -1));
      for (const old of all.slice(14)) await old.ref.delete();
      backups++;
    }
    await db.doc(`users/${uid}/push/sent`).set({ bk: day }, { merge: true });
  } catch (e) {
    console.error('backup failed:', e.code || e.message);
  }
}

console.log(`${TEST ? 'TEST: ' : ''}backups made: ${backups}`);
console.log(`${TEST ? 'TEST: ' : ''}checked ${users} user(s) with ${devices} device(s): delivered ${delivered}, skipped ${skipped}, removed ${dropped} old device(s)`);
