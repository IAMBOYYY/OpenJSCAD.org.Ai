const { parse, resolveModel, help } = require('./commands')
const { lastCodeBlock, scriptBlocks, extractLastCode, extractCodeFiles } = require('./codeBlock')
const { findNamedFunction, spliceFunction, findFunction, extractFunctionNames } = require('./splice')
const { prepareApply, prepareApplyFiles } = require('./apply')
const { normalizeFiles, pickMainFile } = require('./files')
const visionReview = require('./vision')
const aiModels = require('./models')
const { runPipeline } = require('./pipeline')
const aiSettings = require('./settings')
const aiClient = require('./client')
const prompts = require('./prompts')
const projects = require('../storage/projects')

/*
 * The chat of the AI tab : the history, the commands and the requests to
 * the providers.
 */

const histories = {}
const undoStacks = {}
const redoStacks = {}

const projectKey = (projectId) => projectId || 'default'

/* --- the history --- */

const HISTORY_KEY = 'jscad-studio:chat'
const MAX_MESSAGES = 50

const storage = () => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined
  } catch (e) {
    return undefined
  }
}

/*
 * The history of a project : it is kept in memory and saved in the local
 * storage, so that it survives a reload.
 */
const getHistory = (projectId) => {
  const key = projectKey(projectId)
  if (histories[key]) return histories[key]
  let stored = []
  const local = storage()
  if (local) {
    try {
      const raw = local.getItem(`${HISTORY_KEY}:${key}`)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) stored = parsed
      }
    } catch (e) {
      stored = []
    }
  }
  histories[key] = stored
  return histories[key]
}

const saveHistory = (projectId) => {
  const key = projectKey(projectId)
  const local = storage()
  if (!local) return false
  try {
    const list = (histories[key] || []).slice(-MAX_MESSAGES)
    local.setItem(`${HISTORY_KEY}:${key}`, JSON.stringify(list))
    return true
  } catch (e) {
    return false
  }
}

const addMessage = (projectId, message) => {
  const key = projectKey(projectId)
  if (!histories[key]) histories[key] = []
  const entry = Object.assign({ id: `message-${Date.now()}-${Math.floor(Math.random() * 1000)}`, createdAt: new Date().toISOString() }, message)
  // the displayed and persisted field is `content` (some callers pass `text`)
  if (entry.content === undefined && entry.text !== undefined) entry.content = entry.text
  if (entry.text === undefined && entry.content !== undefined) entry.text = entry.content
  histories[key].push(entry)
  if (histories[key].length > MAX_MESSAGES) histories[key].shift()
  saveHistory(key)
  return entry
}

const updateMessage = (projectId, id, changes) => {
  const list = histories[projectKey(projectId)] || []
  const entry = list.find((message) => message.id === id)
  if (!entry) return undefined
  const patch = Object.assign({}, changes)
  if (patch.text !== undefined && patch.content === undefined) patch.content = patch.text
  Object.assign(entry, patch)
  if (Object.keys(patch).length) saveHistory(projectId)
  return entry
}

const waitingText = (provider) => `Waiting for ${provider ? provider.name : 'the provider'}`

const emptyAnswerText = (provider) => `${provider ? provider.name : 'The provider'} returned an empty answer. Try again, or choose another model.`

/*
 * Does the user ask to empty the Code tab ?
 * ("delete all code", "clear the editor", "start from scratch", ...)
 * "remove all the wheels" is not matched : the words above must be
 * followed (within a few words) by the code itself.
 */
const isDeleteCodeRequest = (text) => {
  const value = String(text || '').toLowerCase()
  if (/\b(delete|remove|clear|erase)\s+(all\s+(of\s+)?)?(the\s+)?(old\s+|current\s+|existing\s+)?(code|script|editor|file|everything)\b/.test(value)) return true
  if (/\bstart\s+(from scratch|fresh|over|again|empty|blank)\b/.test(value)) return true
  if (/\b(empty|blank)\s+(the\s+)?(code|script|editor|file)\b/.test(value)) return true
  return false
}

/*
 * Does the user ask the assistant to make something (an imperative),
 * as opposed to asking a question about it ?
 */
const isCreateRequest = (text) => {
  const value = String(text || '').toLowerCase().trim()
  if (!value || value.indexOf('?') > -1) return false
  if (/^(how|what|why|when|where|which|explain)\b/.test(value)) return false
  return /\b(make|create|build|generate|design|draw|write|add|give|show|want|need)\b/.test(value)
}

/*
 * Does the message look like a question ?
 * ("how do I delete all code?" must not delete anything)
 */
const isQuestionRequest = (text) => {
  const value = String(text || '').toLowerCase().trim()
  if (!value) return false
  if (value.indexOf('?') > -1) return true
  return /^(how|what|why|when|where|which|can|could|should|is|do|does)\b/.test(value)
}

