/*
 * The proxy: many providers block direct calls from the browser (CORS).
 * The proxy is a small function of our own (see api/proxy.mjs), which
 * forwards the request to the provider.
 */

const PROXY_PATH = '/api/proxy'

/*
 * Local endpoints (Ollama, LM Studio, ...) can only be reached directly.
 */
const isLocalUrl = (url) => {
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'http:') return true
    const host = parsed.hostname.toLowerCase()
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local')) return true
    return false
  } catch (e) {
    return false
  }
}

/*
 * Which mode is used for this provider : never, auto or always.
 */
const getProxyMode = (provider, aiSettings) => {
  if (aiSettings && aiSettings.alwaysUseProxy) return 'always'
  return (provider && provider.proxy) || 'auto'
}

/*
 * Turn a request into a request for the proxy.
 */
const buildProxyRequest = (request) => ({
  url: PROXY_PATH,
  method: request.method || 'POST',
  headers: Object.assign({}, request.headers, { 'x-target-url': request.url }),
  body: request.body
})

/*
 * A note about mixed content, for local endpoints.
 */
const localEndpointNote = (url) => {
  if (!isLocalUrl(url)) return ''
  return 'This endpoint is local: it is called directly from the browser. A page served over https cannot reach an http endpoint on your network.'
}

module.exports = { PROXY_PATH, isLocalUrl, getProxyMode, buildProxyRequest, localEndpointNote }
