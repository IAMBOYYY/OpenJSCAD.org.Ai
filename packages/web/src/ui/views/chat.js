const html = require('nanohtml')

const chatModule = require('../../ai/chat')
const { COMMANDS } = require('../../ai/commands')
const { estimateTokens, compressImage } = require('../../ai/image')
const { editorApi } = require('./editor')
const { showToast } = require('./toast')
const { renderDiff } = require('./diff')
const projects = require('../../storage/projects')
const commands = require('../../utils/commands')
const studio = require('../flow/actions').studio

/*
 * The chat of the AI tab.
 */

const create = (tag, className, text) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const button = (label, className, onClick) => {
  const element = document.createElement('button')
  element.type = 'button'
  element.textContent = label
  if (className) element.className = className
  element.onclick = onClick
  return element
}

let images = []
let controller = null

const view = html`
<div class='chatView'>
  <div class='chatHeader'>
    <span class='chatTitle'>AI design assistant</span>
    <span class='chatTokens' id='chatSessionTokens'></span>
    <button type='button' id='chatPromptsBtn' class='chatSmallButton'>Prompts</button>
    <button type='button' id='chatClearBtn' class='chatSmallButton'>Clear</button>
  </div>
  <div class='chatMessages'></div>
  <div class='chatChips' hidden></div>
  <div class='chatInputRow'>
    <button type='button' id='chatAttachBtn' class='chatIconButton' aria-label='attach an image'>＋</button>
    <textarea id='chatInput' class='chatInput' rows='1' placeholder='Ask for a design, or type / for the commands' autocapitalize='off' autocorrect='off' spellcheck='false'></textarea>
    <button type='button' id='chatSendBtn' class='chatIconButton primary' aria-label='send'>Send</button>
  </div>
  <div class='chatAttachments' id='chatAttachments'></div>
</div>`

const messagesElement = view.querySelector('.chatMessages')
const input = view.querySelector('#chatInput')
const chipsElement = view.querySelector('.chatChips')
const attachmentsElement = view.querySelector('#chatAttachments')

const currentState = () => {
  if (typeof studio.getState === 'function') return studio.getState()
  return undefined
}

/* --- the messages --- */

/*
 * Split a message into its text and its code blocks.
 */
const splitParts = (content) => {
  const source = typeof content === 'string' ? content : ''
  const parts = []
  const pattern = /```([a-zA-Z0-9_+-]*)[ \t]*\r?\n([\s\S]*?)```/g
  let last = 0
  let match = pattern.exec(source)
  while (match) {
    if (match.index > last) parts.push({ type: 'text', text: source.slice(last, match.index) })
    parts.push({ type: 'code', language: (match[1] || '').toLowerCase(), code: match[2] })
    last = match.index + match[0].length
    match = pattern.exec(source)
  }
  if (last < source.length) parts.push({ type: 'text', text: source.slice(last) })
  return parts
}

