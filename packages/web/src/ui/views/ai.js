const html = require('nanohtml')

const aiSettings = require('../../ai/settings')
const aiModels = require('../../ai/models')
const aiClient = require('../../ai/client')
const { showToast } = require('./toast')
const commands = require('../../utils/commands')

/*
 * The AI panel : chat, providers and settings.
 * The panel lives outside of the morphed application tree, as it has its own
 * state (keys, models, ...).
 */

const element = html`
<section class='aiPanel' id='ai' aria-hidden='true'>
  <div class='aiTabs' role='tablist'>
    <button type='button' class='aiTab active' data-tab='chat' role='tab'>Chat</button>
    <button type='button' class='aiTab' data-tab='providers' role='tab'>Providers</button>
    <button type='button' class='aiTab' data-tab='settings' role='tab'>Settings</button>
  </div>
  <div class='aiContent' id='aiContent'></div>
</section>`

const content = element.querySelector('#aiContent')

const create = (tag, className, text) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const labelled = (label, control) => {
  const row = create('div', 'aiRow')
  const labelElement = create('label', 'aiLabel', label)
  labelElement.htmlFor = control.id || ''
  row.appendChild(labelElement)
  row.appendChild(control)
  return row
}

const button = (label, className, onClick) => {
  const element = document.createElement('button')
  element.type = 'button'
  element.textContent = label
  if (className) element.className = className
  element.onclick = onClick
  return element
}

let activeTab = 'chat'

const renderChat = () => {
  content.innerHTML = ''
  const chat = require('./chat')
  content.appendChild(chat.view)
  chat.render()
}

const providerCard = (provider) => {
  const card = create('div', 'providerCard')

  const header = create('div', 'providerHeader')
  header.appendChild(create('span', 'providerName', provider.name))
  const enable = create('input')
  enable.type = 'checkbox'
  enable.id = `providerEnabled-${provider.id}`
  enable.checked = provider.enabled
  enable.onchange = () => {
    aiSettings.setProviderSettings(provider.id, { enabled: enable.checked })
  }
  header.appendChild(enable)
  card.appendChild(header)

  // the API key
  const keyInput = create('input', 'aiInput')
  keyInput.type = 'password'
  keyInput.id = `providerKey-${provider.id}`
  keyInput.placeholder = 'API key'
  keyInput.value = aiSettings.getApiKey(provider.id)
  keyInput.autocomplete = 'off'
  keyInput.onchange = () => {
    aiSettings.setApiKey(provider.id, keyInput.value.trim())
    showToast('Key saved in this browser', 'success')
  }
  const keyRow = create('div', 'aiInline')
  keyRow.appendChild(keyInput)
  keyRow.appendChild(button('show', 'aiSmallButton', () => {
    keyInput.type = keyInput.type === 'password' ? 'text' : 'password'
  }))
  keyRow.appendChild(button('paste', 'aiSmallButton', async () => {
    try {
      const text = await navigator.clipboard.readText()
      keyInput.value = text.trim()
      aiSettings.setApiKey(provider.id, keyInput.value)
      showToast('Key pasted', 'success')
    } catch (e) {
      showToast('The clipboard is not available', 'error')
    }
  }))
  card.appendChild(labelled('API key', keyRow))

  // the default model
  const modelInput = create('input', 'aiInput')
  modelInput.type = 'text'
  modelInput.id = `providerModel-${provider.id}`
  modelInput.placeholder = 'model id'
  modelInput.value = provider.defaultModel || ''
  modelInput.onchange = () => {
    aiSettings.setProviderSettings(provider.id, { defaultModel: modelInput.value.trim() })
  }
  const modelRow = create('div', 'aiInline')
  modelRow.appendChild(modelInput)
  modelRow.appendChild(button('models', 'aiSmallButton', async () => {
    const status = create('span', 'aiStatus', 'loading models...')
    card.appendChild(status)
    try {
      const list = await aiModels.getModels(provider, aiSettings.getApiKey(provider.id), { force: true })
      status.textContent = `${list.length} models`
      showModelList(card, provider, list, modelInput)
    } catch (e) {
      status.textContent = `error: ${e.message}`
    }
  }))
  card.appendChild(labelled('Default model', modelRow))

  // the aliases
  const aliasInput = create('input', 'aiInput')
  aliasInput.type = 'text'
  aliasInput.id = `providerAliases-${provider.id}`
  aliasInput.value = (provider.aliases || []).join(', ')
  aliasInput.onchange = () => {
    const aliases = aliasInput.value.split(',').map((alias) => alias.trim()).filter((alias) => alias)
    aiSettings.setProviderSettings(provider.id, { aliases })
  }
  card.appendChild(labelled('Aliases', aliasInput))

  // the proxy
  const proxySelect = create('select', 'aiInput')
  ;['never', 'auto', 'always'].forEach((mode) => {
    const option = document.createElement('option')
    option.value = mode
    option.textContent = mode
    if (provider.proxy === mode) option.selected = true
    proxySelect.appendChild(option)
  })
  proxySelect.onchange = () => {
    aiSettings.setProviderSettings(provider.id, { proxy: proxySelect.value })
  }
  card.appendChild(labelled('Proxy', proxySelect))

  // test the connection
  const status = create('div', 'aiStatus', provider.lastTest ? `last test: ${provider.lastTest}` : '')
  const testRow = create('div', 'aiInline')
  testRow.appendChild(button('Test connection', 'aiSmallButton', async () => {
    status.textContent = 'testing...'
    try {
      await aiClient.testConnection(provider, aiSettings.getApiKey(provider.id))
      aiSettings.setProviderSettings(provider.id, { lastTest: `ok ${new Date().toLocaleTimeString()}` })
      status.textContent = 'the connection works'
    } catch (e) {
      aiSettings.setProviderSettings(provider.id, { lastTest: `failed ${new Date().toLocaleTimeString()}` })
      status.textContent = `failed: ${e.message}`
    }
  }))
  if (provider.keyUrl) {
    const link = create('a', 'aiLink', 'get a key')
    link.href = provider.keyUrl
    link.target = '_blank'
    link.rel = 'noreferrer'
    testRow.appendChild(link)
  }
  card.appendChild(testRow)
  card.appendChild(status)

  return card
}

