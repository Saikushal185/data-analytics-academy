// Minimal service worker: offline app-shell + cached content payload.
// Playgrounds and the AI tutor still need the network.
const CACHE = 'daa-v3'
const SHELL = ['/', '/icon.svg', '/manifest.webmanifest']

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('daa-') && k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const { request } = e
  if (request.method !== 'GET') return
  const url = new URL(request.url)

  if (url.origin !== location.origin) return
  // Content payload: network-first, fall back to cache (offline reading).
  if (url.pathname === '/api/content') {
    e.respondWith(
      fetch(request)
        .then(async (res) => {
          if (res.ok) await (await caches.open(CACHE)).put(request, res.clone()).catch(() => {})
          return res
        })
        .catch(() => caches.match(request)),
    )
    return
  }
  // Other API calls: always network (auth/progress/sql/tutor).
  if (url.pathname.startsWith('/api/')) return

  // Navigations: serve cached shell when offline.
  if (request.mode === 'navigate') {
    e.respondWith(fetch(request).catch(() => caches.match('/')))
    return
  }
  // Static assets: cache-first (hashed filenames are safe to cache).
  e.respondWith(
    caches.match(request).then(
      (hit) =>
        hit ||
        fetch(request).then((res) => {
          if (
            res.ok &&
            !url.search &&
            (url.pathname.startsWith('/assets/') || SHELL.includes(url.pathname))
          ) {
            const copy = res.clone()
            caches
              .open(CACHE)
              .then((c) => c.put(request, copy))
              .catch(() => {})
          }
          return res
        }),
    ),
  )
})
