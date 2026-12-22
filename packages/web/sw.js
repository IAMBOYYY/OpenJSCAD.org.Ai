/*
 * The service worker of JSCAD Studio.
 *
 * Only the shell of the application is cached : the code, the styles, the
 * fonts and the images. The requests to the AI providers are never cached.
 *
 * The cache is versioned with the hash of the build : a new build uses a new
 * cache, and the old caches are removed. The files are always fetched from
 * the network first, so an old version of the application is never kept.
 */

const BUILD_HASH = '__BUILD_HASH__'

const CACHE_NAME = `jscad-studio-${BUILD_HASH}`

const SHELL = [
  './',
  './demo.html',
  './index.html',
  './css/demo.css',
  './css/codemirror.css',
  `./dist/jscad-web.min.js?v=${BUILD_HASH}`,
  './locales/en.json',
  './imgs/favicon.png',
  './imgs/icon.svg',
  './starter/drone.js'
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(SHELL.map((url) => cache.add(url).catch(() => undefined))))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})

/*
 * Never cache the API calls, nor the requests to the AI providers.
 */
const isCacheable = (request) => {
  if (request.method !== 'GET') return false
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return false
  if (url.pathname.indexOf('/api/') === 0) return false
  return true
}

/*
 * The network first : the application is always up to date.
 * The cache is the fallback, when there is no network.
 */
const fromNetwork = (request) => fetch(request)
  .then((response) => {
    if (response && response.status === 200 && response.type === 'basic') {
      const copy = response.clone()
      caches.open(CACHE_NAME)
        .then((cache) => cache.put(request, copy))
        .catch(() => undefined)
    }
    return response
  })

const fromCache = (request) => caches.match(request).then((cached) => {
  if (cached) return cached
  // a navigation request falls back to the application itself
  if (request.mode === 'navigate') return caches.match('./index.html')
  return undefined
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (!isCacheable(request)) return

  event.respondWith(
    fromNetwork(request).catch(() => fromCache(request)).then((response) => {
      if (response) return response
      return new Response('offline', { status: 503, statusText: 'offline' })
    })
  )
})