const showModelList = (card, provider, models, modelInput) => {
  let list = card.querySelector('.modelList')
  if (list) list.remove()
  list = create('div', 'modelList')

  const search = create('input', 'aiInput')
  search.type = 'search'
  search.placeholder = 'search models'
  list.appendChild(search)

  const results = create('div', 'modelResults')
  list.appendChild(results)

  const renderResults = (query) => {
    results.innerHTML = ''
    aiModels.searchModels(models, query).slice(0, 100).forEach((model) => {
      const item = create('button', 'modelItem')
      item.type = 'button'
      item.textContent = model.id
      if (model.free) item.appendChild(create('span', 'modelBadge free', 'FREE'))
      if (model.vision) item.appendChild(create('span', 'modelBadge vision', 'VISION'))
      if (model.context) item.appendChild(create('span', 'modelBadge', `${model.context}`))
      item.onclick = () => {
        modelInput.value = model.id
        aiSettings.setProviderSettings(provider.id, { defaultModel: model.id })
        showToast(`Model ${model.id} selected`, 'success')
      }
      results.appendChild(item)
    })
  }
  search.oninput = () => renderResults(search.value)
  renderResults('')

  card.appendChild(list)
}

const renderProviders = () => {
  content.innerHTML = ''

  const notice = create('div', 'aiNotice')
  notice.textContent = 'Keys stay in your browser. With the proxy enabled, requests pass through your own Vercel function without being stored.'
  content.appendChild(notice)

  const actions = create('div', 'aiActions')
  actions.appendChild(button('Import providers', 'aiSmallButton', () => {
    const input = create('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.onchange = async () => {
      if (!input.files || !input.files.length) return
      const text = await input.files[0].text()
      const result = aiSettings.importProviders(text)
      if (result.error) showToast(`Invalid file: ${result.error}`, 'error')
      else {
        showToast('Providers imported', 'success')
        renderProviders()
      }
    }
    input.click()
  }))
  actions.appendChild(button('Export providers', 'aiSmallButton', () => {
    const { saveAs } = require('file-saver')
    saveAs(new Blob([aiSettings.exportProviders()], { type: 'application/json' }), 'jscad-providers.json')
  }))
  content.appendChild(actions)

  aiSettings.getProviders().forEach((provider) => {
    content.appendChild(providerCard(provider))
  })

  content.appendChild(customProviderForm())
}