const renderMessage = (message) => {
  const bubble = create('div', `chatMessage ${message.role}`)
  if (message.id) bubble.dataset.messageId = message.id
  const header = create('div', 'chatMessageHeader')
  if (message.role === 'assistant') {
    const provider = chatModule.getProvider(message.provider)
    header.appendChild(create('span', 'chatBadge', provider ? provider.name : message.provider))
    if (message.model) header.appendChild(create('span', 'chatModel', message.model))
  }
  const content = typeof message.content === 'string' ? message.content : (message.text || '')
  const tokenCount = estimateTokens(content)
  if (tokenCount) header.appendChild(create('span', 'chatTokens', `~${tokenCount} tokens`))
  bubble.appendChild(header)

  const body = create('div', 'chatMessageBody')
  const parts = splitParts(content)
  if (!parts.length) {
    body.textContent = content || (message.role === 'assistant' ? 'The provider returned an empty answer.' : '')
  }
  parts.forEach((part) => {
    if (part.type === 'text') {
      if (part.text.trim()) {
        const waitingText = part.text.trim().indexOf('Waiting for ') === 0 ? 'chatText chatWaiting' : 'chatText'
        body.appendChild(create('div', waitingText, part.text.trim()))
      }
      return
    }
    const pre = create('pre', 'chatCode')
    pre.appendChild(create('code', undefined, part.code))
    body.appendChild(pre)

    const actions = create('div', 'chatCodeActions')
    actions.appendChild(button('Apply', 'chatSmallButton', () => {
      chatModule.applyCode(part.code, 'before AI', context, { force: true, render: false })
    }))
    actions.appendChild(button('Apply + Render', 'chatSmallButton', () => {
      chatModule.applyCode(part.code, 'before AI', context, { force: true, render: true })
    }))
    actions.appendChild(button('Diff', 'chatSmallButton', () => {
      const diff = create('div', 'diffContainer')
      body.appendChild(diff)
      renderDiff(context.getCode(), part.code, diff)
    }))
    actions.appendChild(button('Copy', 'chatSmallButton', async () => {
      try {
        await navigator.clipboard.writeText(part.code)
        showToast('Copied', 'success')
      } catch (e) {
        showToast('The clipboard is not available', 'error')
      }
    }))
    body.appendChild(actions)
  })
  bubble.appendChild(body)

  const waiting = content.indexOf('Waiting for ') === 0
  if (message.role === 'assistant' && content.trim() && !waiting) {
    const actions = create('div', 'chatMessageActions')
    actions.appendChild(button('Copy', 'chatSmallButton', async () => {
      try {
        await navigator.clipboard.writeText(content)
        showToast('Copied', 'success')
      } catch (e) {
        showToast('The clipboard is not available', 'error')
      }
    }))
    actions.appendChild(button('Retry', 'chatSmallButton', () => {
      const previous = chatModule.getHistory(context.getProjectId()).slice(0, -1).reverse().find((item) => item.role === 'user')
      if (previous) send(previous.content)
    }))
    bubble.appendChild(actions)
  }

  return bubble
}

const renderSessionTokens = () => {
  const history = chatModule.getHistory(context.getProjectId())
  const total = history.reduce((sum, message) => sum + estimateTokens(message.content), 0)
  const element = view.querySelector('#chatSessionTokens')
  if (element) element.textContent = total ? `~${total} tokens` : ''
}

const renderHistory = () => {
  messagesElement.innerHTML = ''
  const history = chatModule.getHistory(context.getProjectId())
  if (!history.length) {
    const empty = create('div', 'aiPlaceholder')
    empty.textContent = 'Ask for a design, upload a photo of an object, or type / for the commands.'
    messagesElement.appendChild(empty)
    return
  }
  history.forEach((message) => {
    messagesElement.appendChild(renderMessage(message))
  })
  messagesElement.scrollTop = messagesElement.scrollHeight
  renderSessionTokens()
}

/* --- the context, used by the chat module --- */

