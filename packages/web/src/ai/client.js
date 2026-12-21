const { getAdapter } = require('./adapters')
const aiSettings = require('./settings')
const { getProxyMode, buildProxyRequest, isLocalUrl } = require('./proxy')

/*
 * The client of the AI providers.
 * All requests are made from the browser, the keys never leave the device.
 */

const send = async (request, signal, viaProxy) => {
  const options = {
    method: request.method || 'POST',
    headers: request.headers
  }
  if (request.body !== undefined && request.method !== 'GET') {
    options.body = JSON.stringify(request.body)
  }
  if (signal) options.signal = signal
  const response = await fetch(request.url, options)
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`
    try {
      const text = await response.text()
      if (text) message += ` : ${text.slice(0, 400)}`
    } catch (e) {
      // ignore
    }
    const error = new Error(message)
    error.status = response.status
    error.viaProxy = !!viaProxy
    throw error
  }
  return response
}

const readError = (response) => {
  try {
    return response.text()
  } catch (e) {
    return Promise.resolve('')
  }
}

/*
 * Read a streamed answer.
 */
const readStream = async (response, adapter, onToken) => {
  if (!response.body || !response.body.getReader) return ''
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let text = ''

  const handleLine = (line) => {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) return
    const data = trimmed.slice(5).trim()
    const event = adapter.parseStreamEvent(data)
    if (!event) return
    if (event.error) throw new Error(event.error)
    if (event.text) {
      text += event.text
      if (typeof onToken === 'function') onToken(event.text)
    }
  }

  for (;;) {
    const result = await reader.read()
    if (result.done) break
    buffer += decoder.decode(result.value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop()
    lines.forEach(handleLine)
  }
  if (buffer) handleLine(buffer)
  return text
}

/*
 * Send a request to a provider, directly or through the proxy.
 *
 * mode 'always' prefers the proxy (the provider blocks the browser), 'auto'
 * prefers the direct call and falls back to the proxy (CORS). When the
 * preferred way fails, the other one is tried : a broken proxy must not
 * break the whole AI panel, and vice versa.
 */
const sendWithFallback = async (request, signal, mode) => {
  if (isLocalUrl(request.url)) {
    return send(request, signal, false)
  }
  const viaProxy = () => send(buildProxyRequest(request), signal, true)
  const direct = () => send(request, signal, false)
  const primary = mode === 'always' ? viaProxy : direct
  const secondary = mode === 'always' ? direct : (mode === 'never' ? undefined : viaProxy)
  try {
    return await primary()
  } catch (error) {
    if (!secondary) throw error
    try {
      return await secondary()
    } catch (e) {
      // the error of the preferred way is the meaningful one
      throw error
    }
  }
}

/*
 * Send a chat request to a provider.
 *
 * options: { provider, apiKey, model, messages, images, system, temperature,
 *            maxTokens, stream, onToken, signal }
 *
 * Returns { text, usage }
 */
const chat = async (options) => {
  const { provider, apiKey, model, messages, images, system, temperature, maxTokens, stream, onToken, signal } = options
  const adapter = getAdapter(provider.adapter)
  const settings = aiSettings.getSettings()
  const mode = getProxyMode(provider, settings.ai)

  const request = adapter.chatRequest({
    provider,
    apiKey,
    model,
    messages,
    images,
    system,
    temperature,
    maxTokens,
    stream,
    extraHeaders: provider.headers
  })

  const response = await sendWithFallback(request, signal, mode)

  if (stream) {
    const text = await readStream(response, adapter, onToken)
    return { text, usage: {} }
  }

  const json = await response.json()
  const parsed = adapter.parseChat(json)
  return { text: parsed.text, usage: parsed.usage }
}

/*
 * List the models of a provider.
 */
const listModels = async (provider, apiKey) => {
  const adapter = getAdapter(provider.adapter)
  const settings = aiSettings.getSettings()
  const mode = getProxyMode(provider, settings.ai)

  const request = adapter.modelsRequest({ provider, apiKey, extraHeaders: provider.headers })

  const response = await sendWithFallback(request, undefined, mode)

  const json = await response.json()
  return adapter.parseModels(json)
}

/*
 * A tiny request, to check the key and the connection.
 */
const testConnection = async (provider, apiKey) => {
  // the model to test with : the default one of the provider, or the first
  // one of the list. Never a made up name (the test would always fail).
  let model = provider.defaultModel || ''
  if (!model) {
    const models = await listModels(provider, apiKey).catch(() => [])
    model = models.length ? models[0].id : ''
  }
  if (!model) throw new Error('no model available : set a default model for this provider')
  const result = await chat({
    provider,
    apiKey,
    model,
    messages: [{ role: 'user', content: 'ping' }],
    maxTokens: 16,
    stream: false
  })
  return result
}

module.exports = { chat, listModels, testConnection, readError }
