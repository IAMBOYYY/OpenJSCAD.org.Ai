/*
 * The settings of the AI layer.
 *
 * Everything is stored in the browser only: no backend, no accounts.
 * API keys are kept in local storage (when "remember keys" is on) or in
 * session storage (when it is off).
 */

const seedProviders = require('./providers.json')

const SETTINGS_KEY = 'jscad-studio:ai-settings'
const SESSION_KEY = 'jscad-studio:ai-keys'

const defaultSettings = () => ({
  version: 1,
  providers: {},
  customProviders: [],
  ai: {
    temperature: 0.2,
    maxTokens: 8192,
    systemPrompt: '',
    includeCode: true,
    autoFix: true,
    autoApply: true,
    stream: true,
    defaultTarget: 'gemini',
    alwaysUseProxy: false,
    rememberKeys: true,
    // several API keys on several providers : the same request is sent to
    // them all, and the first answer whose code renders wins
    multiKey: true,
    // after a successful build, a vision model of the configured providers
    // looks at a screenshot of the render and improves the model
    autoVisionReview: true,
    // the models may split a detailed design into several files
    multiFile: true,
    favorites: ['gemini'],
    roles: {
      analyst: { provider: 'gemini', model: '' },
      planner: { provider: 'gemini', model: '' },
      coder: { provider: 'gemini', model: '' },
      fixer: { provider: 'gemini', model: '' }
    }
  }
})

const readStorage = (storage, key, fallback) => {
  try {
    const raw = storage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw)
  } catch (e) {
    return fallback
  }
}

const writeStorage = (storage, key, data) => {
  try {
    storage.setItem(key, JSON.stringify(data))
    return true
  } catch (e) {
    console.warn('unable to save the AI settings', e)
    return false
  }
}

const getLocalStorage = () => {
  try {
    return window.localStorage
  } catch (e) {
    return undefined
  }
}

const getSessionStorage = () => {
  try {
    return window.sessionStorage
  } catch (e) {
    return undefined
  }
}

const getSettings = () => {
  const storage = getLocalStorage()
  const stored = storage ? readStorage(storage, SETTINGS_KEY, undefined) : undefined
  const settings = defaultSettings()
  if (!stored || typeof stored !== 'object') return settings
  if (stored.providers && typeof stored.providers === 'object') settings.providers = stored.providers
  if (Array.isArray(stored.customProviders)) settings.customProviders = stored.customProviders
  if (stored.ai && typeof stored.ai === 'object') Object.assign(settings.ai, stored.ai)
  return settings
}

const saveSettings = (settings) => {
  const storage = getLocalStorage()
  if (!storage) return false
  return writeStorage(storage, SETTINGS_KEY, settings)
}

const updateSettings = (changes) => {
  const settings = getSettings()
  const updated = Object.assign({}, settings, changes)
  saveSettings(updated)
  return updated
}

const updateAiSettings = (changes) => {
  const settings = getSettings()
  const ai = Object.assign({}, settings.ai, changes)
  return updateSettings({ ai })
}

/*
 * The list of providers: the seed list, the custom providers and the
 * settings of every provider.
 */
const getProviders = () => {
  const settings = getSettings()
  const custom = settings.customProviders || []
  const all = seedProviders.concat(custom)
  return all.map((provider) => {
    const stored = settings.providers[provider.id] || {}
    return Object.assign({}, provider, {
      enabled: stored.enabled === undefined ? true : stored.enabled,
      defaultModel: stored.defaultModel || provider.defaultModel || '',
      aliases: stored.aliases || provider.aliases || [],
      headers: stored.headers || {},
      proxy: stored.proxy || provider.proxy || 'auto',
      lastTest: stored.lastTest,
      isCustom: custom.some((item) => item.id === provider.id)
    })
  })
}

const getProvider = (id) => getProviders().find((provider) => provider.id === id)

const getProviderSettings = (id) => {
  const settings = getSettings()
  return settings.providers[id] || {}
}

const setProviderSettings = (id, data) => {
  const settings = getSettings()
  const providers = Object.assign({}, settings.providers)
  providers[id] = Object.assign({}, providers[id], data)
  return updateSettings({ providers })
}

/* --- API keys --- */

const keysStorage = () => {
  const settings = getSettings()
  return settings.ai.rememberKeys ? getLocalStorage() : getSessionStorage()
}

const getApiKey = (id) => {
  const storage = keysStorage()
  if (!storage) return ''
  const keys = readStorage(storage, SESSION_KEY, {})
  return keys[id] || ''
}

const setApiKey = (id, key) => {
  const storage = keysStorage()
  if (!storage) return false
  const keys = readStorage(storage, SESSION_KEY, {})
  if (key) keys[id] = key
  else delete keys[id]
  return writeStorage(storage, SESSION_KEY, keys)
}

const clearAllKeys = () => {
  const local = getLocalStorage()
  const session = getSessionStorage()
  if (local) local.removeItem(SESSION_KEY)
  if (session) session.removeItem(SESSION_KEY)
  return true
}

/* --- custom providers --- */

const addCustomProvider = (provider) => {
  const settings = getSettings()
  const customProviders = (settings.customProviders || []).concat([provider])
  return updateSettings({ customProviders })
}

const removeCustomProvider = (id) => {
  const settings = getSettings()
  const customProviders = (settings.customProviders || []).filter((provider) => provider.id !== id)
  return updateSettings({ customProviders })
}

const exportProviders = () => {
  const settings = getSettings()
  return JSON.stringify({
    version: 1,
    providers: (settings.customProviders || []).map((provider) => {
      const stored = settings.providers[provider.id] || {}
      return Object.assign({}, provider, {
        defaultModel: stored.defaultModel,
        aliases: stored.aliases,
        headers: stored.headers,
        proxy: stored.proxy
      })
    })
  }, null, 2)
}

const importProviders = (raw) => {
  let data
  try {
    data = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch (e) {
    return { error: 'invalid json' }
  }
  const list = data && data.providers ? data.providers : []
  if (!Array.isArray(list)) return { error: 'invalid file' }
  const settings = getSettings()
  const customProviders = (settings.customProviders || []).slice()
  list.forEach((provider) => {
    const index = customProviders.findIndex((item) => item.id === provider.id)
    if (index > -1) customProviders[index] = provider
    else customProviders.push(provider)
  })
  updateSettings({ customProviders })
  return { providers: customProviders }
}

module.exports = {
  getSettings,
  saveSettings,
  updateSettings,
  updateAiSettings,
  getProviders,
  getProvider,
  getProviderSettings,
  setProviderSettings,
  getApiKey,
  setApiKey,
  clearAllKeys,
  addCustomProvider,
  removeCustomProvider,
  exportProviders,
  importProviders,
  seedProviders
}
