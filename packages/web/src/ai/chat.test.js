/*
 * The chat history : streamed answers must be stored as `content`, shown
 * while waiting, and never left as an empty bubble.
 */
const test = require('ava')

require('browser-env')()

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

const aiClient = require('./client')
const aiSettings = require('./settings')
const projects = require('../storage/projects')

// the apply loop evaluates the design in a worker, which does not exist
// in the test environment : replace it with an always-ok stub, injected
// before the chat module (which destructures it) is loaded
const prepareState = { failFirst: false, failNext: 0 }
require.cache[require.resolve('./apply')] = {
  exports: {
    prepareApply: async (options) => {
      if (prepareState.failNext > 0) {
        prepareState.failNext--
        return { ok: false, code: options.code, error: 'boom' }
      }
      if (prepareState.failFirst) {
        prepareState.failFirst = false
        const fixed = await options.fix(options.code, 'boom')
        return fixed ? { ok: true, code: fixed } : { ok: false, code: options.code, error: 'boom' }
      }
      return { ok: true, code: options.code }
    },
    prepareApplyFiles: async (options) => {
      if (prepareState.failNext > 0) {
        prepareState.failNext--
        return { ok: false, files: options.files, error: 'boom' }
      }
      return { ok: true, files: options.files }
    }
  }
}
// the version history of a project is not needed here
projects.pushVersion = async () => undefined

const chat = require('./chat')

const originalChat = aiClient.chat
const projectId = 'chat-test-project'

const makeContext = (code) => {
  const context = {
    updates: [],
    initial: [],
    errors: [],
    infos: [],
    code: code === undefined ? '' : code,
    getProjectId: () => projectId,
    getCode: () => context.code,
    setCode: async (next) => { context.code = next },
    getParamValues: () => ({}),
    getParamDefinitions: () => [],
    getLastError: () => '',
    getImages: () => [],
    getSignal: () => undefined,
    setBusy: () => {},
    showDiff: () => {},
    render: () => {},
    addAssistant: (message) => {
      context.initial.push(message)
      return chat.addMessage(projectId, Object.assign({ role: 'assistant' }, message))
    },
    updateAssistant: (id, text) => {
      context.updates.push(text)
      chat.updateMessage(projectId, id, { content: text })
    },
    getMessageText: (id) => {
      const message = chat.getHistory(projectId).find((item) => item.id === id)
      return message ? message.content || message.text || '' : ''
    },
    showError: (message) => { context.errors.push(message) },
    showInfo: (message) => { context.infos.push(message) }
  }
  return context
}

test.serial.beforeEach(() => {
  chat.clearHistory(projectId)
  aiClient.chat = originalChat
  prepareState.failFirst = false
  prepareState.failNext = 0
  // no provider has a key unless a test says so (multi-key fan-out)
  aiSettings.setApiKey('nvidia', '')
  aiSettings.setApiKey('gemini', '')
  if (aiClient.listModels) delete aiClient.listModels
  window.localStorage.removeItem('jscad-studio:ai-models')
})

test.after.always(() => {
  aiClient.chat = originalChat
})

test.serial('an answer streamed as text is stored as content', (t) => {
  const entry = chat.addMessage(projectId, { role: 'assistant', provider: 'nvidia', text: '' })
  t.is(entry.content, '')
  chat.updateMessage(projectId, entry.id, { text: 'hello' })
  t.is(entry.content, 'hello')
  const stored = JSON.parse(window.localStorage.getItem(`jscad-studio:chat:${projectId}`))
  t.is(stored.find((message) => message.id === entry.id).content, 'hello')
})

test.serial('runChat shows a waiting message then the streamed answer', async (t) => {
  aiClient.chat = async (options) => {
    options.onToken('hel')
    options.onToken('lo')
    return { text: 'hello', usage: {} }
  }
  const context = makeContext()
  await chat.runChat({ provider: 'nvidia', model: '', text: 'make a box' }, context)
  t.true(context.initial[0].content.indexOf('Waiting for NVIDIA NIM') === 0)
  const entry = chat.getHistory(projectId).find((message) => message.role === 'assistant')
  t.is(entry.content, 'hello')
  t.deepEqual(context.updates, ['hel', 'hello', 'hello'])
})

test.serial('runChat turns an empty answer into a visible message', async (t) => {
  aiClient.chat = async () => ({ text: '', usage: {} })
  const context = makeContext()
  await chat.runChat({ provider: 'nvidia', model: '', text: 'make a box' }, context)
  t.true(context.initial[0].content.indexOf('Waiting for NVIDIA NIM') === 0)
  const entry = chat.getHistory(projectId).find((message) => message.role === 'assistant')
  t.regex(entry.content, /returned an empty answer/)
})

