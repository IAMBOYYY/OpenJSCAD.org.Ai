const test = require('ava')

const { runPipeline } = require('./pipeline')

const providers = {
  gemini: { id: 'gemini', defaultModel: 'gemini-2.5-flash' },
  openai: { id: 'openai', defaultModel: 'gpt-4o' }
}

const getProvider = (id) => providers[id]

const roles = {
  analyst: { provider: 'gemini', model: '' },
  planner: { provider: 'openai', model: '' },
  coder: { provider: 'openai', model: '' },
  fixer: { provider: 'gemini', model: '' }
}

test('the pipeline calls the analyst, the planner and the coder', async (t) => {
  const calls = []
  const result = await runPipeline({
    text: 'make a drone',
    roles,
    getProvider,
    runChat: async (options) => {
      calls.push(options)
      return { text: `answer of ${options.provider}` }
    }
  })

  t.is(calls.length, 3)
  t.is(calls[0].provider, 'gemini')
  t.is(calls[1].provider, 'openai')
  t.is(calls[2].provider, 'openai')
  t.is(result.brief, 'answer of gemini')
  t.is(result.plan, 'answer of openai')
  t.is(result.code, 'answer of openai')
})

test('the brief and the plan are given to the coder', async (t) => {
  const messages = []
  await runPipeline({
    text: 'make a drone',
    roles,
    getProvider,
    runChat: async (options) => {
      messages.push(options.messages)
      return { text: 'ok' }
    }
  })
  const last = messages[messages.length - 1][0].content
  t.true(last.indexOf('design brief') > -1)
  t.true(last.indexOf('plan') > -1)
  t.true(last.indexOf('make a drone') > -1)
})

test('the planner is optional', async (t) => {
  const calls = []
  await runPipeline({
    text: 'make a drone',
    roles,
    usePlanner: false,
    getProvider,
    runChat: async (options) => {
      calls.push(options)
      return { text: 'ok' }
    }
  })
  t.is(calls.length, 2)
})

test('the images are sent to the analyst', async (t) => {
  const calls = []
  const images = [{ base64: 'abc' }]
  await runPipeline({
    text: 'make this',
    images,
    roles,
    getProvider,
    runChat: async (options) => {
      calls.push(options)
      return { text: 'ok' }
    }
  })
  t.deepEqual(calls[0].images, images)
})

test('a missing coder is an error', async (t) => {
  await t.throwsAsync(async () => {
    await runPipeline({
      text: 'make a drone',
      roles: {},
      getProvider,
      runChat: async () => ({ text: 'ok' })
    })
  })
})
