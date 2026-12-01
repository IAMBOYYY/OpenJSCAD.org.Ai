/*
 * The Google Gemini adapter.
 * Endpoint: :streamGenerateContent (or :generateContent)
 */

const trimBaseUrl = (baseUrl) => {
  if (!baseUrl) return ''
  return baseUrl.replace(/\/+$/, '')
}

/*
 * Build the request for a chat completion.
 */
const chatRequest = (options) => {
  const { provider, apiKey, model, messages, images, system, temperature, maxTokens, stream, extraHeaders } = options
  const baseUrl = trimBaseUrl(provider.baseUrl)

  const contents = []
  const list = messages || []
  list.forEach((message) => {
    const parts = []
    if (message.role === 'user' && images && images.length) {
      images.forEach((image) => {
        parts.push({
          inlineData: {
            mimeType: image.mimeType || 'image/jpeg',
            data: image.base64 || image.data
          }
        })
      })
    }
    parts.push({ text: message.content })
    contents.push({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts
    })
  })

  const body = {
    contents,
    generationConfig: {}
  }
  if (temperature !== undefined && temperature !== null) body.generationConfig.temperature = temperature
  if (maxTokens) body.generationConfig.maxOutputTokens = maxTokens
  if (system) body.systemInstruction = { parts: [{ text: system }] }

  const headers = {
    'Content-Type': 'application/json'
  }
  if (apiKey) headers['x-goog-api-key'] = apiKey
  if (extraHeaders) {
    Object.keys(extraHeaders).forEach((name) => {
      headers[name] = extraHeaders[name]
    })
  }

  const method = stream ? 'streamGenerateContent' : 'generateContent'
  const query = stream ? '?alt=sse' : ''
  const modelName = model.indexOf('models/') === 0 ? model : `models/${model}`

  return {
    url: `${baseUrl}/${modelName}:${method}${query}`,
    method: 'POST',
    headers,
    body
  }
}

/*
 * Parse a complete response.
 */
const parseChat = (json) => {
  const data = json || {}
  const candidates = data.candidates || []
  const candidate = candidates[0]
  const parts = candidate && candidate.content ? candidate.content.parts || [] : []
  const text = parts.map((part) => part.text || '').join('')
  const usage = data.usageMetadata || {}
  return {
    text,
    usage: {
      promptTokens: usage.promptTokenCount,
      completionTokens: usage.candidatesTokenCount,
      totalTokens: usage.totalTokenCount
    }
  }
}

/*
 * Parse one SSE event.
 */
const parseStreamEvent = (data) => {
  if (!data || data === '[DONE]') return null
  let json
  try {
    json = JSON.parse(data)
  } catch (e) {
    return null
  }
  const candidates = json.candidates || []
  const candidate = candidates[0]
  const parts = candidate && candidate.content ? candidate.content.parts || [] : []
  const text = parts.map((part) => part.text || '').join('')
  if (!text) return null
  return { text }
}

/*
 * The request to list the models.
 */
const modelsRequest = (options) => {
  const { provider, apiKey, extraHeaders } = options
  const baseUrl = trimBaseUrl(provider.baseUrl)
  const headers = {}
  if (apiKey) headers['x-goog-api-key'] = apiKey
  if (extraHeaders) {
    Object.keys(extraHeaders).forEach((name) => {
      headers[name] = extraHeaders[name]
    })
  }
  return {
    url: `${baseUrl}/models`,
    method: 'GET',
    headers
  }
}

const parseModels = (json) => {
  const data = json || {}
  const list = data.models || []
  return list.map((model) => ({
    id: model.name,
    name: model.displayName || model.name,
    free: false,
    vision: !!(model.supportedGenerationMethods || []).includes('generateContent') && /image|vision|gemini-1\.5|gemini-2/i.test(model.name || ''),
    context: model.inputTokenLimit
  }))
}

module.exports = {
  id: 'gemini',
  chatRequest,
  parseChat,
  parseStreamEvent,
  modelsRequest,
  parseModels
}