const customProviderForm = () => {
  const form = create('div', 'providerCard')
  form.appendChild(create('div', 'providerHeader', 'Add a custom provider'))

  const name = create('input', 'aiInput')
  name.type = 'text'
  name.placeholder = 'name'
  form.appendChild(labelled('Name', name))

  const baseUrl = create('input', 'aiInput')
  baseUrl.type = 'text'
  baseUrl.placeholder = 'https://example.com/v1'
  form.appendChild(labelled('Base URL', baseUrl))

  const adapter = create('select', 'aiInput')
  ;['openai-compatible', 'anthropic', 'gemini'].forEach((name) => {
    const option = document.createElement('option')
    option.value = name
    option.textContent = name
    adapter.appendChild(option)
  })
  form.appendChild(labelled('Adapter', adapter))

  const key = create('input', 'aiInput')
  key.type = 'password'
  key.placeholder = 'API key (optional)'
  form.appendChild(labelled('API key', key))

  const model = create('input', 'aiInput')
  model.type = 'text'
  model.placeholder = 'model id'
  form.appendChild(labelled('Model', model))

  const headers = create('input', 'aiInput')
  headers.type = 'text'
  headers.placeholder = 'X-Custom: value, X-Other: value'
  form.appendChild(labelled('Extra headers', headers))

  form.appendChild(button('Add provider', 'aiSmallButton', () => {
    if (!name.value || !baseUrl.value) {
      showToast('A name and a base URL are required', 'error')
      return
    }
    const id = `custom-${Date.now()}`
    const extraHeaders = {}
    headers.value.split(',').forEach((entry) => {
      const index = entry.indexOf(':')
      if (index > 0) extraHeaders[entry.slice(0, index).trim()] = entry.slice(index + 1).trim()
    })
    aiSettings.addCustomProvider({
      id,
      name: name.value.trim(),
      adapter: adapter.value,
      baseUrl: baseUrl.value.trim(),
      keyUrl: '',
      free: 'custom',
      vision: false,
      proxy: 'auto',
      aliases: [name.value.trim().toLowerCase()]
    })
    aiSettings.setProviderSettings(id, { defaultModel: model.value.trim(), headers: extraHeaders })
    if (key.value) aiSettings.setApiKey(id, key.value.trim())
    showToast('Provider added', 'success')
    renderProviders()
  }))

  return form
}

