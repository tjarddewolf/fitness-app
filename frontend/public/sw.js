/* Generated at build time by scripts/generate-sw.mjs. */
const CACHE_NAME = 'fitboii-__FITBOII_CACHE_HASH__'
const PRECACHE_URLS = __FITBOII_PRECACHE_URLS__
const BASE_PATH = __FITBOII_BASE_PATH__
const OFFLINE_URL = __FITBOII_OFFLINE_URL__

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('fitboii-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE_PATH)) return
  if (url.pathname.startsWith(`${BASE_PATH}api/`)) return

  if (request.mode === 'navigate') {
    // Keep the precached HTML intact: an arbitrary JS/JSON navigation must
    // never replace the offline SPA fallback.
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)))
    return
  }

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok && response.type === 'basic') {
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()))
          }
          return response
        }),
    ),
  )
})
