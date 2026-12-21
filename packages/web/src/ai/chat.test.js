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
const chat = require('./chat')

const originalChat = aiClient.chat
const projectId = 'chat-test-project'

const makeContext = () => {
  const context = {
    updates: [],
    initial: [],
    errors: [],
    getProjectId: () => projectId,
    getCode: () => '',
    getParamValues: () => ({}),
    getParamDefinitions: () => [],
    getLastError: () => '',
    getImages: () => [],
    getSignal: () => undefined,
    setBusy: () => {},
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
    showError: (message) => { context.errors.push(message) }
  }
  return context
}

test.serial.beforeEach(() => {
  chat.clearHistory(projectId)
  aiClient.chat = originalChat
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
