const test = require('ava')

const { getAdapter } = require('./index')

const openai = getAdapter('openai-compatible')
const gemini = getAdapter('gemini')
const anthropic = getAdapter('anthropic')

const messages = [{ role: 'user', content: 'make a drone' }]

test('the adapter of a provider is found', (t) => {
  t.is(openai.id, 'openai-compatible')
  t.is(gemini.id, 'gemini')
  t.is(anthropic.id, 'anthropic')
})

/* --- the OpenAI compatible adapter --- */

test('the request of the OpenAI adapter', (t) => {
  const request = openai.chatRequest({
    provider: { id: 'openai', baseUrl: 'https://api.openai.com/v1/' },
    apiKey: 'secret',
    model: 'gpt-4o',
    messages,
    system: 'be brief',
    temperature: 0.2,
    maxTokens: 1024
  })
  t.is(request.url, 'https://api.openai.com/v1/chat/completions')
  t.is(request.method, 'POST')
  t.is(request.headers.Authorization, 'Bearer secret')
  t.is(request.body.model, 'gpt-4o')
  t.is(request.body.temperature, 0.2)
  t.is(request.body.max_tokens, 1024)
  t.is(request.body.messages[0].role, 'system')
  t.is(request.body.messages[1].content, 'make a drone')
})

test('the images are sent as image urls', (t) => {
  const request = openai.chatRequest({
    provider: { id: 'openai', baseUrl: 'https://api.openai.com/v1' },
    apiKey: 'secret',
    model: 'gpt-4o',
    messages,
    images: [{ dataUrl: 'data:image/jpeg;base64,abc' }]
  })
  const content = request.body.messages[0].content
  t.is(Array.isArray(content), true)
  t.is(content[0].type, 'text')
  t.is(content[1].type, 'image_url')
  t.is(content[1].image_url.url, 'data:image/jpeg;base64,abc')
})

test('the answer of the OpenAI adapter is parsed', (t) => {
  const parsed = openai.parseChat({
    choices: [{ message: { content: 'here is the code' } }],
    usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 }
  })
  t.is(parsed.text, 'here is the code')
  t.is(parsed.usage.totalTokens, 30)
})

test('the stream of the OpenAI adapter is parsed', (t) => {
  const event = openai.parseStreamEvent(JSON.stringify({ choices: [{ delta: { content: 'hello' } }] }))
  t.is(event.text, 'hello')
  t.is(openai.parseStreamEvent('[DONE]'), null)
  t.is(openai.parseStreamEvent('not json'), null)
})

test('the OpenAI adapter flattens array content', (t) => {
  const parsed = openai.parseChat({
    choices: [{ message: { content: [{ type: 'text', text: 'array ' }, { type: 'text', text: 'answer' }] } }]
  })
  t.is(parsed.text, 'array answer')
  const event = openai.parseStreamEvent(JSON.stringify({
    choices: [{ delta: { content: [{ type: 'text', text: 'streamed ' }, 'parts'] } }]
  }))
  t.is(event.text, 'streamed parts')
})

test('the OpenAI adapter exposes reasoning when there is no answer yet', (t) => {
  const event = openai.parseStreamEvent(JSON.stringify({
    choices: [{ delta: { reasoning_content: 'thinking', content: null } }]
  }))
  t.is(event.reasoning, 'thinking')
  t.is(event.text, undefined)
  const parsed = openai.parseChat({
    choices: [{ message: { content: '', reasoning_content: 'only thinking' } }]
  })
  t.is(parsed.text, 'only thinking')
})

test('the models of the OpenAI adapter are parsed', (t) => {
  const models = openai.parseModels({ data: [{ id: 'model-a' }, { id: 'model-b:free' }] })
  t.is(models.length, 2)
  t.is(models[0].id, 'model-a')
  t.false(models[0].free)
  t.true(models[1].free)
})

/* --- the Gemini adapter --- */

test('the request of the Gemini adapter', (t) => {
  const request = gemini.chatRequest({
    provider: { id: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta' },
    apiKey: 'secret',
    model: 'gemini-2.5-flash',
    messages,
    system: 'be brief'
  })
  t.is(request.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent')
  t.is(request.headers['x-goog-api-key'], 'secret')
  t.is(request.body.contents[0].role, 'user')
  t.is(request.body.contents[0].parts[0].text, 'make a drone')
  t.is(request.body.systemInstruction.parts[0].text, 'be brief')
})

test('the stream of the Gemini adapter uses sse', (t) => {
  const request = gemini.chatRequest({
    provider: { id: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta' },
    model: 'gemini-2.5-flash',
    messages,
    stream: true
  })
  t.true(request.url.indexOf(':streamGenerateContent') > -1)
  t.true(request.url.indexOf('alt=sse') > -1)
})

test('the images are sent as inline data', (t) => {
  const request = gemini.chatRequest({
    provider: { id: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta' },
    model: 'gemini-2.5-flash',
    messages,
    images: [{ mimeType: 'image/jpeg', base64: 'abc' }]
  })
  const parts = request.body.contents[0].parts
  t.is(parts[0].inlineData.mimeType, 'image/jpeg')
  t.is(parts[0].inlineData.data, 'abc')
})

test('the answer of the Gemini adapter is parsed', (t) => {
  const parsed = gemini.parseChat({
    candidates: [{ content: { parts: [{ text: 'hello ' }, { text: 'world' }] } }],
    usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 7, totalTokenCount: 12 }
  })
  t.is(parsed.text, 'hello world')
  t.is(parsed.usage.totalTokens, 12)
})

/* --- the Anthropic adapter --- */

test('the request of the Anthropic adapter', (t) => {
  const request = anthropic.chatRequest({
    provider: { id: 'anthropic', baseUrl: 'https://api.anthropic.com/v1' },
    apiKey: 'secret',
    model: 'claude-3-5-sonnet',
    messages,
    system: 'be brief',
    maxTokens: 2048
  })
  t.is(request.url, 'https://api.anthropic.com/v1/messages')
  t.is(request.headers['x-api-key'], 'secret')
  t.is(request.headers['anthropic-version'], '2023-06-01')
  t.is(request.body.max_tokens, 2048)
  t.is(request.body.system, 'be brief')
})

test('the answer of the Anthropic adapter is parsed', (t) => {
  const parsed = anthropic.parseChat({
    content: [{ type: 'text', text: 'hello' }],
    usage: { input_tokens: 3, output_tokens: 4 }
  })
  t.is(parsed.text, 'hello')
  t.is(parsed.usage.totalTokens, 7)
})

test('the stream of the Anthropic adapter is parsed', (t) => {
  const event = anthropic.parseStreamEvent(JSON.stringify({ type: 'content_block_delta', delta: { text: 'hi' } }))
  t.is(event.text, 'hi')
  const error = anthropic.parseStreamEvent(JSON.stringify({ type: 'error', error: { message: 'nope' } }))
  t.is(error.error, 'nope')
})
