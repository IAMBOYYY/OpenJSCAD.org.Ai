/*
 * The Anthropic adapter (Claude).
 * Endpoint: /v1/messages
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

  const apiMessages = []
  const list = messages || []
  list.forEach((message) => {
    if (message.role === 'user' && images && images.length) {
      const content = []
      images.forEach((image) => {
        content.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: image.mimeType || 'image/jpeg',
            data: image.base64 || image.data
          }
        })
      })
      content.push({ type: 'text', text: message.content })
      apiMessages.push({ role: 'user', content })
    } else {
      apiMessages.push({ role: message.role === 'assistant' ? 'assistant' : 'user', content: message.content })
    }
  })

  const body = {
    model,
    messages: apiMessages,
    max_tokens: maxTokens || 4096
  }
  if (system) body.system = system
  if (temperature !== undefined && temperature !== null) body.temperature = temperature
  if (stream) body.stream = true

  const headers = {
    'Content-Type': 'application/json',
    'anthropic-version': '2023-06-01',
    // required for direct calls from the browser
    'anthropic-dangerous-direct-browser-access': 'true'
  }
  if (apiKey) headers['x-api-key'] = apiKey
  if (extraHeaders) {
    Object.keys(extraHeaders).forEach((name) => {
      headers[name] = extraHeaders[name]
    })
  }

  return {
    url: `${baseUrl}/messages`,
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
  const content = data.content || []
  const text = content
    .filter((block) => block.type === 'text' && block.text)
    .map((block) => block.text)
    .join('')
  const usage = data.usage || {}
  return {
    text,
    usage: {
      promptTokens: usage.input_tokens,
      completionTokens: usage.output_tokens,
      totalTokens: usage.input_tokens && usage.output_tokens ? usage.input_tokens + usage.output_tokens : undefined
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
  if (json.type === 'content_block_delta' && json.delta && json.delta.text) {
    return { text: json.delta.text }
  }
  if (json.type === 'error') {
    return { error: json.error ? json.error.message : 'unknown error' }
  }
  return null
}

/*
 * The request to list the models.
 */
const modelsRequest = (options) => {
  const { provider, apiKey, extraHeaders } = options
  const baseUrl = trimBaseUrl(provider.baseUrl)
  const headers = {
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true'
  }
  if (apiKey) headers['x-api-key'] = apiKey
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
  const list = data.data || []
  return list.map((model) => ({
    id: model.id,
    name: model.display_name || model.id,
    free: false,
    vision: false,
    context: undefined
  }))
}

module.exports = {
  id: 'anthropic',
  chatRequest,
  parseChat,
  parseStreamEvent,
  modelsRequest,
  parseModels
}