/*
 * Empty the editor, keeping a way back : an undo entry and a version.
 */
const clearAllCode = async (context, projectId, label) => {
  const currentCode = context.getCode() || ''
  if (currentCode) {
    pushUndo(projectId, currentCode)
    try {
      await projects.pushVersion(projectId, label || 'before AI: delete all code', currentCode)
    } catch (e) {
      // the version history is best effort, the undo stack is enough
    }
  }
  if (typeof context.setCode === 'function') await context.setCode('')
  return currentCode
}

const CONTINUE_PROMPT = 'Continue exactly where you stopped. Output only the continuation, with no explanation, and close the code block if one is open.'

const isUnclosedFence = (text) => ((String(text || '').match(/```/g) || []).length % 2) === 1

/*
 * Ask the model to continue an answer that was cut in the middle (the
 * token budget exhausted by its reasoning, or a stream interrupted).
 * Returns the completed text, or the original one if the continuation
 * itself fails.
 */
const continueAnswer = async (options) => {
  const { provider, model, messages, system, text, onToken, signal } = options
  let streamedMore = ''
  try {
    const result = await sendToProvider({
      provider,
      model,
      system,
      messages: (messages || []).concat([
        { role: 'assistant', content: text },
        { role: 'user', content: CONTINUE_PROMPT }
      ]),
      onToken: (token) => {
        streamedMore += token
        if (typeof onToken === 'function') onToken(token)
      },
      signal
    })
    const more = result.text || streamedMore
    if (!more) return text
    const separator = text.endsWith('\n') || more.startsWith('\n') ? '' : '\n'
    return `${text}${separator}${more}`
  } catch (e) {
    return text
  }
}

const clearHistory = (projectId) => {
  const key = projectKey(projectId)
  histories[key] = []
  saveHistory(key)
}

/* --- undo and redo of the AI applies --- */

const pushUndo = (projectId, code) => {
  const key = projectKey(projectId)
  if (!undoStacks[key]) undoStacks[key] = []
  undoStacks[key].push(code)
  if (undoStacks[key].length > 20) undoStacks[key].shift()
  redoStacks[key] = []
}

const popUndo = (projectId) => {
  const key = projectKey(projectId)
  const stack = undoStacks[key] || []
  if (!stack.length) return undefined
  const code = stack.pop()
  if (!redoStacks[key]) redoStacks[key] = []
  redoStacks[key].push(code)
  return code
}

const popRedo = (projectId) => {
  const key = projectKey(projectId)
  const stack = redoStacks[key] || []
  if (!stack.length) return undefined
  const code = stack.pop()
  if (!undoStacks[key]) undoStacks[key] = []
  undoStacks[key].push(code)
  return code
}

/* --- the providers --- */

/*
 * The aliases of all the providers : { alias: providerId }
 */
const getAliases = () => {
  const aliases = {}
  aiSettings.getProviders().forEach((provider) => {
    if (provider.enabled === false) return
    ;(provider.aliases || []).forEach((alias) => {
      aliases[String(alias).toLowerCase()] = provider.id
    })
  })
  return aliases
}

const getProvider = (id) => aiSettings.getProviders().find((provider) => provider.id === id)

/*
 * Send a request to a provider.
 */
const sendToProvider = async (options) => {
  const { provider, model, messages, images, system, onToken, signal } = options
  const settings = aiSettings.getSettings()
  const apiKey = aiSettings.getApiKey(provider.id)
  const result = await aiClient.chat({
    provider,
    apiKey,
    model,
    messages,
    images,
    system,
    temperature: settings.ai.temperature,
    maxTokens: settings.ai.maxTokens,
    stream: settings.ai.stream,
    onToken,
    signal
  })
  return result
}

const MAX_CODE_CHARS = 12000

/*
 * The code which is sent to the model : the whole file when it is small
 * enough, an outline of the functions when it is too long.
 */
const buildCodeContext = (code, message) => {
  const source = typeof code === 'string' ? code : ''
  if (!source) return ''
  if (source.length <= MAX_CODE_CHARS) return source

  const names = extractFunctionNames(source)
  const text = String(message || '')
  const relevant = names.filter((name) => new RegExp(`\\b${name}\\b`).test(text))

  const parts = []
  parts.push(`The file is too long (${source.length} characters), here is its outline:`)
  parts.push(names.map((name) => `- ${name}`).join('\n'))

  relevant.forEach((name) => {
    const found = findFunction(source, name)
    if (found) parts.push(`\n${found.declaration}`)
  })

  if (!relevant.length) {
    parts.push(`\nThe beginning of the file:\n${source.slice(0, 4000)}`)
  }

  return parts.join('\n')
}

/*
 * The messages which are sent to the model : the history, the code and the
 * parameters of the current design.
 */
const buildMessages = (history, text, context) => {
  const messages = []
  const list = history.slice(-8)
  // the last message of the user is added by the interface : do not repeat it
  if (list.length && list[list.length - 1].role === 'user' && list[list.length - 1].content === text) {
    list.pop()
  }
  list.forEach((message) => {
    if (message.role !== 'user' && message.role !== 'assistant') return
    if (!message.content) return
    messages.push({ role: message.role, content: message.content })
  })

  const settings = aiSettings.getSettings()
  if (settings.ai.includeCode) {
    const files = (context && typeof context.getFiles === 'function') ? normalizeFiles(context.getFiles() || []) : []
    if (files.length > 1) {
      // a multi-file project : every file, with its // file: marker, so
      // the model can return the same split (or change it)
      const dump = files.map((file) => `// file: ${file.path}\n${file.code}`).join('\n\n')
      messages.push({
        role: 'user',
        content: `This is the current project (several files):\n\`\`\`js\n${dump}\n\`\`\``
      })
    } else {
      const code = buildCodeContext(context.getCode(), text)
      if (code) {
        messages.push({
          role: 'user',
          content: `This is the current JSCAD script:\n\`\`\`js\n${code}\n\`\`\``
        })
      }
    }
  }

  const definitions = typeof context.getParamDefinitions === 'function' ? context.getParamDefinitions() : []
  if (definitions && definitions.length) {
    messages.push({
      role: 'user',
      content: `The parameter definitions: ${JSON.stringify(definitions)}`
    })
  }

  const parameters = context.getParamValues()
  if (parameters && Object.keys(parameters).length) {
    messages.push({
      role: 'user',
      content: `The current parameter values are: ${JSON.stringify(parameters)}`
    })
  }

  const lastError = typeof context.getLastError === 'function' ? context.getLastError() : ''
  if (lastError) {
    messages.push({
      role: 'user',
      content: `The last error was: ${lastError}`
    })
  }

  messages.push({ role: 'user', content: text })
  return messages
}