test.serial('the delete, create and question requests are recognized', (t) => {
  t.true(chat.isDeleteCodeRequest('delete all code'))
  t.true(chat.isDeleteCodeRequest('delete all code and make a car model'))
  t.true(chat.isDeleteCodeRequest('clear the code'))
  t.true(chat.isDeleteCodeRequest('remove everything'))
  t.true(chat.isDeleteCodeRequest('start from scratch'))
  t.true(chat.isDeleteCodeRequest('empty the editor'))
  t.false(chat.isDeleteCodeRequest('remove all the wheels'))
  t.false(chat.isDeleteCodeRequest('make a car model'))
  t.true(chat.isCreateRequest('make a car model'))
  t.true(chat.isCreateRequest('create a drone with four rotors'))
  t.true(chat.isCreateRequest('I want a car with big wheels'))
  t.true(chat.isCreateRequest('give me a drone'))
  t.true(chat.isUnclosedFence('```js\nconst a = 1'))
  t.false(chat.isUnclosedFence('```js\nconst a = 1\n```'))
  t.false(chat.isCreateRequest('how do I make a gear?'))
  t.false(chat.isCreateRequest('what is a cube?'))
  t.true(chat.isQuestionRequest('how do I delete all code?'))
  t.false(chat.isQuestionRequest('delete all code'))
})

test.serial('"delete all code" alone empties the Code tab without asking a model', async (t) => {
  let asked = false
  aiClient.chat = async () => {
    asked = true
    return { text: 'should not happen', usage: {} }
  }
  const context = makeContext('const old = 1\nmodule.exports = old')
  await chat.runChat({ provider: 'nvidia', model: '', text: 'delete all code' }, context)
  t.false(asked)
  t.is(context.code, '')
  t.true(context.infos.some((message) => /All code deleted/.test(message)))
  t.is(chat.popUndo(projectId), 'const old = 1\nmodule.exports = old')
})

test.serial('"delete all code and make a car" clears first, then applies the answer', async (t) => {
  aiSettings.updateAiSettings({ autoApply: false })
  let codeAtAsk = null
  const context = makeContext('const old = 1\nmodule.exports = old')
  aiClient.chat = async () => {
    codeAtAsk = context.code
    return { text: 'Here is your car:\n```js\nconst car = 42\nmodule.exports = car\n```', usage: {} }
  }
  await chat.runChat({ provider: 'nvidia', model: '', text: 'delete all code and make a car model' }, context)
  t.is(codeAtAsk, '')
  t.true(context.code.indexOf('const car = 42') > -1, 'the car code is in the Code tab, not only in the chat')
  t.deepEqual(context.errors, [])
})

test.serial('a plain "make ..." instruction applies the answer even with auto-apply off', async (t) => {
  aiSettings.updateAiSettings({ autoApply: false })
  aiClient.chat = async () => ({ text: '```js\nconst drone = 1\nmodule.exports = drone\n```', usage: {} })
  const context = makeContext('')
  await chat.runChat({ provider: 'nvidia', model: '', text: 'make a drone' }, context)
  t.true(context.code.indexOf('const drone = 1') > -1)
})

test.serial('a question does not touch the code', async (t) => {
  aiSettings.updateAiSettings({ autoApply: false })
  aiClient.chat = async () => ({ text: 'You can make a gear like this:\n```js\nconst gear = 1\nmodule.exports = gear\n```', usage: {} })
  const context = makeContext('const mine = 1\nmodule.exports = mine')
  await chat.runChat({ provider: 'nvidia', model: '', text: 'how do I make a gear?' }, context)
  t.is(context.code, 'const mine = 1\nmodule.exports = mine')
})

test.serial('"how do I delete all code?" is a question, not an order', async (t) => {
  aiClient.chat = async () => ({ text: 'Use the Delete all code button in the Code tab.', usage: {} })
  const context = makeContext('const mine = 1')
  await chat.runChat({ provider: 'nvidia', model: '', text: 'how do I delete all code?' }, context)
  t.is(context.code, 'const mine = 1')
})

test.serial('a cut answer is continued once and its code is applied', async (t) => {
  aiSettings.updateAiSettings({ autoApply: false })
  let calls = 0
  aiClient.chat = async (options) => {
    calls++
    const last = options.messages[options.messages.length - 1]
    if (last && last.content.indexOf('Continue exactly') > -1) {
      return { text: '\nmodule.exports = car\n```', usage: {} }
    }
    // cut in the middle of the code block, like a reasoning model whose
    // token budget ran out
    return { text: '```js\nconst car = 42', usage: {}, incomplete: true }
  }
  const context = makeContext('const old = 1')
  await chat.runChat({ provider: 'nvidia', model: '', text: 'make a car model' }, context)
  t.is(calls, 2)
  t.true(context.code.indexOf('const car = 42') > -1)
  t.true(context.code.indexOf('module.exports = car') > -1)
})

