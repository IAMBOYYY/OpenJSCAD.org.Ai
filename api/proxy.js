/*
 * A small proxy, to bypass the CORS restrictions of many providers.
 *
 * The client sends the request to /api/proxy, with the target URL in the
 * x-target-url header. Only the hosts of the known providers are allowed.
 *
 * Nothing is logged, no body is stored, the response is streamed back.
 */

import allowlist from './allowlist.cjs'

export const config = { runtime: 'edge' }

const corsHeaders = (origin) => ({
  'Access-Control-Allow-Origin': origin || '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, x-target-url, authorization, x-api-key, x-goog-api-key, anthropic-version, anthropic-dangerous-direct-browser-access, http-referer, x-title',
  'Access-Control-Max-Age': '86400'
})

const json = (body, status, origin) => {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({ 'content-type': 'application/json' }, corsHeaders(origin))
  })
}

export default async function handler (request) {
  const origin = request.headers.get('origin')

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) })
  }

  if (request.method !== 'POST' && request.method !== 'GET') {
    return json({ error: 'method not allowed' }, 405, origin)
  }

  const target = request.headers.get('x-target-url')
  if (!target) {
    return json({ error: 'missing x-target-url' }, 400, origin)
  }

  const check = allowlist.checkUrl(target, process.env.PROXY_EXTRA_HOSTS)
  if (!check.allowed) {
    return json({ error: check.reason }, 403, origin)
  }

  // forward the request, without the cookies and the forwarding headers
  const headers = new Headers()
  const allowed = ['content-type', 'authorization', 'x-api-key', 'x-goog-api-key', 'anthropic-version', 'anthropic-dangerous-direct-browser-access', 'http-referer', 'x-title', 'accept']
  allowed.forEach((name) => {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  })

  let body
  if (request.method !== 'GET') {
    const raw = await request.text()
    if (raw.length > 10 * 1024 * 1024) {
      return json({ error: 'request too large' }, 413, origin)
    }
    body = raw
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 120000)

  try {
    const response = await fetch(target, {
      method: request.method,
      headers,
      body,
      signal: controller.signal
    })

    const responseHeaders = new Headers()
    const contentType = response.headers.get('content-type')
    if (contentType) responseHeaders.set('content-type', contentType)
    const cacheControl = response.headers.get('cache-control')
    if (cacheControl) responseHeaders.set('cache-control', cacheControl)
    const cors = corsHeaders(origin)
    Object.keys(cors).forEach((name) => {
      responseHeaders.set(name, cors[name])
    })

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders
    })
  } catch (e) {
    return json({ error: 'the provider could not be reached' }, 502, origin)
  } finally {
    clearTimeout(timeout)
  }
}
