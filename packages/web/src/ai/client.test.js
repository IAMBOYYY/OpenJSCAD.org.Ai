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

const streamResponse = (chunks, contentType) => {
  const encoder = new TextEncoder()
  let index = 0
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: {
      get: (name) => (String(name).toLowerCase() === 'content-type' ? (contentType || 'text/event-stream') : null)
    },
    body: {
      getReader: () => ({
        read: async () => {
          if (index >= chunks.length) return { done: true }
          const value = encoder.encode(chunks[index])
          index++
          return { done: false, value }
        }
      })
    },
    text: async () => chunks.join(''),
    json: async () => JSON.parse(chunks.join(''))
  }
}

/*
 * A streamed response whose body breaks after the given chunks (the proxy
 * function is killed, the network drops) : reads fail like fetch does.
 */
const brokenStreamResponse = (chunks) => {
  const encoder = new TextEncoder()
  let index = 0
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: { get: () => 'text/event-stream' },
    body: {
      getReader: () => ({
        read: async () => {
          if (index < chunks.length) {
            const value = encoder.encode(chunks[index])
            index++
            return { done: false, value }
          }
          throw new TypeError('Failed to fetch')
        }
      })
    },
    text: async () => chunks.join(''),
    json: async () => JSON.parse(chunks.join(''))
  }
}

/*
 * A streamed response that never sends anything (a busy model).
 */
const hangStreamResponse = () => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  headers: { get: () => 'text/event-stream' },
  body: { getReader: () => ({ read: () => new Promise(() => {}) }) },
  text: async () => '',
  json: async () => chatAnswer
})

const nvidiaProvider = (changes) => provider(Object.assign({
  id: 'nvidia',
  name: 'NVIDIA NIM',
  baseUrl: 'https://integrate.api.nvidia.com/v1',
  defaultModel: 'meta/llama-3.3-70b-instruct',
  proxy: 'never'
}, changes))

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

test.serial('a complete JSON body is accepted when streaming was requested', async (t) => {
  handlers.direct = () => streamResponse([JSON.stringify(chatAnswer)], 'application/json')
  const tokens = []
  const result = await client.chat({
    provider: nvidiaProvider(),
    apiKey: 'key',
    model: 'meta/llama-3.3-70b-instruct',
    messages: [{ role: 'user', content: 'ping' }],
    stream: true,
    onToken: (token) => tokens.push(token)
  })
  t.is(result.text, 'pong')
  t.deepEqual(tokens, ['pong'])
})

test.serial('NDJSON stream events without the data prefix are parsed', async (t) => {
  handlers.direct = () => streamResponse([
    '{"choices":[{"delta":{"content":"hel"}}]}\n',
    '{"choices":[{"delta":{"content":"lo"}}]}\n'
  ])
  const result = await client.chat({
    provider: nvidiaProvider(),
    apiKey: 'key',
    model: 'meta/llama-3.3-70b-instruct',
    messages: [{ role: 'user', content: 'ping' }],
    stream: true,
    onToken: () => {}
  })
  t.is(result.text, 'hello')
})

test.serial('reasoning deltas are shown instead of an empty bubble', async (t) => {
  handlers.direct = () => streamResponse([
    'data: {"choices":[{"delta":{"reasoning_content":"thinking","content":null}}]}\n\n',
    'data: [DONE]\n\n'
  ])
  const tokens = []
  const result = await client.chat({
    provider: nvidiaProvider(),
    apiKey: 'key',
    model: 'meta/llama-3.3-70b-instruct',
    messages: [{ role: 'user', content: 'ping' }],
    stream: true,
    onToken: (token) => tokens.push(token)
  })
  t.is(result.text, 'thinking')
  t.deepEqual(tokens, ['thinking'])
})

test.serial('array content parts are streamed as text', async (t) => {
  handlers.direct = () => streamResponse([
    'data: {"choices":[{"delta":{"content":[{"type":"text","text":"array "},{"type":"text","text":"answer"}]}}]}\n\n'
  ])
  const result = await client.chat({
    provider: nvidiaProvider(),
    apiKey: 'key',
    model: 'meta/llama-3.3-70b-instruct',
    messages: [{ role: 'user', content: 'ping' }],
    stream: true,
    onToken: () => {}
  })
  t.is(result.text, 'array answer')
})

