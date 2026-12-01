const client = require('./client')
const aiSettings = require('./settings')

/*
 * The models of the providers are fetched live, and cached for 24 hours.
 */

const CACHE_KEY = 'jscad-studio:ai-models'
const CACHE_TTL = 24 * 60 * 60 * 1000

const readCache = () => {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY)
    if (!raw) return {}
    return JSON.parse(raw) || {}
  } catch (e) {
    return {}
  }
}

const writeCache = (cache) => {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch (e) {
    // ignore
  }
}

/**
 * Get the models of a provider.
 * @param {Object} provider the provider
 * @param {String} apiKey the key of the provider
 * @param {Object} options { force } to bypass the cache
 * @returns {Array} the list of models
 */
const getModels = async (provider, apiKey, options) => {
  const opts = options || {}
  const cache = readCache()
  const entry = cache[provider.id]
  const fresh = entry && (Date.now() - entry.timestamp) < CACHE_TTL
  if (!opts.force && fresh) return entry.models

  const models = await client.listModels(provider, apiKey)
  cache[provider.id] = { timestamp: Date.now(), models }
  writeCache(cache)
  return models
}

const clearCache = () => {
  try {
    window.localStorage.removeItem(CACHE_KEY)
  } catch (e) {
    // ignore
  }
}

/**
 * Search in a list of models.
 */
const searchModels = (models, query) => {
  const list = models || []
  if (!query) return list
  const needle = query.toLowerCase()
  return list.filter((model) => {
    return (model.id || '').toLowerCase().indexOf(needle) > -1 || (model.name || '').toLowerCase().indexOf(needle) > -1
  })
}

/*
 * The default model of a provider, when the user did not choose one.
 */
const getDefaultModel = (provider) => {
  if (!provider) return ''
  if (provider.defaultModel) return provider.defaultModel
  const settings = aiSettings.getSettings()
  const stored = settings.providers[provider.id]
  if (stored && stored.defaultModel) return stored.defaultModel
  return ''
}

module.exports = { getModels, clearCache, searchModels, getDefaultModel, CACHE_TTL }