/*
 * The model of a provider : the one of the user, or the default one.
 * A request is never sent without a model : when nothing is set, the first
 * model of the provider is used.
 */
const resolveProviderModel = async (provider, model) => {
  if (!model) {
    const fallback = provider.defaultModel || ''
    if (fallback) return { model: fallback, ambiguous: false, matches: [] }
    const list = await require('./models').getModels(provider, aiSettings.getApiKey(provider.id)).catch(() => [])
    return { model: list.length ? list[0].id : '', ambiguous: false, matches: [] }
  }
  const models = await require('./models').getModels(provider, aiSettings.getApiKey(provider.id)).catch(() => [])
  const resolved = resolveModel(model, models)
  if (resolved.exact) return { model: resolved.exact.id, ambiguous: false, matches: [resolved.exact] }
  if (resolved.ambiguous) return { model: '', ambiguous: true, matches: resolved.matches }
  return { model, ambiguous: false, matches: [] }
}

/*
 * Apply the code of an answer.
 *
 * options: { force, render } - force applies the code even when the auto
 * apply is off, render asks for a render of the new design.
 */
const applyCode = async (code, label, context, options) => {
  const opts = options || {}
  const projectId = context.getProjectId()
  const currentCode = context.getCode()
  const settings = aiSettings.getSettings()

  const prepared = await prepareApply({
    code,
    currentCode,
    autoFix: settings.ai.autoFix,
    fix: async (broken, error) => {
      const fixer = settings.ai.roles.fixer
      // by default the provider that wrote the code fixes it : the fixer
      // role of the settings often has no key at all (and would just fail)
      const provider = (opts.fixProvider && opts.fixProvider.id ? opts.fixProvider : undefined) || getProvider(fixer.provider)
      if (!provider) return undefined
      try {
        const result = await sendToProvider({
          provider,
          model: opts.fixModel || fixer.model || provider.defaultModel,
          system: prompts.FIXER_SYSTEM_PROMPT,
          messages: [
            { role: 'user', content: `The script fails with: ${error}\n\n\`\`\`js\n${broken}\n\`\`\`` }
          ]
        })
        const block = extractLastCode(result.text)
        return block ? block.code : undefined
      } catch (e) {
        return undefined
      }
    }
  })

  if (!prepared.ok) {
    if (typeof opts.onError === 'function') opts.onError(prepared.error)
    if (!opts.silentError) context.showError(`The code does not run: ${prepared.error}`)
    return false
  }

  const finalCode = prepared.code
  context.showDiff(currentCode, finalCode)

  if (!settings.ai.autoApply && !opts.force) {
    context.showApplyButton(finalCode, label)
    return true
  }

  // a snapshot, before the code is replaced
  await projects.pushVersion(projectId, label || 'before AI', currentCode)
  pushUndo(projectId, currentCode)

  await context.setCode(finalCode)
  if (opts.render !== false) context.render()
  return true
}

