/*
 * The service worker of JSCAD Studio.
 *
 * Only the shell of the application is cached : the code, the styles, the
 * fonts and the images. The requests to the AI providers are never cached.
 */

const CACHE_NAME = 'jscad-studio-v1'

const SHELL = [
  './',
  './demo.html',
  './index.html',
  './css/demo.css',
  './css/codemirror.css',
  './dist/jscad-web.min.js',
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

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (!isCacheable(request)) return

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached
      return fetch(request).then((response) => {
        if (!response || response.status !== 200 || response.type !== 'basic') return response
        const copy = response.clone()
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined)
        return response
      }).catch(() => cached)
    })
  )
})
