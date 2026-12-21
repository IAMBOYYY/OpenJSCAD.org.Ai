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
 *
 * Providers normally send SSE (`data: {...}` lines), but proxies and some
 * endpoints send NDJSON or one complete JSON body instead. Accept all of
 * them : an answer that arrived must never be thrown away just because it
 * was not shaped like SSE. Reasoning deltas are shown while waiting, so
 * the user can see that the model is working even before the answer.
 */
const readStream = async (response, adapter, onToken) => {
  let text = ''
  let reasoning = ''
  let raw = ''
  let pendingData = ''

  const emitText = (value) => {
    text += value
    if (typeof onToken === 'function') onToken(value)
  }

  const emitReasoning = (value) => {
    reasoning += value
    // visible while the answer is being thought out, replaced by it later
    if (!text && typeof onToken === 'function') onToken(value)
  }

  const handleEvent = (event) => {
    if (!event) return
    if (event.error) throw new Error(event.error)
    if (event.reasoning) emitReasoning(event.reasoning)
    if (event.text) emitText(event.text)
  }

  const handlePayload = (payload) => {
    const data = String(payload || '').trim()
    if (!data || data === '[DONE]') return
    handleEvent(adapter.parseStreamEvent(data))
  }

  const handleData = (data) => {
    const chunk = String(data || '').trim()
    if (!chunk) return
    if (chunk === '[DONE]') {
      pendingData = ''
      return
    }
    // one event may be split over several data: lines
    pendingData = pendingData ? `${pendingData}\n${chunk}` : chunk
    try {
      JSON.parse(pendingData)
    } catch (e) {
      return
    }
    const payload = pendingData
    pendingData = ''
    handlePayload(payload)
  }

  const handleLine = (line) => {
    const trimmed = String(line || '').trim()
    if (!trimmed) return
    if (trimmed.startsWith('data:')) {
      handleData(trimmed.slice(5).trim())
      return
    }
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) handlePayload(trimmed)
    // event:, id:, retry: and comment lines carry no text
  }

  const parseWholeBody = () => {
    const source = raw.trim()
    if (!source) return
    let json
    try {
      json = JSON.parse(source)
    } catch (e) {
      return
    }
    const parsed = adapter.parseChat(json)
    if (parsed.text && !text) emitText(parsed.text)
    else if (parsed.reasoning && !reasoning) emitReasoning(parsed.reasoning)
  }

  if (!response.body || !response.body.getReader) {
    if (typeof response.text === 'function') {
      raw = await response.text()
      raw.split(/\r?\n/).forEach(handleLine)
      if (pendingData) handlePayload(pendingData)
      if (!text && !reasoning) parseWholeBody()
    }
    return text || reasoning
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  for (;;) {
    const result = await reader.read()
    if (result.done) break
    const chunk = decoder.decode(result.value, { stream: true })
    raw += chunk
    buffer += chunk
    const lines = buffer.split('\n')
    buffer = lines.pop()
    lines.forEach(handleLine)
  }
  const tail = decoder.decode()
  if (tail) {
    raw += tail
    buffer += tail
  }
  if (buffer) handleLine(buffer)
  if (pendingData) handlePayload(pendingData)
  if (!text && !reasoning) parseWholeBody()
  return text || reasoning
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

  const buildRequest = (useStream) => adapter.chatRequest({
    provider,
    apiKey,
    model,
    messages,
    images,
    system,
    temperature,
    maxTokens,
    stream: useStream,
    extraHeaders: provider.headers
  })

  const response = await sendWithFallback(buildRequest(stream), signal, mode)

  if (stream) {
    const text = await readStream(response, adapter, onToken)
    if (text || (signal && signal.aborted)) return { text, usage: {} }
    // The streamed response carried no answer (empty body, or an endpoint
    // that does not stream through the proxy) : one non-streamed retry is
    // better than an empty bubble.
    const retryResponse = await sendWithFallback(buildRequest(false), signal, mode)
    let retryJson
    try {
      retryJson = await retryResponse.json()
    } catch (e) {
      return { text: '', usage: {} }
    }
    const parsed = adapter.parseChat(retryJson)
    if (parsed.text) {
      if (typeof onToken === 'function') onToken(parsed.text)
      return { text: parsed.text, usage: parsed.usage }
    }
    if (parsed.reasoning) {
      if (typeof onToken === 'function') onToken(parsed.reasoning)
      return { text: parsed.reasoning, usage: parsed.usage }
    }
    return { text: '', usage: parsed.usage }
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
