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
 * The content of a message is not always a string : some endpoints (NVIDIA
 * NIM included) send an array of parts, or reasoning in a separate field.
 * Normalize everything to plain text.
 */
const contentToText = (content) => {
  if (content === undefined || content === null) return ''
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (!part) return ''
      if (typeof part === 'string') return part
      return contentToText(part.text !== undefined ? part.text : part.content)
    }).join('')
  }
  if (typeof content === 'object') {
    if (content.text !== undefined) return contentToText(content.text)
    if (content.content !== undefined) return contentToText(content.content)
    return ''
  }
  return String(content)
}

const errorMessage = (error) => {
  if (!error) return ''
  if (typeof error === 'string') return error
  return error.message || error.error || JSON.stringify(error)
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
  const text = message ? contentToText(message.content) : ''
  const reasoningSource = message || choice || {}
  const reasoning = contentToText(
    reasoningSource.reasoning_content !== undefined ? reasoningSource.reasoning_content : reasoningSource.reasoning
  )
  const usage = data.usage || {}
  return {
    // never both: the reasoning is only a fallback when there is no answer
    text: text || reasoning,
    reasoning: text ? reasoning : '',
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
  let json = data
  if (typeof data === 'string') {
    try {
      json = JSON.parse(data)
    } catch (e) {
      return null
    }
  }
  if (!json || typeof json !== 'object') return null
  if (json.error) return { error: errorMessage(json.error) }
  const choice = json.choices && json.choices[0]
  const delta = choice ? (choice.delta || choice.message || choice) : json.delta
  if (!delta || typeof delta !== 'object') return null
  const text = contentToText(delta.content !== undefined ? delta.content : delta.text)
  const reasoning = contentToText(
    delta.reasoning_content !== undefined ? delta.reasoning_content : delta.reasoning
  )
  if (!text && !reasoning) return null
  const event = {}
  if (text) event.text = text
  if (reasoning) event.reasoning = reasoning
  return event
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
    const context = model.context_length || model.context_window || model.max_context_length || (model.top_provider && model.top_provider.context_length)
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
  parseModels,
  contentToText
}
