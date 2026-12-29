// Sync layer: Firebase Auth + Firestore when firebase-config.js is filled in,
// otherwise the app falls back to saving in this browser only.
import { firebaseConfig } from './firebase-config.js';

const V = '10.14.1';
const U = `https://www.gstatic.com/firebasejs/${V}/`;

export const configured = !!(firebaseConfig && firebaseConfig.apiKey && !String(firebaseConfig.apiKey).startsWith('PASTE'));

let fb = null;

export async function init() {
  if (!configured) return null;
  const [a, au, fs] = await Promise.all([
    import(U + 'firebase-app.js'),
    import(U + 'firebase-auth.js'),
    import(U + 'firebase-firestore.js'),
  ]);
  const app = a.initializeApp(firebaseConfig);
  const auth = au.getAuth(app);
  let db;
  try {
    db = fs.initializeFirestore(app, {
      localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true,
    });
  } catch (e) {
    db = fs.initializeFirestore(app, { ignoreUndefinedProperties: true });
  }
  fb = { app, auth, db, au, fs };
  return fb;
}

export const onUser = cb => fb.au.onAuthStateChanged(fb.auth, cb);
export const signIn = (email, pw) => fb.au.signInWithEmailAndPassword(fb.auth, email, pw);
export const signUp = (email, pw) => fb.au.createUserWithEmailAndPassword(fb.auth, email, pw);
export const reset = email => fb.au.sendPasswordResetEmail(fb.auth, email);
export const google = () => fb.au.signInWithPopup(fb.auth, new fb.au.GoogleAuthProvider());
export const logOut = () => fb.au.signOut(fb.auth);

// Drops the connection and opens a new one. Anything waiting to be sent is kept.
export const reconnect = async () => { await fb.fs.disableNetwork(fb.db); await fb.fs.enableNetwork(fb.db); };

// Every planner section is one document under users/{uid}/planner/{key}.
export const listen = (uid, next, error) =>
  fb.fs.onSnapshot(fb.fs.collection(fb.db, 'users', uid, 'planner'), { includeMetadataChanges: true }, next, error);

// Saving reads the server's current copy and writes the merged result in one transaction, so two devices can't
// overwrite each other. It only works online: app.js keeps unsent changes on the device and sends them again.
export const commit = (uid, key, merge) =>
  fb.fs.runTransaction(fb.db, async tx => {
    // the library retries by itself, so stop if someone else has signed in since
    if (fb.auth.currentUser && fb.auth.currentUser.uid !== uid) throw Object.assign(new Error('signed out'), { code: 'cancelled' });
    const ref = fb.fs.doc(fb.db, 'users', uid, 'planner', key);
    const snap = await tx.get(ref);
    const cur = snap.exists() ? snap.data() : undefined;
    const out = merge(cur);
    if (out !== cur) tx.set(ref, out);
    return out;
  });

// Reminders live under users/{uid}/push: "schedule" (what to send and when),
// "subs" (one entry per device that turned reminders on) and "sent" (kept by the sender).
export const writePush = (uid, key, data, merge = false) =>
  fb.fs.setDoc(fb.fs.doc(fb.db, 'users', uid, 'push', key), data, { merge });

export const removeSub = (uid, id) =>
  fb.fs.setDoc(fb.fs.doc(fb.db, 'users', uid, 'push', 'subs'), { [id]: fb.fs.deleteField() }, { merge: true });

// Daily backups live under users/{uid}/backups/{YYYY-MM-DD}, made by scripts/send-reminders.mjs.
export const listBackups = async uid => {
  const s = await fb.fs.getDocs(fb.fs.collection(fb.db, 'users', uid, 'backups'));
  return s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.id < b.id ? 1 : -1)).slice(0, 20);
};

export const saveBackup = (uid, id, data) =>
  fb.fs.setDoc(fb.fs.doc(fb.db, 'users', uid, 'backups', id), data);