/*
 * The files currently in the editor (multi-file aware, with a fallback
 * to the single main script of older contexts).
 */
const currentFilesOf = (context) => {
  if (context && typeof context.getFiles === 'function') {
    const files = normalizeFiles(context.getFiles() || [])
    if (files.length) return files
  }
  return [{ path: 'index.js', code: (context && context.getCode()) || '' }]
}

const mainCodeOf = (files) => {
  const main = pickMainFile(normalizeFiles(files || []))
  return main ? main.code : ''
}

/*
 * Apply a multi-file design : the same safe loop as applyCode (dry run
 * in a worker, fix retries, version snapshot), with a set of files.
 *
 * options: { force, render, fixProvider, fixModel, silentError, onError }
 */
const applyFiles = async (files, label, context, options) => {
  const opts = options || {}
  const projectId = context.getProjectId()
  const settings = aiSettings.getSettings()
  const currentFiles = currentFilesOf(context)
  const currentCode = mainCodeOf(currentFiles)

  const prepared = await prepareApplyFiles({
    files,
    autoFix: settings.ai.autoFix,
    fix: async (broken, error) => {
      const fixer = settings.ai.roles.fixer
      const provider = (opts.fixProvider && opts.fixProvider.id ? opts.fixProvider : undefined) || getProvider(fixer.provider)
      if (!provider) return undefined
      try {
        const dump = broken.map((file) => `// file: ${file.path}\n${file.code}`).join('\n\n')
        const result = await sendToProvider({
          provider,
          model: opts.fixModel || fixer.model || provider.defaultModel,
          system: prompts.FIXER_SYSTEM_PROMPT,
          messages: [
            { role: 'user', content: `These files fail with: ${error}\n\n\`\`\`js\n${dump}\n\`\`\`` }
          ]
        })
        const fixed = extractCodeFiles(result.text)
        return fixed.length ? fixed : undefined
      } catch (e) {
        return undefined
      }
    }
  })

  if (!prepared.ok) {
    if (typeof opts.onError === 'function') opts.onError(prepared.error)
    if (!opts.silentError) context.showError(`The code does not run: ${prepared.error}`)
    return false
  }

  const finalFiles = prepared.files
  context.showDiff(currentCode, mainCodeOf(finalFiles))

  if (!settings.ai.autoApply && !opts.force && finalFiles.length === 1) {
    context.showApplyButton(mainCodeOf(finalFiles), label)
    return true
  }

  // a snapshot, before the files are replaced
  await projects.pushVersion(projectId, label || 'before AI', currentCode, currentFiles)
  pushUndo(projectId, currentCode)

  if (typeof context.setFiles === 'function') {
    await context.setFiles(finalFiles)
  } else {
    await context.setCode(mainCodeOf(finalFiles))
  }
  if (opts.render !== false) context.render()
  return true
}

/*
 * A targeted edit : only one function is replaced.
 * The answer may contain only that function, or the complete file : in both
 * cases only the declaration of the function is taken.
 */
const tryTargetedEdit = (answer, currentCode, name) => {
  if (!name) return undefined
  const blocks = scriptBlocks(answer)
  if (!blocks.length) return undefined
  const block = blocks[blocks.length - 1]
  const found = findFunction(block.code, name)
  if (!found) return undefined
  return {
    name,
    code: spliceFunction(currentCode, name, found.declaration)
  }
}

/*
 * The providers the user gave a key to (enabled, not the pipeline).
 */
const keyedProviders = () => aiSettings.getProviders()
  .filter((candidate) => candidate && candidate.enabled !== false && candidate.id !== 'pipeline' && aiSettings.getApiKey(candidate.id))

const MAX_EXTRA_PROVIDERS = 2

/*
 * Multi-key collaboration : the same request is also sent to the other
 * keyed providers, in parallel with the chosen one. Their answers are
 * candidates : the first whose code actually renders is applied, so
 * several models join forces without ever doing worse than one alone.
 * Returns promises of { provider, model, text } (or null).
 */
