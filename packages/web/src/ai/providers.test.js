/*
 * Sanity of the provider configuration : the adapter names must exist, and
 * every provider must ship a usable default model (a request without a model
 * is always rejected by the APIs).
 */
const test = require('ava')

const providers = require('./providers.json')
const { adapters } = require('./adapters')

test('every provider uses a known adapter', (t) => {
  const known = Object.keys(adapters).concat(['openai-compatible', 'anthropic', 'gemini'])
  providers.forEach((provider) => {
    t.true(known.indexOf(provider.adapter) > -1, `${provider.id} uses the unknown adapter '${provider.adapter}'`)
  })
})

test('the anthropic provider uses the anthropic adapter', (t) => {
  const anthropic = providers.find((provider) => provider.id === 'anthropic')
  t.is(anthropic.adapter, 'anthropic')
})

test('every provider except custom has a default model', (t) => {
  providers.forEach((provider) => {
    if (provider.id === 'custom') return
    t.truthy(provider.defaultModel, `${provider.id} has no default model`)
  })
})

test('the nvidia and openrouter providers are configured', (t) => {
  const nvidia = providers.find((provider) => provider.id === 'nvidia')
  t.is(nvidia.baseUrl, 'https://integrate.api.nvidia.com/v1')
  t.truthy(nvidia.defaultModel)
  // direct first : a long reasoning stream must not depend on the proxy
  // function staying alive for the whole generation
  t.is(nvidia.proxy, 'auto')
  const openrouter = providers.find((provider) => provider.id === 'openrouter')
  t.is(openrouter.baseUrl, 'https://openrouter.ai/api/v1')
  t.truthy(openrouter.defaultModel)
})
