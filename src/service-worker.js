const release = /* BUILD_RELEASE */ null
const scope = self.registration.scope
const prefix = 'workout-log:program:' + scope + ':'
const cacheName = prefix + release.id
const url = path => new URL(path, scope).href
const shell = url(release.shell)
const assets = new Set(release.files.map(url))

self.addEventListener('install', event => {
  // Cache a complete release before it can become active.
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName)
      await cache.addAll([...assets].map(asset => new Request(asset, { cache: 'reload' })))
    } catch (error) {
      await caches.delete(cacheName)
      throw error
    }
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    const older = keys.slice(0, keys.indexOf(cacheName)).filter(key => key.startsWith(prefix))
    await Promise.all(older.map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('message', event => {
  if (event.data === 'WORKOUT_LOG_VERSION') event.ports[0]?.postMessage(release.version)
  if (event.data === 'WORKOUT_LOG_ACTIVATE') event.waitUntil(self.skipWaiting())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const target = new URL(request.url)
  target.search = ''
  const isHome = request.mode === 'navigate' && (target.href === scope || target.href === url('index.html'))
  if (!isHome && !assets.has(target.href)) return
  event.respondWith(caches.match(isHome ? shell : target.href, { cacheName })
    .then(cached => cached ?? fetch(request)))
})