const startExtraCandidates = (settings, primary, messages, allImages, opts, signal) => {
  if (!settings.ai.multiKey) return []
  const extras = keyedProviders()
    .filter((candidate) => candidate.id !== primary.id)
    .slice(0, MAX_EXTRA_PROVIDERS)
  const system = (opts && opts.system) || prompts.getSystemPrompt(settings.ai)
  return extras.map(async (candidate) => {
    try {
      const resolvedExtra = await resolveProviderModel(candidate)
      if (!resolvedExtra || !resolvedExtra.model) return null
      const result = await sendToProvider({
        provider: candidate,
        model: resolvedExtra.model,
        messages,
        images: candidate.vision ? allImages : [],
        system,
        signal
      })
      return { provider: candidate, model: resolvedExtra.model, text: result && result.text }
    } catch (e) {
      return null
    }
  })
}

/*
 * After a successful build : let a vision model of the configured
 * providers look at a screenshot of the render and improve the model.
 * The selected chat model of the user is never changed (the review
 * uses an explicit provider + model), and every failure is silent.
 */
const maybeVisionReview = async (options) => {
  const opts = options || {}
  const { settings, context, provider } = opts
  try {
    if (!settings || !settings.ai.autoVisionReview) return undefined
    if (!context || typeof context.takeScreenshot !== 'function') return undefined
    return await visionReview.reviewRender({
      requestText: opts.requestText,
      files: currentFilesOf(context),
      findVision: () => visionReview.findVisionModel({
        providers: keyedProviders(),
        preferredProviderId: provider && provider.id,
        listModels: (candidate) => aiModels.getModels(candidate, aiSettings.getApiKey(candidate.id))
      }),
      takeScreenshot: () => context.takeScreenshot(),
      chat: ({ provider: visionProvider, model, system, messages, images }) => sendToProvider({
        provider: visionProvider,
        model,
        system,
        messages,
        images
      }),
      applyImproved: (files, vision) => {
        const applyOpts = {
          force: true,
          silentError: true,
          fixProvider: vision && vision.provider,
          fixModel: vision && vision.model
        }
        return files.length > 1
          ? applyFiles(files, 'before AI: vision review', context, applyOpts)
          : applyCode(files[0].code, 'before AI: vision review', context, applyOpts)
      },
      showInfo: (message) => {
        if (typeof context.showInfo === 'function') context.showInfo(message)
      }
    })
  } catch (e) {
    return undefined
  }
}

/*
 * Run a chat request.
 */