test.serial('an empty stream falls back to one non-streamed request', async (t) => {
  let requestCount = 0
  handlers.direct = () => {
    requestCount++
    if (requestCount === 1) return streamResponse(['data: [DONE]\n\n'])
    return jsonResponse(chatAnswer)
  }
  const result = await client.chat({
    provider: nvidiaProvider(),
    apiKey: 'key',
    model: 'meta/llama-3.3-70b-instruct',
    messages: [{ role: 'user', content: 'ping' }],
    stream: true,
    onToken: () => {}
  })
  t.is(result.text, 'pong')
  t.is(calls.length, 2)
  t.is(JSON.parse(calls[0].options.body).stream, true)
  t.is(JSON.parse(calls[1].options.body).stream, undefined)
})

test.serial('a streamed answer is not requested twice', async (t) => {
  handlers.direct = () => streamResponse([
    'data: {"choices":[{"delta":{"content":"pong"}}]}\n\n',
    'data: [DONE]\n\n'
  ])
  const result = await client.chat({
    provider: nvidiaProvider(),
    apiKey: 'key',
    model: 'meta/llama-3.3-70b-instruct',
    messages: [{ role: 'user', content: 'ping' }],
    stream: true,
    onToken: () => {}
  })
  t.is(result.text, 'pong')
  t.false(result.incomplete)
  t.is(calls.length, 1)
})

test.serial('a response without a readable body stream is still read', async (t) => {
  handlers.direct = () => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    text: async () => 'data: {"choices":[{"delta":{"content":"from text"}}]}\n\n',
    json: async () => chatAnswer
  })
  const result = await client.chat({
    provider: nvidiaProvider(),
    apiKey: 'key',
    model: 'meta/llama-3.3-70b-instruct',
    messages: [{ role: 'user', content: 'ping' }],
    stream: true,
    onToken: () => {}
  })
  t.is(result.text, 'from text')
})

test.serial('a stream that breaks keeps the partial answer', async (t) => {
  handlers.direct = () => brokenStreamResponse([
    'data: {"choices":[{"delta":{"content":"partial "}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"answer"}}]}\n\n'
  ])
  const result = await client.chat({
    provider: nvidiaProvider(),
    apiKey: 'key',
    model: 'meta/llama-3.3-70b-instruct',
    messages: [{ role: 'user', content: 'ping' }],
    stream: true,
    onToken: () => {}
  })
  t.is(result.text, 'partial answer')
  t.true(result.incomplete, 'a cut stream is flagged, so the caller can continue it')
  t.is(calls.length, 1, 'a partial answer is kept, not requested again')
})

test.serial('a stream that breaks with no answer is retried without streaming', async (t) => {
  let count = 0
  handlers.direct = () => {
    count++
    if (count === 1) return brokenStreamResponse([])
    return jsonResponse(chatAnswer)
  }
  const result = await client.chat({
    provider: nvidiaProvider(),
    apiKey: 'key',
    model: 'meta/llama-3.3-70b-instruct',
    messages: [{ role: 'user', content: 'ping' }],
    stream: true,
    onToken: () => {}
  })
  t.is(result.text, 'pong')
  t.is(calls.length, 2)
  t.is(JSON.parse(calls[1].options.body).stream, undefined)
})

test.serial('a stream that stays silent times out and is retried', async (t) => {
  let count = 0
  handlers.direct = () => {
    count++
    if (count === 1) return hangStreamResponse()
    return jsonResponse(chatAnswer)
  }
  const result = await client.chat({
    provider: nvidiaProvider(),
    apiKey: 'key',
    model: 'meta/llama-3.3-70b-instruct',
    messages: [{ role: 'user', content: 'ping' }],
    stream: true,
    idleTimeoutMs: 30,
    onToken: () => {}
  })
  t.is(result.text, 'pong')
  t.is(calls.length, 2)
})

test.serial('when the proxy and the direct call fail, both errors are reported', async (t) => {
  handlers.proxy = () => jsonResponse({ error: 'proxy down' }, 502)
  handlers.direct = () => new TypeError('Failed to fetch')
  const error = await t.throwsAsync(() => client.chat({
    provider: nvidiaProvider({ proxy: 'always' }),
    apiKey: 'key',
    model: 'meta/llama-3.3-70b-instruct',
    messages: [{ role: 'user', content: 'ping' }],
    stream: false
  }))
  t.regex(error.message, /proxy/)
  t.regex(error.message, /502/)
  t.regex(error.message, /direct/)
  t.regex(error.message, /Failed to fetch/)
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
