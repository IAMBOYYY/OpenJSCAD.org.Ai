const openaiCompatible = require('./openai-compatible')
const anthropic = require('./anthropic')
const gemini = require('./gemini')

const adapters = {
  'openai-compatible': openaiCompatible,
  anthropic,
  gemini
}

/*
 * Get the adapter of a provider. Unknown adapters fall back to the
 * OpenAI compatible one, as most endpoints speak that dialect.
 */
const getAdapter = (name) => {
  if (!name) return openaiCompatible
  return adapters[name] || openaiCompatible
}

module.exports = { getAdapter, adapters }