const runChat = async (parsed, context, options) => {
  const opts = options || {}
  const settings = aiSettings.getSettings()
  const projectId = context.getProjectId()

  // "delete all code" on its own : empty the Code tab directly, without
  // asking a model (and without needing a provider at all)
  if (isDeleteCodeRequest(parsed.text) && !isCreateRequest(parsed.text) && !isQuestionRequest(parsed.text)) {
    const deleted = await clearAllCode(context, projectId)
    if (typeof context.showInfo === 'function') {
      context.showInfo(deleted
        ? 'All code deleted. Type /undo to bring it back, or ask me to make something.'
        : 'The code is already empty.')
    }
    return
  }

  const provider = getProvider(parsed.provider || settings.ai.defaultTarget)
  if (!provider) {
    context.showError(`Unknown provider: ${parsed.provider}`)
    return
  }
  if (provider.enabled === false) {
    context.showError(`${provider.name} is disabled`)
    return
  }

  const resolved = await resolveProviderModel(provider, parsed.model)
  if (resolved.ambiguous) {
    context.askModel(resolved.matches, async (modelId) => {
      await runChat(Object.assign({}, parsed, { model: modelId }), context, opts)
    })
    return
  }
  if (!resolved.model) {
    context.showError(`No model found for ${provider.name} : open the AI settings and set a default model`)
    return
  }

  const history = getHistory(projectId)
  let currentCode = context.getCode()
  const wantsDelete = isDeleteCodeRequest(parsed.text) && !isQuestionRequest(parsed.text)
  const wantsCreate = isCreateRequest(parsed.text)
  if (wantsDelete) {
    // empty the tab first : the model then writes a complete file
    // instead of editing the old one
    await clearAllCode(context, projectId)
    currentCode = ''
  }
  const target = findNamedFunction(parsed.text, currentCode)
  const messages = buildMessages(history, parsed.text, context)
  if (target) {
    messages.push({
      role: 'user',
      content: `The user asks about the function ${target}. Return only that function, unchanged everywhere else.`
    })
  }
  // the images are only sent to the providers which support them
  const images = provider.vision ? (opts.images || context.getImages()) : []

  const bubble = context.addAssistant({ provider: provider.id, model: resolved.model, content: waitingText(provider), text: '' })
  context.setBusy(true)
  let streamed = ''

  // the other keyed providers answer the same request in parallel
  const extraPromises = startExtraCandidates(settings, provider, messages, opts.images || (typeof context.getImages === 'function' ? context.getImages() : []), opts, context.getSignal())

  try {
    const result = await sendToProvider({
      provider,
      model: resolved.model,
      messages,
      images,
      system: opts.system || prompts.getSystemPrompt(settings.ai),
      onToken: (token) => {
        streamed += token
        updateMessage(projectId, bubble.id, { text: streamed })
        context.updateAssistant(bubble.id, streamed)
      },
      signal: context.getSignal()
    })

    let text = result.text || streamed
    const hadText = !!(text && text.trim())
    if (!hadText) text = emptyAnswerText(provider)

    // an explicit "delete all the code and make ..." (or a plain
    // "make me ..." instruction) is applied to the Code tab even when
    // auto-apply is off : the user asked for the code to be replaced,
    // not for a chat reply. Questions keep the manual Apply button.
    const forced = wantsDelete || wantsCreate
    const wantsApply = settings.ai.autoApply || forced

    // an answer cut in the middle (the token budget exhausted by the
    // reasoning of the model, or a stream interrupted) is continued
    // once, so the message finishes and its code block can be applied
    if (hadText && (result.incomplete || isUnclosedFence(text)) && (wantsApply || /```|module\.exports/.test(text))) {
      streamed = text
      text = await continueAnswer({
        provider,
        model: resolved.model,
        messages,
        system: opts.system || prompts.getSystemPrompt(settings.ai),
        text,
        signal: context.getSignal(),
        onToken: (token) => {
          streamed += token
          updateMessage(projectId, bubble.id, { text: streamed })
          context.updateAssistant(bubble.id, streamed)
        }
      })
    }

    updateMessage(projectId, bubble.id, { text, usage: result.usage })
    context.updateAssistant(bubble.id, text)

    const targeted = tryTargetedEdit(text, currentCode, target)
    const label = `before AI: ${parsed.text.slice(0, 60)}`
    const applyErrors = []
    const onError = (error) => { applyErrors.push(error) }

    // apply one answer (single script or several files), silently :
    // the caller reports a single error when no candidate worked
    const tryApplyAnswer = async (answerText, answerProvider, answerModel, isPrimary) => {
      if (!answerText) return false
      if (settings.ai.multiFile) {
        const files = extractCodeFiles(answerText)
        if (files.length > 1) {
          return applyFiles(files, label, context, {
            force: forced,
            fixProvider: answerProvider,
            fixModel: answerModel,
            silentError: true,
            onError
          })
        }
      }
      const found = extractLastCode(answerText)
      if (!found) return false
      const code = (isPrimary && targeted) ? targeted.code : found.code
      return applyCode(code, label, context, {
        force: forced,
        fixProvider: answerProvider,
        fixModel: answerModel,
        silentError: true,
        onError
      })
    }

    let applied = false
    if (wantsApply) {
      applied = await tryApplyAnswer(text, provider, resolved.model, true)
      if (!applied) {
        for (const pending of extraPromises) {
          const candidate = await pending
          if (!candidate) continue
          applied = await tryApplyAnswer(candidate.text, candidate.provider, candidate.model, false)
          if (applied) {
            if (typeof context.showInfo === 'function') {
              context.showInfo(`${candidate.provider.name || candidate.provider.id} produced the working version`)
            }
            break
          }
        }
      }
      if (!applied && hadText) {
        context.showError(applyErrors.length
          ? `The code does not run: ${applyErrors[0]}`
          : 'No working code in the answers: the current model is unchanged')
      }
    }

    // the build rendered : a vision model (when the configured
    // providers offer one) reviews the screenshot and improves it
    if (applied) {
      await maybeVisionReview({ settings, context, provider, requestText: parsed.text })
    }
  } catch (error) {
    const current = streamed || context.getMessageText(bubble.id)
    const waiting = !current || current === waitingText(provider)
    if (error.name === 'AbortError') {
      context.updateAssistant(bubble.id, waiting ? 'Stopped.' : `${current}\n[stopped]`)
    } else {
      context.updateAssistant(bubble.id, waiting ? `[error: ${error.message}]` : `${current}\n[error: ${error.message}]`)
      context.showError(error.message)
    }
  } finally {
    context.setBusy(false)
  }
}

/*
 * Run a chain of segments : every segment receives the output of the
 * previous one.
 */
const runChain = async (parsed, context) => {
  const projectId = context.getProjectId()
  const settings = aiSettings.getSettings()
  let previous = ''
  const images = context.getImages()

  for (let index = 0; index < parsed.segments.length; index++) {
    const segment = parsed.segments[index]
    const provider = getProvider(segment.provider)
    if (!provider) {
      context.showError(`Unknown provider: ${segment.provider}`)
      return
    }
    const resolved = await resolveProviderModel(provider, segment.model)
    if (resolved.ambiguous) {
      await new Promise((resolve) => {
        context.askModel(resolved.matches, async (modelId) => {
          segment.model = modelId
          resolve()
        })
      })
    }

    let text = segment.text
    if (previous) {
      text = `${text}\n\nThe previous step of the chain answered:\n${previous}`
    }

    const history = getHistory(projectId)
    const messages = buildMessages(history, text, context)
    const bubble = context.addAssistant({ provider: provider.id, model: segment.model || resolved.model, content: waitingText(provider), text: '' })
    context.setBusy(true)
    let streamed = ''

    try {
      const result = await sendToProvider({
        provider,
        model: segment.model || resolved.model,
        messages,
        images: provider.vision ? images : [],
        system: prompts.getSystemPrompt(settings.ai),
        onToken: (token) => {
          streamed += token
          updateMessage(projectId, bubble.id, { text: streamed })
          context.updateAssistant(bubble.id, streamed)
        },
        signal: context.getSignal()
      })
      const received = result.text || streamed
      previous = received && received.trim() ? received : emptyAnswerText(provider)
      context.updateAssistant(bubble.id, previous)
    } catch (error) {
      const current = streamed || context.getMessageText(bubble.id)
      const waiting = !current || current === waitingText(provider)
      context.updateAssistant(bubble.id, waiting ? `[error: ${error.message}]` : `${current}\n[error: ${error.message}]`)
      context.showError(error.message)
      context.setBusy(false)
      return
    }
    context.setBusy(false)
  }
}

/*
 * Run the role pipeline.
 */
const runPipelineRequest = async (text, context) => {
  const settings = aiSettings.getSettings()
  const images = context.getImages()
  const projectId = context.getProjectId()

  const result = await runPipeline({
    text,
    images,
    roles: settings.ai.roles,
    getProvider,
    runChat: async (options) => {
      const provider = getProvider(options.provider)
      if (!provider) throw new Error(`Unknown provider: ${options.provider}`)
      const bubble = context.addAssistant({ provider: provider.id, model: options.model, content: waitingText(provider), text: '' })
      context.setBusy(true)
      let streamed = ''
      try {
        const response = await sendToProvider({
          provider,
          model: options.model,
          messages: options.messages,
          images: provider.vision ? options.images : [],
          system: options.system,
          onToken: (token) => {
            streamed += token
            updateMessage(projectId, bubble.id, { text: streamed })
            context.updateAssistant(bubble.id, streamed)
          },
          signal: context.getSignal()
        })
        const received = response.text || streamed
        context.updateAssistant(bubble.id, received && received.trim() ? received : emptyAnswerText(provider))
        return received || ''
      } catch (error) {
        const current = streamed || context.getMessageText(bubble.id)
        const waiting = !current || current === waitingText(provider)
        context.updateAssistant(bubble.id, waiting ? `[error: ${error.message}]` : `${current}\n[error: ${error.message}]`)
        context.showError(error.message)
        throw error
      } finally {
        context.setBusy(false)
      }
    }
  })

  if (result.code) {
    await applyCode(result.code, `before AI: ${text.slice(0, 60)}`, context)
  }
}

/*
 * Execute a command of the chat.
 */
const executeCommand = async (command, args, context) => {
  switch (command) {
    case 'help':
      context.showInfo(help(getAliases()).join('\n'))
      return
    case 'clear':
      clearHistory(context.getProjectId())
      context.reloadChat()
      return
    case 'render':
      context.render()
      return
    case 'save':
      await context.save()
      return
    case 'undo': {
      const code = popUndo(context.getProjectId())
      if (code === undefined) {
        context.showInfo('Nothing to undo')
        return
      }
      await context.setCode(code)
      context.render()
      return
    }
    case 'redo': {
      const code = popRedo(context.getProjectId())
      if (code === undefined) {
        context.showInfo('Nothing to redo')
        return
      }
      await context.setCode(code)
      context.render()
      return
    }
    case 'quality': {
      const value = String(args || '').trim().toLowerCase()
      if (!value) {
        context.showInfo('Usage: /quality draft|medium|high|0.5')
        return
      }
      context.setQuality(value)
      return
    }
    case 'param': {
      const text = String(args || '').trim()
      const index = text.indexOf('=')
      if (index < 1) {
        context.showInfo('Usage: /param name=value')
        return
      }
      const name = text.slice(0, index).trim()
      const value = text.slice(index + 1).trim()
      context.setParam(name, value)
      return
    }
    case 'stop': {
      if (typeof context.stop === 'function') context.stop()
      else context.showInfo('Nothing is running')
      return
    }
    case 'apply': {
      const history = getHistory(context.getProjectId())
      const last = history.slice().reverse().find((message) => message.role === 'assistant' && message.content)
      const block = last ? lastCodeBlock(last.content) : undefined
      if (!block) {
        context.showError('There is no code to apply')
        return
      }
      await applyCode(block.code, 'before AI', context, { force: true })
      return
    }
    case 'diff': {
      const projectId = context.getProjectId()
      const versions = await projects.getVersions(projectId)
      if (!versions.length) {
        context.showInfo('There is no version to compare with')
        return
      }
      const last = versions[versions.length - 1]
      context.showDiff(last.code, context.getCode())
      return
    }
    case 'model': {
      const providers = aiSettings.getProviders().filter((provider) => provider.enabled)
      const lines = providers.map((provider) => `${provider.id}: ${provider.defaultModel || '(no default model)'}`)
      context.showInfo(lines.join('\n'))
      if (typeof context.showModelList === 'function') {
        context.showModelList(providers, (id) => {
          aiSettings.updateAiSettings({ defaultTarget: id })
          context.showInfo(`The default target is now ${id}`)
        })
      }
      return
    }
    case 'fix': {
      const code = context.getCode()
      const error = context.getLastError()
      if (!code) {
        context.showError('There is no code to fix')
        return
      }
      const settings = aiSettings.getSettings()
      const fixer = settings.ai.roles.fixer
      const provider = getProvider(fixer.provider)
      if (!provider) {
        context.showError('No fixer role is configured')
        return
      }
      const bubble = context.addAssistant({ provider: provider.id, model: fixer.model || provider.defaultModel, content: waitingText(provider), text: '' })
      context.setBusy(true)
      let streamed = ''
      try {
        const result = await sendToProvider({
          provider,
          model: fixer.model || provider.defaultModel,
          system: prompts.FIXER_SYSTEM_PROMPT,
          messages: [{ role: 'user', content: `The error is: ${error || 'unknown'}\n\n\`\`\`js\n${code}\n\`\`\`` }],
          onToken: (token) => {
            streamed += token
            updateMessage(context.getProjectId(), bubble.id, { text: streamed })
            context.updateAssistant(bubble.id, streamed)
          },
          signal: context.getSignal()
        })
        const received = result.text || streamed
        context.updateAssistant(bubble.id, received && received.trim() ? received : emptyAnswerText(provider))
      } catch (error2) {
        const current = streamed || context.getMessageText(bubble.id)
        const waiting = !current || current === waitingText(provider)
        context.updateAssistant(bubble.id, waiting ? `[error: ${error2.message}]` : `${current}\n[error: ${error2.message}]`)
        context.showError(error2.message)
      } finally {
        context.setBusy(false)
      }
      return
    }
    default:
      context.showError(`Unknown command: /${command}`)
  }
}