const renderSettings = () => {
  content.innerHTML = ''
  const settings = aiSettings.getSettings()
  const ai = settings.ai

  const temperature = create('input', 'aiInput')
  temperature.type = 'range'
  temperature.min = '0'
  temperature.max = '1'
  temperature.step = '0.1'
  temperature.value = ai.temperature
  temperature.onchange = () => aiSettings.updateAiSettings({ temperature: parseFloat(temperature.value) })
  content.appendChild(labelled('Temperature', temperature))

  const maxTokens = create('input', 'aiInput')
  maxTokens.type = 'number'
  maxTokens.min = '256'
  maxTokens.max = '32000'
  maxTokens.value = ai.maxTokens
  maxTokens.onchange = () => aiSettings.updateAiSettings({ maxTokens: parseInt(maxTokens.value, 10) })
  content.appendChild(labelled('Max tokens', maxTokens))

  const systemPrompt = create('textarea', 'aiInput aiTextarea')
  systemPrompt.rows = 8
  systemPrompt.value = ai.systemPrompt || ''
  systemPrompt.onchange = () => aiSettings.updateAiSettings({ systemPrompt: systemPrompt.value })
  content.appendChild(labelled('System prompt', systemPrompt))

  const toggle = (label, key) => {
    const input = create('input')
    input.type = 'checkbox'
    input.id = `aiSetting-${key}`
    input.checked = !!ai[key]
    input.onchange = () => aiSettings.updateAiSettings({ [key]: input.checked })
    return labelled(label, input)
  }
  content.appendChild(toggle('Include the current code', 'includeCode'))
  content.appendChild(toggle('Auto fix errors', 'autoFix'))
  content.appendChild(toggle('Auto apply the answer', 'autoApply'))
  content.appendChild(toggle('Stream the answer', 'stream'))
  content.appendChild(toggle('Remember the keys', 'rememberKeys'))
  content.appendChild(toggle('Always use the proxy', 'alwaysUseProxy'))
  content.appendChild(toggle('Split the work across my API keys', 'multiKey'))
  content.appendChild(toggle('Vision review of the render (automatic)', 'autoVisionReview'))
  content.appendChild(toggle('Allow multi-file answers', 'multiFile'))

  const providers = aiSettings.getProviders().filter((provider) => provider.enabled)
  const target = create('select', 'aiInput')
  const pipelineOption = document.createElement('option')
  pipelineOption.value = 'pipeline'
  pipelineOption.textContent = 'the role pipeline'
  if (ai.defaultTarget === 'pipeline') pipelineOption.selected = true
  target.appendChild(pipelineOption)
  providers.forEach((provider) => {
    const option = document.createElement('option')
    option.value = provider.id
    option.textContent = provider.name
    if (ai.defaultTarget === provider.id) option.selected = true
    target.appendChild(option)
  })
  target.onchange = () => aiSettings.updateAiSettings({ defaultTarget: target.value })
  content.appendChild(labelled('Default target', target))

  content.appendChild(create('div', 'aiSubtitle', 'Roles'))
  const roles = ['analyst', 'planner', 'coder', 'fixer']
  roles.forEach((role) => {
    const select = create('select', 'aiInput')
    providers.forEach((provider) => {
      const option = document.createElement('option')
      option.value = provider.id
      option.textContent = provider.name
      const current = ai.roles && ai.roles[role] ? ai.roles[role].provider : ''
      if (current === provider.id) option.selected = true
      select.appendChild(option)
    })
    const row = labelled(role, select)
    select.onchange = () => {
      const updated = Object.assign({}, aiSettings.getSettings().ai.roles)
      updated[role] = Object.assign({}, updated[role], { provider: select.value })
      aiSettings.updateAiSettings({ roles: updated })
    }
    content.appendChild(row)
  })

  content.appendChild(create('div', 'aiSubtitle', 'Favorites (used by /all)'))
  providers.forEach((provider) => {
    const input = create('input')
    input.type = 'checkbox'
    input.checked = (ai.favorites || []).indexOf(provider.id) > -1
    input.onchange = () => {
      const current = aiSettings.getSettings().ai.favorites || []
      const favorites = input.checked
        ? current.concat([provider.id])
        : current.filter((id) => id !== provider.id)
      aiSettings.updateAiSettings({ favorites })
    }
    content.appendChild(labelled(provider.name, input))
  })

  const actions = create('div', 'aiActions')
  actions.appendChild(button('Clear all keys', 'aiSmallButton danger', () => {
    aiSettings.clearAllKeys()
    showToast('All keys were removed', 'success')
    renderProviders()
  }))
  content.appendChild(actions)
}

const render = () => {
  if (activeTab === 'providers') renderProviders()
  else if (activeTab === 'settings') renderSettings()
  else renderChat()
}

const selectTab = (tab) => {
  activeTab = tab
  const tabs = element.querySelectorAll('.aiTab')
  Array.from(tabs).forEach((item) => {
    item.classList.toggle('active', item.dataset.tab === tab)
  })
  render()
}

const open = () => {
  element.classList.add('open')
  element.setAttribute('aria-hidden', 'false')
  render()
}

const close = () => {
  element.classList.remove('open')
  element.setAttribute('aria-hidden', 'true')
}

element.querySelectorAll('.aiTab').forEach((tab) => {
  tab.onclick = () => selectTab(tab.dataset.tab)
})

if (typeof document !== 'undefined' && !document.body.contains(element)) {
  document.body.appendChild(element)
}

// open and close the panel with the other panels
commands.stream
  .filter((command) => command.type === 'panel')
  .forEach((command) => {
    if (command.data === 'ai') open()
    else close()
  })

module.exports = { element, open, close, render, selectTab }
