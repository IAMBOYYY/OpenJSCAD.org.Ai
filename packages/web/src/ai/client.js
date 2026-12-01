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

  const useProxy = mode === 'always' || (mode === 'auto' && !isLocalUrl(request.url))

  let response
  if (useProxy) {
    response = await send(buildProxyRequest(request), signal, true)
  } else {
    try {
      response = await send(request, signal, false)
    } catch (error) {
      // a network error is most likely a CORS problem : retry via the proxy
      if (mode === 'auto' && error.status === undefined && !isLocalUrl(request.url)) {
        response = await send(buildProxyRequest(request), signal, true)
      } else {
        throw error
      }
    }
  }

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

  let response
  if (mode === 'always' || (mode === 'auto' && !isLocalUrl(request.url))) {
    response = await send(buildProxyRequest(request), undefined, true)
  } else {
    response = await send(request, undefined, false)
  }

  const json = await response.json()
  return adapter.parseModels(json)
}

/*
 * A tiny request, to check the key and the connection.
 */
const testConnection = async (provider, apiKey) => {
  const model = provider.defaultModel || 'test'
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
