/* Little Fortune Club — service worker (install + phone notifications) */
const API = new URL(self.location).searchParams.get('api') || '';
const CACHE = 'lfc-v5';
const SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './bg-deposit.jpg', './bg-loan.jpg', './bg-payment.jpg', './bg-payout.jpg', './logo-official.jpg', './logo-watermark.png', './logo-gold.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// App files: try the network, but if it takes more than 4 seconds (slow signal), open the saved copy
// so the app never hangs on the splash screen. API calls are never cached.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: req.mode === 'navigate' });
    const net = fetch(req).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
      return res;
    });
    if (!cached) {
      try { return await net; } catch (err) { return (await caches.match('./index.html')) || Response.error(); }
    }
    const timeout = new Promise(r => setTimeout(() => r(null), 4000));
    try { return (await Promise.race([net, timeout])) || cached; } catch (err) { return cached; }
  })());
});

// Push arrives without data; ask the server what the latest update is, then show it.
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let n = { title: 'Little Fortune Club', body: 'You have a new update.' };
    try {
      const sub = await self.registration.pushManager.getSubscription();
      if (API && sub) {
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'swNotice', endpoint: sub.endpoint }) });
        const j = await r.json();
        if (j && j.ok && j.data) n = j.data;
      }
    } catch (err) {}
    // App icon badge (1, 2, 3…) on phones that support it
    try { if (self.navigator.setAppBadge) { if (n.badge > 0) await self.navigator.setAppBadge(n.badge); else if (n.badge === 0) await self.navigator.clearAppBadge(); } } catch (err) {}
    await self.registration.showNotification(n.title, {
      body: n.body,
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      tag: n.kind === 'chat' ? 'lfc-chat' : 'lfc-' + Date.now(),
      renotify: n.kind === 'chat',
      data: { url: n.kind === 'chat' ? './?tab=chat' : './' }
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) { c.postMessage({ type: 'open', url }); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