const context = {
  getCode: () => editorApi.getCode(),

  setCode: async (code) => {
    editorApi.setCode(code)
  },

  getFiles: () => editorApi.getFiles(),

  setFiles: async (files) => {
    editorApi.setFiles(files)
    if (files && files.length > 1) {
      context.showInfo(`Applied ${files.length} files: ${files.map((file) => file.path).join(', ')}`)
    }
  },

  // a screenshot of the current render, for the automatic vision review.
  // The render lands in a worker, so give it a moment first.
  takeScreenshot: async () => {
    await new Promise((resolve) => setTimeout(resolve, 700))
    const { takeScreenshot } = require('./screenshot')
    return takeScreenshot()
  },

  getParamValues: () => {
    const state = currentState()
    return state && state.design ? state.design.parameterValues || {} : {}
  },

  getParamDefinitions: () => {
    const state = currentState()
    return state && state.design ? state.design.parameterDefinitions || [] : []
  },

  getLastError: () => {
    const state = currentState()
    if (state && state.status && state.status.error) return state.status.error.message || ''
    return ''
  },

  getProjectId: () => projects.getCurrentId(),

  addAssistant: (message) => {
    const entry = chatModule.addMessage(context.getProjectId(), Object.assign({ role: 'assistant' }, message))
    renderHistory()
    return entry
  },

  updateAssistant: (id, text) => {
    const value = text === undefined || text === null ? '' : String(text)
    const message = chatModule.updateMessage(context.getProjectId(), id, { content: value })
    if (!message) return
    const bubble = messagesElement.querySelector(`[data-message-id='${id}']`)
    if (bubble) {
      const replacement = renderMessage(message)
      bubble.parentNode.replaceChild(replacement, bubble)
    }
  },

  getMessageText: (id) => {
    const history = chatModule.getHistory(context.getProjectId())
    const message = history.find((item) => item.id === id)
    return message ? message.content || message.text || '' : ''
  },

  showError: (message, suggestions) => {
    const bubble = create('div', 'chatMessage error')
    bubble.appendChild(create('div', 'chatMessageBody', message))
    if (suggestions && suggestions.length) {
      const list = create('div', 'chatMessageActions')
      suggestions.forEach((suggestion) => {
        list.appendChild(button(`/${suggestion}`, 'chatSmallButton', () => {
          input.value = `/${suggestion} `
          input.focus()
        }))
      })
      bubble.appendChild(list)
    }
    messagesElement.appendChild(bubble)
    messagesElement.scrollTop = messagesElement.scrollHeight
  },

  showInfo: (message) => {
    const bubble = create('div', 'chatMessage info')
    bubble.appendChild(create('div', 'chatMessageBody', message))
    messagesElement.appendChild(bubble)
    messagesElement.scrollTop = messagesElement.scrollHeight
  },

  render: () => studio.render(),

  save: () => studio.save(),

  setQuality: (value) => {
    commands.send({ type: 'setQuality', data: value })
  },

  setParam: (name, value) => {
    const values = Object.assign({}, context.getParamValues())
    values[name] = isNaN(parseFloat(value)) ? value : parseFloat(value)
    const projectActions = require('../flow/projects')
    projectActions.applyParamValuesToControls(values)
  },

  showDiff: (oldCode, newCode) => {
    const diff = create('div', 'diffContainer')
    renderDiff(oldCode, newCode, diff)
    messagesElement.appendChild(diff)
    messagesElement.scrollTop = messagesElement.scrollHeight
  },

  showApplyButton: (code, label) => {
    const bubble = create('div', 'chatMessage info')
    bubble.appendChild(create('div', 'chatMessageBody', 'The code is ready to apply.'))
    const actions = create('div', 'chatMessageActions')
    actions.appendChild(button('Apply', 'chatSmallButton', () => {
      chatModule.applyCode(code, label || 'before AI', context, { force: true, render: false })
    }))
    actions.appendChild(button('Apply + Render', 'chatSmallButton', () => {
      chatModule.applyCode(code, label || 'before AI', context, { force: true, render: true })
    }))
    bubble.appendChild(actions)
    messagesElement.appendChild(bubble)
    messagesElement.scrollTop = messagesElement.scrollHeight
  },

  showModelList: (providers, callback) => {
    const bubble = create('div', 'chatMessage info')
    bubble.appendChild(create('div', 'chatMessageBody', 'The default target of the chat:'))
    const actions = create('div', 'chatMessageActions')
    providers.forEach((provider) => {
      actions.appendChild(button(provider.name, 'chatSmallButton', () => {
        callback(provider.id)
        bubble.remove()
      }))
    })
    const pipelineId = 'pipeline'
    actions.appendChild(button('the pipeline', 'chatSmallButton', () => {
      callback(pipelineId)
      bubble.remove()
    }))
    bubble.appendChild(actions)
    messagesElement.appendChild(bubble)
    messagesElement.scrollTop = messagesElement.scrollHeight
  },

  askModel: (models, callback) => {
    const bubble = create('div', 'chatMessage info')
    bubble.appendChild(create('div', 'chatMessageBody', 'Which model do you mean?'))
    const actions = create('div', 'chatMessageActions')
    models.slice(0, 12).forEach((model) => {
      actions.appendChild(button(model.id, 'chatSmallButton', () => callback(model.id)))
    })
    bubble.appendChild(actions)
    messagesElement.appendChild(bubble)
  },

  showParallelResults: (results) => {
    results.forEach((result) => {
      const bubble = create('div', 'chatMessage assistant')
      const header = create('div', 'chatMessageHeader')
      header.appendChild(create('span', 'chatBadge', result.provider))
      bubble.appendChild(header)
      bubble.appendChild(create('div', 'chatMessageBody', result.answer || result.error || ''))
      messagesElement.appendChild(bubble)
    })
  },

  getImages: () => images,

  getSignal: () => (controller ? controller.signal : undefined),

  stop: () => {
    if (!controller) return
    controller.abort()
    controller = undefined
    context.setBusy(false)
  },

  setBusy: (busy) => {
    view.querySelector('#chatSendBtn').textContent = busy ? 'Stop' : 'Send'
    view.classList.toggle('busy', !!busy)
  },

  reloadChat: () => renderHistory()
}

