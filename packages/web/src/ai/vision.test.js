const test = require('ava')

const { isVisionModel, findVisionModel, reviewRender } = require('./vision')

const provider = (id) => ({ id, name: id })

test('isVisionModel recognizes vision model ids', (t) => {
  t.true(isVisionModel('meta/llama-3.2-11b-vision-instruct'))
  t.true(isVisionModel('gpt-4o-mini'))
  t.true(isVisionModel('google/gemini-2.0-flash'))
  t.true(isVisionModel('claude-sonnet-4'))
  t.true(isVisionModel('qwen/qwen2.5-vl-32b-instruct'))
  t.false(isVisionModel('meta/llama-3.3-70b-instruct'))
  t.false(isVisionModel('deepseek-ai/deepseek-v3'))
  t.false(isVisionModel(''))
  t.false(isVisionModel(undefined))
})

test('findVisionModel prefers the provider of the user', async (t) => {
  const result = await findVisionModel({
    providers: [provider('gemini'), provider('nvidia')],
    preferredProviderId: 'nvidia',
    listModels: async (p) => p.id === 'nvidia'
      ? ['text-model', 'llama-3.2-11b-vision-instruct']
      : ['gemini-2.0-flash']
  })
  t.is(result.provider.id, 'nvidia')
  t.is(result.model, 'llama-3.2-11b-vision-instruct')
})

test('findVisionModel skips broken providers and accepts { id } models', async (t) => {
  const result = await findVisionModel({
    providers: [provider('broken'), provider('ok')],
    listModels: async (p) => {
      if (p.id === 'broken') throw new Error('no network')
      return [{ id: 'gpt-4o' }]
    }
  })
  t.is(result.provider.id, 'ok')
  t.is(result.model, 'gpt-4o')
})

test('findVisionModel returns null when no provider has a vision model', async (t) => {
  t.is(await findVisionModel({
    providers: [provider('a')],
    listModels: async () => ['text-only']
  }), null)
  t.is(await findVisionModel({ providers: [], listModels: async () => [] }), null)
  t.is(await findVisionModel({ providers: [provider('a')] }), null)
})

const baseOptions = (overrides) => Object.assign({
  requestText: 'make a car',
  files: [{ path: 'index.js', code: 'const a = 1\nmodule.exports = { main: () => a }' }],
  findVision: async () => ({ provider: provider('nvidia'), model: 'vision-1' }),
  takeScreenshot: async () => 'data:image/png;base64,AAAA',
  chat: async () => ({ text: 'OK' }),
  applyImproved: async () => true,
  showInfo: () => {}
}, overrides)

test('reviewRender leaves a correct model unchanged', async (t) => {
  let applied = false
  const result = await reviewRender(baseOptions({
    applyImproved: async () => { applied = true; return true }
  }))
  t.true(result.unchanged)
  t.false(result.applied)
  t.false(applied)
})

test('reviewRender applies the improved code of the vision model', async (t) => {
  const infos = []
  let appliedFiles
  let seenImages
  const result = await reviewRender(baseOptions({
    chat: async (options) => {
      seenImages = options.images
      t.is(options.model, 'vision-1')
      return { text: '```js\nconst a = 2\nmodule.exports = { main: () => a }\n```' }
    },
    applyImproved: async (files, vision) => {
      appliedFiles = files
      t.is(vision.model, 'vision-1')
      return true
    },
    showInfo: (message) => infos.push(message)
  }))
  t.true(result.applied)
  t.is(appliedFiles[0].code.indexOf('const a = 2') > -1, true)
  t.is(seenImages.length, 1)
  t.is(seenImages[0].mimeType, 'image/png')
  t.true(infos.some((message) => message.indexOf('Vision review') > -1))
})

test('reviewRender skips silently without a vision model', async (t) => {
  let screenshotTaken = false
  const result = await reviewRender(baseOptions({
    findVision: async () => null,
    takeScreenshot: async () => { screenshotTaken = true; return 'data:image/png;base64,AAAA' }
  }))
  t.true(result.skipped)
  t.is(result.reason, 'no vision model')
  t.false(screenshotTaken)
})

test('reviewRender skips silently when anything fails', async (t) => {
  const chatFails = await reviewRender(baseOptions({
    chat: async () => { throw new Error('provider down') }
  }))
  t.true(chatFails.skipped)

  const applyFails = await reviewRender(baseOptions({
    chat: async () => ({ text: '```js\nconst a = 3\n```' }),
    applyImproved: async () => false
  }))
  t.true(applyFails.skipped)
  t.is(applyFails.reason, 'the improved code does not run')
})

test('reviewRender treats identical code as unchanged', async (t) => {
  const result = await reviewRender(baseOptions({
    chat: async () => ({ text: '```js\n// file: index.js\nconst a = 1\nmodule.exports = { main: () => a }\n```' })
  }))
  t.true(result.unchanged)
})
