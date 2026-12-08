// Shared Ledger — Progressive Web App Service Worker
// Offline App Shell & Static Asset Caching

const CACHE_NAME = 'shared-ledger-shell-v4';

// Essential static assets & app shells to pre-cache on install
const PRECACHE_URLS = [
  '/',
  '/dashboard',
  '/connections',
  '/notifications',
  '/ledger-offline',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icon.svg',
  '/icon-maskable.svg',
  '/icon-light.svg',
  '/apple-touch-icon.svg',
  '/splash-icon.svg',
];

// Install Event: Pre-cache core application shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_URLS).catch((err) => {
        console.warn('[SW] Pre-cache warning (some resources might be dynamic):', err);
      });
    })
  );
  self.skipWaiting();
});

// Activate Event: Cleanup old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch Event: Intelligent Offline Caching Strategy
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  const isRscRequest =
    request.headers.get('rsc') === '1' ||
    request.headers.has('next-router-state-tree') ||
    request.headers.has('next-router-prefetch') ||
    url.searchParams.has('_rsc');

  const isDynamicRoute =
    url.pathname.startsWith('/dashboard') ||
    url.pathname.startsWith('/connections') ||
    url.pathname.startsWith('/ledger') ||
    url.pathname.startsWith('/notifications');

  // 1. Database queries, Supabase calls, API routes, and Server Actions MUST go to network
  if (
    url.pathname.startsWith('/api/') ||
    url.hostname.includes('supabase.co') ||
    request.method !== 'GET' ||
    request.headers.get('next-action')
  ) {
    // Network-Only for dynamic data / actions / RSC / live views
    event.respondWith(
      fetch(request).catch(() => {
        // Fallback for offline navigation
        if (request.mode === 'navigate') {
          return caches.match('/').then((cached) => cached || new Response('Offline', { status: 503 }));
        }
        return new Response(
          JSON.stringify({ error: 'offline', message: 'You are currently offline. Live database queries require an internet connection.' }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      })
    );
    return;
  }

  // 2. Static Next.js assets (_next/static, css, js, fonts, svgs): Cache-First / Stale-While-Revalidate
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.jpg') ||
    url.pathname.endsWith('.ico') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.js')
  ) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) {
          // Return from cache immediately, revalidate in background
          fetch(request).then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(request, networkResponse);
              });
            }
          }).catch(() => {});
          return cachedResponse;
        }

        return fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, responseClone);
            });
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // 3. Navigation requests (HTML Pages / Layouts / Shell): Instant Cache-First (Stale-While-Revalidate) with fast fallback
  if (request.mode === 'navigate') {
    const isAppShellRoute =
      url.pathname === '/dashboard' ||
      url.pathname === '/connections' ||
      url.pathname === '/notifications' ||
      url.pathname.startsWith('/ledger');

    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        const networkPromise = fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const responseClone = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(request, responseClone);
              });
            }
            return networkResponse;
          })
          .catch(() => null);

        // If we already have a cached app shell, serve it immediately (0ms) and refresh cache in background
        if (cachedResponse && isAppShellRoute) {
          event.waitUntil(networkPromise);
          return cachedResponse;
        }

        // For uncached /ledger/<uuid>, race network against 1200ms timeout and fall back to cached /ledger-offline shell
        const timeoutFallback = new Promise((resolve) => {
          setTimeout(() => resolve(null), isAppShellRoute ? 1200 : 3500);
        });

        return Promise.race([networkPromise, timeoutFallback]).then((res) => {
          if (res) return res;
          if (cachedResponse) return cachedResponse;
          if (url.pathname.startsWith('/ledger/')) {
            return caches.match('/ledger-offline').then((ledgerShell) => ledgerShell || caches.match('/dashboard'));
          }
          return caches.match('/dashboard').then((dash) => dash || caches.match('/'));
        });
      })
    );
    return;
  }

  // 4. Next.js RSC client transitions: fast network race with cache fallback so navigation never stalls on slow networks
  if (isRscRequest) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        const networkPromise = fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const responseClone = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(request, responseClone);
              });
            }
            return networkResponse;
          })
          .catch(() => null);

        if (cachedResponse) {
          event.waitUntil(networkPromise);
          return cachedResponse;
        }
        return networkPromise.then((res) => res || new Response('', { status: 503 }));
      })
    );
    return;
  }

  // Default Stale-While-Revalidate for other GET requests
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const fetchPromise = fetch(request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseClone);
          });
        }
        return networkResponse;
      }).catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});