/* --- the input --- */

const send = async (text) => {
  // the button is a stop button while a request is running
  if (controller) {
    controller.abort()
    controller = undefined
    context.setBusy(false)
    return
  }

  const message = text === undefined ? input.value.trim() : text
  if (!message) return

  chatModule.addMessage(context.getProjectId(), { role: 'user', content: message })
  renderHistory()

  input.value = ''
  input.style.height = 'auto'
  chipsElement.hidden = true

  controller = new AbortController()
  try {
    await chatModule.run(message, context)
  } finally {
    controller = undefined
    context.setBusy(false)
    images = []
    renderAttachments()
  }
}

const renderChips = () => {
  const value = input.value
  // the chip row appears when a command is being typed
  const match = /(?:^|\s)\/([a-zA-Z0-9_.-]*)$/.exec(value)
  if (!match) {
    chipsElement.hidden = true
    return
  }
  const query = match[1].toLowerCase()
  const start = value.length - match[1].length - 1
  const names = Object.keys(chatModule.getAliases()).concat(COMMANDS)
  const matches = names.filter((name) => name.indexOf(query) === 0).slice(0, 10)
  chipsElement.innerHTML = ''
  if (!matches.length) {
    chipsElement.hidden = true
    return
  }
  matches.forEach((name) => {
    chipsElement.appendChild(button(`/${name}`, 'chatChip', () => {
      input.value = `${value.slice(0, start)}/${name}${value.slice(value.length)}`
      input.focus()
      renderChips()
    }))
  })
  chipsElement.hidden = false
}

const renderAttachments = () => {
  attachmentsElement.innerHTML = ''
  images.forEach((image, index) => {
    const item = create('div', 'chatAttachment')
    const preview = create('img')
    preview.src = image.dataUrl
    preview.alt = 'attachment'
    item.appendChild(preview)
    item.appendChild(button('x', 'chatSmallButton', () => {
      images.splice(index, 1)
      renderAttachments()
    }))
    attachmentsElement.appendChild(item)
  })
}

view.querySelector('#chatSendBtn').onclick = () => send()

view.querySelector('#chatPromptsBtn').onclick = () => {
  const { openPromptLibrary } = require('./promptLibrary')
  openPromptLibrary({ onInsert: (text) => setInput(text) })
}

view.querySelector('#chatClearBtn').onclick = () => {
  chatModule.clearHistory(context.getProjectId())
  renderHistory()
}

view.querySelector('#chatAttachBtn').onclick = () => {
  const picker = document.createElement('input')
  picker.type = 'file'
  picker.accept = 'image/*'
  picker.multiple = true
  picker.onchange = async () => {
    if (!picker.files) return
    for (let index = 0; index < picker.files.length; index++) {
      try {
        const compressed = await compressImage(picker.files[index])
        images.push(compressed)
      } catch (e) {
        showToast(`Unable to read the image: ${e.message}`, 'error')
      }
    }
    renderAttachments()
  }
  picker.click()
}

input.addEventListener('input', () => {
  input.style.height = 'auto'
  input.style.height = `${Math.min(input.scrollHeight, 140)}px`
  renderChips()
})

input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    send()
  }
})

const render = () => {
  renderHistory()
  renderAttachments()
}

/*
 * Ask the AI to fix the last error.
 */
const askAiToFix = async () => {
  await chatModule.executeCommand('fix', '', context)
}

/*
 * Put a text in the input, without sending it.
 */
const setInput = (text) => {
  input.value = text === undefined ? '' : String(text)
  input.focus()
  renderChips()
}

/*
 * Attach an image to the next request (a screenshot of the viewer).
 */
const addImage = (image) => {
  images.push(image)
  renderAttachments()
}

module.exports = { view, render, send, context, addImage, setInput, askAiToFix }