/*
 * The entry point : handle the input of the user.
 */
const run = async (input, context) => {
  const settings = aiSettings.getSettings()
  const aliases = getAliases()
  const parsed = parse(input, { aliases, defaultTarget: settings.ai.defaultTarget })

  if (parsed.kind === 'error') {
    context.showError(parsed.error, parsed.suggestions)
    return parsed
  }

  if (parsed.kind === 'command') {
    await executeCommand(parsed.command, parsed.args, context)
    return parsed
  }

  if (parsed.kind === 'pipeline') {
    await runPipelineRequest(parsed.text, context)
    return parsed
  }

  if (parsed.kind === 'chat' && parsed.parallel) {
    const favorites = (settings.ai.favorites || []).slice()
    if (!favorites.length) {
      context.showError('No favorite providers')
      return parsed
    }
    // every answer is shown in its own bubble, with its own buttons
    await Promise.all(favorites.map(async (providerId) => {
      try {
        await runChat(Object.assign({}, parsed, { provider: providerId }), context)
      } catch (e) {
        context.showError(`${providerId}: ${e.message}`)
      }
    }))
    return parsed
  }

  if (parsed.kind === 'chain') {
    await runChain(parsed, context)
    return parsed
  }

  // the default target can be the role pipeline
  if (parsed.kind === 'chat' && (parsed.provider === 'pipeline' || settings.ai.defaultTarget === 'pipeline')) {
    await runPipelineRequest(parsed.text, context)
    return parsed
  }

  await runChat(parsed, context)
  return parsed
}

module.exports = {
  run,
  runChat,
  runChain,
  runPipelineRequest,
  executeCommand,
  applyCode,
  getHistory,
  addMessage,
  updateMessage,
  waitingText,
  emptyAnswerText,
  isDeleteCodeRequest,
  isCreateRequest,
  isQuestionRequest,
  clearAllCode,
  isUnclosedFence,
  continueAnswer,
  applyFiles,
  maybeVisionReview,
  keyedProviders,
  currentFilesOf,
  clearHistory,
  getAliases,
  getProvider,
  sendToProvider,
  buildMessages,
  pushUndo,
  popUndo,
  popRedo
}
