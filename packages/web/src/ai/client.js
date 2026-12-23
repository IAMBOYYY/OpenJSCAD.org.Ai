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
 * How long a stream may stay silent before it is given up (and retried
 * without streaming). Reasoning models stream reasoning_content while
 * they think, so a long silence means the connection is stuck, not that
 * the model is working.
 */
const STREAM_IDLE_MS = 90000

const idleError = (idleMs) => {
  const error = new Error(`no answer received for ${Math.round(idleMs / 1000)}s : the model may be busy, try again or choose another model`)
  error.idleTimeout = true
  return error
}

const withIdleTimeout = (promise, idleMs) => {
  let timer
  const timedOut = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(idleError(idleMs)), idleMs)
  })
  return Promise.race([promise, timedOut]).finally(() => clearTimeout(timer))
}

/*
 * Read a streamed answer.
 *
 * Providers normally send SSE (`data: {...}` lines), but proxies and some
 * endpoints send NDJSON or one complete JSON body instead. Accept all of
 * them : an answer that arrived must never be thrown away just because it
 * was not shaped like SSE. Reasoning deltas are shown while waiting, so
 * the user can see that the model is working even before the answer.
 *
 * A stream that breaks in the middle (the proxy function is killed while
 * a slow model is still thinking, the network drops, ...) returns the
 * text received so far instead of throwing it away. With no text at all,
 * the error is thrown so the caller can retry without streaming.
 */
const readStream = async (response, adapter, onToken, idleTimeoutMs) => {
  const idleMs = idleTimeoutMs || STREAM_IDLE_MS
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

  let streamError = null

  if (!response.body || !response.body.getReader) {
    if (typeof response.text === 'function') {
      try {
        raw = await withIdleTimeout(response.text(), idleMs)
        raw.split(/\r?\n/).forEach(handleLine)
        if (pendingData) handlePayload(pendingData)
      } catch (e) {
        streamError = e
      }
      if (!text && !reasoning) parseWholeBody()
    }
    if (streamError && !text && !reasoning) throw streamError
    return { text: text || reasoning, incomplete: !!streamError }
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  const cancelQuietly = () => {
    if (typeof reader.cancel !== 'function') return
    try {
      const cancelled = reader.cancel()
      if (cancelled && typeof cancelled.catch === 'function') cancelled.catch(() => {})
    } catch (e) {
      // ignore
    }
  }

  try {
    for (;;) {
      let result
      try {
        result = await withIdleTimeout(reader.read(), idleMs)
      } catch (e) {
        if (e && e.idleTimeout) cancelQuietly()
        throw e
      }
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
  } catch (e) {
    streamError = e
  }
  if (!text && !reasoning) parseWholeBody()
  // a broken stream keeps the text that did arrive, flagged incomplete
  // so the caller can continue it instead of applying a half answer
  if (streamError && !text && !reasoning) throw streamError
  return { text: text || reasoning, incomplete: !!streamError }
}

/*
 * Send a request to a provider, directly or through the proxy.
 *
 * mode 'always' prefers the proxy (the provider blocks the browser), 'auto'
 * prefers the direct call and falls back to the proxy (CORS). When the
 * preferred way fails, the other one is tried : a broken proxy must not
 * break the whole AI panel, and vice versa.
 */
const isAbortError = (error, signal) => (error && error.name === 'AbortError') || !!(signal && signal.aborted)

const sendWithFallback = async (request, signal, mode) => {
  if (isLocalUrl(request.url)) {
    return send(request, signal, false)
  }
  const viaProxy = () => send(buildProxyRequest(request), signal, true)
  const direct = () => send(request, signal, false)
  const primaryLabel = mode === 'always' ? 'proxy' : 'direct'
  const secondaryLabel = mode === 'always' ? 'direct' : 'proxy'
  const primary = mode === 'always' ? viaProxy : direct
  const secondary = mode === 'always' ? direct : (mode === 'never' ? undefined : viaProxy)
  try {
    return await primary()
  } catch (error) {
    // the user pressed stop : do not retry with a cancelled signal
    if (isAbortError(error, signal)) throw error
    if (!secondary) throw error
    try {
      return await secondary()
    } catch (secondError) {
      if (isAbortError(secondError, signal)) throw error
      // report both attempts : a generic "Failed to fetch" of one way must
      // not hide the HTTP error (status, provider message) of the other
      const combined = new Error(`${primaryLabel}: ${error.message} · ${secondaryLabel}: ${secondError.message}`)
      const withStatus = error.status ? error : secondError
      if (withStatus && withStatus.status) combined.status = withStatus.status
      combined.primaryError = error
      combined.secondaryError = secondError
      throw combined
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
  const { provider, apiKey, model, messages, images, system, temperature, maxTokens, stream, onToken, signal, idleTimeoutMs } = options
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
    let text = ''
    let incomplete = false
    let streamError = null
    try {
      const streamed = await readStream(response, adapter, onToken, idleTimeoutMs)
      text = streamed.text
      incomplete = streamed.incomplete
    } catch (e) {
      if (isAbortError(e, signal)) throw e
      streamError = e
    }
    if (text || (signal && signal.aborted)) return { text, usage: {}, incomplete }
    // The streamed response carried no answer (empty body, an endpoint
    // that does not stream through the proxy, a stream killed while a
    // slow model was thinking) : one non-streamed retry is better than
    // an empty bubble.
    let parsed
    try {
      const retryResponse = await sendWithFallback(buildRequest(false), signal, mode)
      const retryJson = await retryResponse.json()
      parsed = adapter.parseChat(retryJson)
    } catch (e) {
      if (isAbortError(e, signal)) throw e
      if (streamError) {
        const error = new Error(`${streamError.message} · retrying without streaming: ${e.message}`)
        if (streamError.status) error.status = streamError.status
        throw error
      }
      throw e
    }
    if (parsed.text) {
      if (typeof onToken === 'function') onToken(parsed.text)
      return { text: parsed.text, usage: parsed.usage, incomplete: false }
    }
    if (parsed.reasoning) {
      if (typeof onToken === 'function') onToken(parsed.reasoning)
      return { text: parsed.reasoning, usage: parsed.usage }
    }
    if (streamError) throw streamError
    return { text: '', usage: parsed.usage }
  }

  const json = await response.json()
  const parsed = adapter.parseChat(json)
  return { text: parsed.text, usage: parsed.usage, incomplete: false }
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
