const CACHE_NAME = 'h4sx-pwa-20261223-v107-live-chat-image-quota';
const APP_SHELL = [
  './index.htm',
  './preview-bypass.js?v=default-on-20261021',
  './review/review-presentation.js?v=review-identity-fix-20261110',
  './styles.css?v=20261223-hero-status-nav',
  './theme-pro.css?v=20261222-pro-v12',
  './app.js?v=20261223-hero-status-nav',
  './changelog-loader.js?v=changelog-v69-20261222',
  './h4sx-intro.html?v=hs-intro-v10-smooth-20261221',
  './review-media.js?v=admin-feedback-edit-20261015',
  './review-submit-client.js?v=review-submit-recovery2-20261222',
  './live-chat-media.js?v=20261223-chat-image-v1',
  './manifest.webmanifest'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('h4sx-pwa-') && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/api/') || /^\/item(?:\/|$)/.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    const navigationCacheKey = /^\/review(?:\/|$)/.test(url.pathname) ? '/review' : url.pathname.endsWith('/h4sx-intro.html') ? './h4sx-intro.html?v=hs-intro-v10-smooth-20261221' : './index.htm';
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(navigationCacheKey, copy));
          return response;
        })
        .catch(() => caches.match(navigationCacheKey))
    );
    return;
  }

  if (['style', 'script', 'image', 'font'].includes(request.destination)) {
    event.respondWith(
      caches.match(request).then(cached => {
        const fresh = fetch(request).then(response => {
          if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
          return response;
        }).catch(() => cached);
        return cached || fresh;
      })
    );
  }
});

self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (e) { payload = { body: event.data ? event.data.text() : '' }; }
  const title = String(payload.title || 'H4SX STORE').slice(0, 100);
  const options = {
    body: String(payload.body || 'Status pesanan anda telah dikemas kini.').slice(0, 240),
    icon: payload.icon || 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png',
    badge: payload.badge || 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png',
    tag: String(payload.tag || 'h4sx-order-update'),
    renotify: true,
    data: { url: String(payload.url || './') }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        if ('focus' in client && client.url.includes(self.location.origin)) {
          if ('navigate' in client && targetUrl) client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
