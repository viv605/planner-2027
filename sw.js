// Offline support: the app's own files are fetched fresh when online (checked with
// GitHub every time, so updates show up straight away) and served
// from the cache when offline. Fonts and the Firebase library are cached after first use.
// Your planner data itself is kept offline by Firestore, not by this file.
const CACHE = 'planner-v12';
// Firebase and the fonts have their own cache, so an app update can't leave you without them offline.
const LIBCACHE = 'planner-libs-1';
const FB = 'https://www.gstatic.com/firebasejs/10.14.1/'; // same version as js/store.js
const LIBFILES = ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(f => FB + f);
const SLOW = 4000; // on a bad connection, open from the saved copy after this long...
let slowUntil = 0; // ...and don't wait again for each file after that
const FILES = [
  './', './index.html', './css/app.css', './js/app.js', './js/merge.js', './js/store.js', './js/firebase-config.js', './js/push-config.js',
  './manifest.webmanifest', './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png', './icons/favicon-64.png',
];

self.addEventListener('install', e => {
  e.waitUntil(Promise.all([
    caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))),
    caches.open(LIBCACHE).then(async c => {
      for (const f of LIBFILES) if (!(await c.match(f))) await c.add(f);
    }).catch(() => {}),
  ]));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== LIBCACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const LIBS = ['www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const save = (name, req, res) => {
  if (res.ok) { const copy = res.clone(); caches.open(name).then(c => c.put(req, copy)).catch(() => {}); }
  return res;
};

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    const t0 = Date.now();
    let done = false;
    const net = fetch(req, { cache: 'no-cache' }).then(res => { if (Date.now() - t0 < SLOW) slowUntil = 0; return save(CACHE, req, res); });
    net.then(() => { done = true; }, () => { done = true; });
    const saved = () => caches.match(req, { ignoreSearch: true })
      .then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined));
    const late = new Promise(r => setTimeout(r, t0 < slowUntil ? 0 : SLOW))
      .then(() => {
        if (done) return net;
        if (t0 >= slowUntil) slowUntil = Date.now() + 30000;
        return saved();
      }).then(r => r || net);
    late.catch(() => {});
    e.respondWith(Promise.race([net, late]).catch(() => saved().then(r => r || Response.error())));
    e.waitUntil(net.catch(() => {}));
  } else if (LIBS.includes(url.hostname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => save(LIBCACHE, req, res))));
  }
});

// Reminders sent by scripts/send-reminders.mjs arrive here.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || '2027 planner', {
    body: d.body || '',
    tag: d.tag,
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    data: { url: d.url || './' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) {
      if (c.url.startsWith(self.registration.scope) && 'focus' in c) {
        if ('navigate' in c) c.navigate(url).catch(() => {});
        return c.focus();
      }
    }
    return clients.openWindow(url);
  }));
});
