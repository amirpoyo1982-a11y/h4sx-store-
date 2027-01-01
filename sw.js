const CACHE_NAME = 'h4sx-pwa-20270101-v177-robux-clean-grid';
const APP_SHELL = [
  './index.htm',
  './preview-bypass.js?v=default-off-20270101',
  './review/review-presentation.js?v=20261224-kawaii-sky-v2',
  './styles.css?v=20270101-robux-clean-grid-v1',
  './review/chibi-rating.css?v=20261224-chibi-v1',
  './review/chibi-rating.js?v=20261224-chibi-v1',
  './assets/chibi-rating/chibi-rating-1.webp',
  './assets/chibi-rating/chibi-rating-2.webp',
  './assets/chibi-rating/chibi-rating-3.webp',
  './assets/chibi-rating/chibi-rating-4.webp',
  './assets/chibi-rating/chibi-rating-5.webp',
  './theme-pro.css?v=20261229-icon-anim-v1',
  './live-chat.css?v=20261226-faq-stay-v1',
  './app.js?v=20270101-robux-clean-grid-v1',
  './customer-auth.js?v=20261229-persist-fix-v2',
  './live-chat.js?v=20261229-guest-limit-v1',
  './changelog-loader.js?v=changelog-v72-20261223',
  './h4sx-intro.html?v=hs-intro-v13-smooth-20261223',
  './review-media.js?v=20261224-image-only-v1',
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
    const navigationCacheKey = /^\/review(?:\/|$)/.test(url.pathname) ? '/review' : url.pathname.endsWith('/h4sx-intro.html') ? './h4sx-intro.html?v=hs-intro-v13-smooth-20261223' : './index.htm';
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
