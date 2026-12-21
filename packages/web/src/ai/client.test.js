/*
 * The AI client : model resolution and proxy fallbacks, with a mocked fetch.
 */
const test = require('ava')

require('browser-env')()

// jsdom has no localStorage on a blank page : mock it
const storageMock = () => {
  const store = {}
  return {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => { store[key] = String(value) },
    removeItem: (key) => { delete store[key] },
    clear: () => { Object.keys(store).forEach((key) => delete store[key]) }
  }
}
Object.defineProperty(window, 'localStorage', { value: storageMock(), configurable: true })
Object.defineProperty(window, 'sessionStorage', { value: storageMock(), configurable: true })

const client = require('./client')
const settings = require('./settings')

const provider = (changes) => Object.assign({
  id: 'openai',
  name: 'OpenAI',
  adapter: 'openai-compatible',
  baseUrl: 'https://api.openai.com/v1',
  defaultModel: 'gpt-4o-mini',
  proxy: 'auto',
  headers: {}
}, changes)

const modelsList = {
  data: [
    { id: 'first-model', name: 'First' },
    { id: 'second-model', name: 'Second' }
  ]
}

const chatAnswer = {
  choices: [{ message: { content: 'pong' } }],
  usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
}

/*
 * Mock fetch : the calls are recorded in calls[], and the handlers decide
 * what each url answers (or throws).
 */
const calls = []
let handlers = {}

const mockFetch = () => {
  calls.length = 0
  global.fetch = async (url, options) => {
    calls.push({ url: String(url), options })
    const key = String(url).indexOf('/api/proxy') > -1 ? 'proxy' : 'direct'
    const handler = handlers[key]
    if (!handler) return { ok: true, status: 200, json: async () => chatAnswer, text: async () => '' }
    const result = handler(String(url), options)
    if (result instanceof Error) throw result
    return result
  }
  window.fetch = global.fetch
}

const jsonResponse = (body, status) => ({
  ok: status === undefined || status === 200,
  status: status || 200,
  statusText: 'OK',
  json: async () => body,
  text: async () => JSON.stringify(body)
})

test.serial.beforeEach(() => {
  handlers = {}
  mockFetch()
  window.localStorage.clear()
  window.sessionStorage.clear()
})

test.serial('testConnection uses the default model of the provider', async (t) => {
  await client.testConnection(provider({ defaultModel: 'gpt-4o-mini' }), 'key')
  const chatCall = calls.find((call) => call.options && call.options.body && call.options.body.indexOf('gpt-4o-mini') > -1)
  t.truthy(chatCall)
  const body = JSON.parse(chatCall.options.body)
  t.is(body.model, 'gpt-4o-mini')
})

test.serial('testConnection falls back to the first model when there is no default', async (t) => {
  handlers.direct = (url) => {
    if (url.indexOf('/models') > -1) return jsonResponse(modelsList)
    return jsonResponse(chatAnswer)
  }
  await client.testConnection(provider({ defaultModel: '' }), 'key')
  const chatCall = calls.find((call) => call.options && call.options.body && call.options.body.indexOf('first-model') > -1)
  t.truthy(chatCall, 'the test must use a real model, never a made up one')
})

test.serial('testConnection reports a clear error when no model can be found', async (t) => {
  handlers.direct = (url) => {
    if (url.indexOf('/models') > -1) return jsonResponse({ data: [] })
    return jsonResponse(chatAnswer)
  }
  const error = await t.throwsAsync(() => client.testConnection(provider({ defaultModel: '' }), 'key'))
  t.regex(error.message, /no model/i)
})

test.serial('auto prefers the direct call and only uses the proxy when needed', async (t) => {
  const result = await client.chat({
    provider: provider({ proxy: 'auto' }),
    apiKey: 'key',
    model: 'gpt-4o-mini',
    messages: [{ role: 'user', content: 'ping' }],
    stream: false
  })
  t.is(result.text, 'pong')
  t.false(calls.some((call) => call.url.indexOf('/api/proxy') > -1), 'the proxy is not used when the direct call works')
})

test.serial('a broken proxy falls back to the direct call (always)', async (t) => {
  handlers.proxy = () => jsonResponse({ error: 'not found' }, 404)
  const result = await client.chat({
    provider: provider({ proxy: 'always' }),
    apiKey: 'key',
    model: 'meta/llama-3.3-70b-instruct',
    messages: [{ role: 'user', content: 'ping' }],
    stream: false
  })
  t.is(result.text, 'pong')
})

test.serial('a failing direct call falls back to the proxy (auto)', async (t) => {
  handlers.direct = () => new TypeError('Failed to fetch') // like a CORS failure
  const result = await client.chat({
    provider: provider({ proxy: 'auto' }),
    apiKey: 'key',
    model: 'gpt-4o-mini',
    messages: [{ role: 'user', content: 'ping' }],
    stream: false
  })
  t.is(result.text, 'pong')
  t.true(calls.some((call) => call.url === '/api/proxy'))
})

test.serial('the local endpoints are always called directly', async (t) => {
  await client.chat({
    provider: provider({ id: 'custom', baseUrl: 'http://localhost:11434/v1', proxy: 'never' }),
    apiKey: '',
    model: 'llama3',
    messages: [{ role: 'user', content: 'ping' }],
    stream: false
  })
  t.true(calls.every((call) => call.url.indexOf('/api/proxy') === -1))
})

test.serial('the stored default model of the provider wins', (t) => {
  settings.setProviderSettings('openai', { defaultModel: 'my-model' })
  const list = settings.getProviders()
  const openai = list.find((item) => item.id === 'openai')
  t.is(openai.defaultModel, 'my-model')
})

test.serial('the seed default model is used when nothing is stored', (t) => {
  const list = settings.getProviders()
  const openai = list.find((item) => item.id === 'openai')
  t.is(openai.defaultModel, 'gpt-4o-mini')
  const nvidia = list.find((item) => item.id === 'nvidia')
  t.truthy(nvidia.defaultModel)
})
