const CACHE_NAME = 'kalike-pwa-v2'
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/kalike-192.png',
  '/icons/kalike-512.png',
  '/icons/kalike-maskable-512.png',
  '/apple-touch-icon.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME)
    await cache.addAll(APP_SHELL)
    try {
      const manifestResponse = await fetch('/offline-assets.json', { cache: 'no-store' })
      if (manifestResponse.ok) {
        const manifest = await manifestResponse.json()
        const assets = Array.isArray(manifest.assets) ? manifest.assets : []
        await Promise.allSettled(assets.map((asset) => cache.add(asset)))
      }
    } catch {
      // The shell remains available even if optional bundle precaching fails.
    }
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith('kalike-pwa-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('range')) return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request)
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME)
          await cache.put('/', response.clone())
          await cache.put('/index.html', response.clone())
        }
        return response
      } catch {
        return (await caches.match('/index.html')) || (await caches.match('/')) || Response.error()
      }
    })())
    return
  }

  if (request.destination === 'script' || request.destination === 'style' || request.destination === 'font' || request.destination === 'image' || url.pathname.startsWith('/src/') || url.pathname.startsWith('/node_modules/.vite/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME)
      const cached = await cache.match(request)
      if (cached) return cached
      try {
        const response = await fetch(request)
        if (response.ok && response.type === 'basic') await cache.put(request, response.clone())
        return response
      } catch {
        return Response.error()
      }
    })())
    return
  }

  if (APP_SHELL.includes(url.pathname)) {
    event.respondWith((async () => (await caches.match(request)) || fetch(request))())
  }
})
