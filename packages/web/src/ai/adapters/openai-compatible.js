/*
 * The OpenAI compatible adapter.
 * Used by OpenAI, OpenRouter, NVIDIA NIM, xAI, Groq, Cerebras, Mistral,
 * DeepSeek, Together, Hugging Face, SambaNova and any custom endpoint.
 */

const trimBaseUrl = (baseUrl) => {
  if (!baseUrl) return ''
  return baseUrl.replace(/\/+$/, '')
}

/*
 * Build the request for a chat completion.
 * @param {Object} options
 * @returns {Object} { url, method, headers, body }
 */
const chatRequest = (options) => {
  const { provider, apiKey, model, messages, images, system, temperature, maxTokens, stream, extraHeaders } = options
  const baseUrl = trimBaseUrl(provider.baseUrl)

  const apiMessages = []
  if (system) apiMessages.push({ role: 'system', content: system })

  const list = messages || []
  list.forEach((message) => {
    if (message.role === 'user' && images && images.length) {
      const content = [{ type: 'text', text: message.content }]
      images.forEach((image) => {
        content.push({ type: 'image_url', image_url: { url: image.dataUrl || image.url } })
      })
      apiMessages.push({ role: 'user', content })
    } else {
      apiMessages.push({ role: message.role, content: message.content })
    }
  })

  const body = {
    model,
    messages: apiMessages
  }
  if (temperature !== undefined && temperature !== null) body.temperature = temperature
  if (maxTokens) body.max_tokens = maxTokens
  if (stream) body.stream = true

  const headers = {
    'Content-Type': 'application/json'
  }
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`
  if (extraHeaders) {
    Object.keys(extraHeaders).forEach((name) => {
      headers[name] = extraHeaders[name]
    })
  }
  if (provider.id === 'openrouter') {
    headers['HTTP-Referer'] = 'https://openjscad.xyz'
    headers['X-Title'] = 'JSCAD Studio'
  }

  return {
    url: `${baseUrl}/chat/completions`,
    method: 'POST',
    headers,
    body
  }
}

/*
 * Parse a complete (non streaming) response.
 */
const parseChat = (json) => {
  const data = json || {}
  const choice = data.choices && data.choices[0]
  const message = choice ? choice.message : undefined
  const text = message && message.content ? message.content : ''
  const usage = data.usage || {}
  return {
    text,
    usage: {
      promptTokens: usage.prompt_tokens,
      completionTokens: usage.completion_tokens,
      totalTokens: usage.total_tokens
    }
  }
}

/*
 * Parse one SSE event (the data part).
 * @returns {Object} { text } or null when the event carries no text
 */
const parseStreamEvent = (data) => {
  if (!data || data === '[DONE]') return null
  let json
  try {
    json = JSON.parse(data)
  } catch (e) {
    return null
  }
  const choice = json.choices && json.choices[0]
  const delta = choice ? choice.delta : undefined
  if (!delta || !delta.content) return null
  return { text: delta.content }
}

/*
 * The request to list the models of the provider.
 */
const modelsRequest = (options) => {
  const { provider, apiKey, extraHeaders } = options
  const baseUrl = trimBaseUrl(provider.baseUrl)
  const headers = {}
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`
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

/*
 * Parse the list of models.
 */
const parseModels = (json) => {
  const data = json || {}
  const list = data.data || data.models || []
  return list.map((model) => {
    const id = model.id || model.name || ''
    const pricing = model.pricing || {}
    const free = pricing.prompt === 0 || pricing.prompt === '0' || /:free($|-)/.test(id)
    const vision = !!(model.vision || model.modalities || (model.architecture && model.architecture.input_modalities && model.architecture.input_modalities.indexOf('image') > -1))
    const context = model.context_length || model.context_window || model.max_context_length || model.top_provider && model.top_provider.context_length
    return {
      id,
      name: model.name || id,
      free,
      vision,
      context
    }
  })
}

module.exports = {
  id: 'openai-compatible',
  chatRequest,
  parseChat,
  parseStreamEvent,
  modelsRequest,
  parseModels
}