test.serial('a broken script is fixed by the provider that wrote it', async (t) => {
  aiSettings.updateAiSettings({ autoApply: false })
  prepareState.failFirst = true
  const providersSeen = []
  aiClient.chat = async (options) => {
    providersSeen.push(options.provider.id)
    const joined = options.messages.map((message) => message.content).join('\n')
    if (joined.indexOf('The script fails with') > -1) {
      return { text: '```js\nconst fixed = 2\nmodule.exports = fixed\n```', usage: {} }
    }
    return { text: '```js\nconst broken = (\n```', usage: {} }
  }
  const context = makeContext('')
  await chat.runChat({ provider: 'nvidia', model: '', text: 'make a car model' }, context)
  t.deepEqual(providersSeen, ['nvidia', 'nvidia'])
  t.true(context.code.indexOf('const fixed = 2') > -1)
})

test.serial('a multi-file answer is applied as several files', async (t) => {
  aiSettings.updateAiSettings({ autoApply: true, multiFile: true, multiKey: false, autoVisionReview: false })
  aiClient.chat = async () => ({
    text: '```js\n// file: index.js\nconst main = () => []\nmodule.exports = { main }\n```\n```js\n// file: parts/wheel.js\nmodule.exports = () => 1\n```',
    usage: {}
  })
  const context = makeContext('const old = 1')
  context.files = []
  context.getFiles = () => context.files.length ? context.files : [{ path: 'index.js', code: context.code }]
  context.setFiles = async (files) => { context.files = files }
  await chat.runChat({ provider: 'nvidia', model: '', text: 'make a very detailed car' }, context)
  t.deepEqual(context.files.map((file) => file.path), ['index.js', 'parts/wheel.js'])
  t.true(context.files[1].code.indexOf('module.exports') > -1)
  t.deepEqual(context.errors, [])
})

test.serial('with several keys, the working answer of another provider wins', async (t) => {
  aiSettings.setApiKey('nvidia', 'key-nvidia')
  aiSettings.setApiKey('gemini', 'key-gemini')
  aiSettings.updateAiSettings({ autoApply: true, multiFile: true, multiKey: true, autoVisionReview: false })
  prepareState.failNext = 1
  aiClient.chat = async (options) => {
    if (options.provider.id === 'gemini') {
      return { text: '```js\nconst fromGemini = 3\nmodule.exports = fromGemini\n```', usage: {} }
    }
    return { text: '```js\nconst fromNvidia = 4\nmodule.exports = fromNvidia\n```', usage: {} }
  }
  const context = makeContext('')
  await chat.runChat({ provider: 'nvidia', model: '', text: 'make a boat' }, context)
  t.true(context.code.indexOf('fromGemini') > -1)
  t.true(context.infos.some((message) => message.indexOf('working version') > -1))
  t.deepEqual(context.errors, [])
})

test.serial('a vision model of the provider reviews the render and improves it', async (t) => {
  aiSettings.setApiKey('nvidia', 'key-nvidia')
  aiSettings.updateAiSettings({ autoApply: true, multiFile: true, multiKey: false, autoVisionReview: true })
  const defaultTarget = aiSettings.getSettings().ai.defaultTarget
  aiClient.listModels = async () => ['meta/llama-3.3-70b-instruct', 'meta/llama-3.2-11b-vision-instruct']
  let screenshotCalls = 0
  aiClient.chat = async (options) => {
    if (String(options.model).indexOf('vision') > -1) {
      return { text: '```js\nconst improved = 7\nmodule.exports = improved\n```', usage: {} }
    }
    return { text: '```js\nconst initial = 1\nmodule.exports = initial\n```', usage: {} }
  }
  const context = makeContext('')
  context.takeScreenshot = async () => {
    screenshotCalls++
    return 'data:image/png;base64,AAAA'
  }
  await chat.runChat({ provider: 'nvidia', model: '', text: 'make a lamp' }, context)
  t.is(screenshotCalls, 1)
  t.true(context.code.indexOf('improved') > -1)
  t.true(context.infos.some((message) => message.indexOf('Vision review') > -1))
  // the model selected by the user is untouched by the review
  t.is(aiSettings.getSettings().ai.defaultTarget, defaultTarget)
})

test.serial('without a vision model the review is skipped and no screenshot is taken', async (t) => {
  aiSettings.setApiKey('nvidia', 'key-nvidia')
  aiSettings.updateAiSettings({ autoApply: true, multiFile: true, multiKey: false, autoVisionReview: true })
  aiClient.listModels = async () => ['meta/llama-3.3-70b-instruct']
  let screenshotCalls = 0
  aiClient.chat = async () => ({ text: '```js\nconst initial = 1\nmodule.exports = initial\n```', usage: {} })
  const context = makeContext('')
  context.takeScreenshot = async () => {
    screenshotCalls++
    return 'data:image/png;base64,AAAA'
  }
  await chat.runChat({ provider: 'nvidia', model: '', text: 'make a lamp' }, context)
  t.is(screenshotCalls, 0)
  t.true(context.code.indexOf('initial') > -1)
})
