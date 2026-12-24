const { fromDataUrl } = require('./image')
const { extractCodeFiles } = require('./codeBlock')
const { normalizeFiles } = require('./files')
const prompts = require('./prompts')

/*
 * Automatic vision review.
 *
 * After the AI has built and rendered what the user asked, a vision
 * model of one of the configured providers looks at a screenshot of
 * the render and improves the model when something is visibly wrong.
 *
 * The user's own selected chat model is never changed : the review
 * calls the vision model with an explicit provider + model, and the
 * selection in the settings stays exactly as the user left it.
 *
 * When no configured provider offers a vision model, the review is
 * skipped silently. Every step can fail without breaking the build
 * that was just applied.
 *
 * All the side effects (model lists, screenshots, chat calls) are
 * injected, so the whole flow is testable without a network.
 */

/*
 * Model ids that look like vision models. Deliberately generous :
 * a false positive only costs one review call that fails quietly,
 * a false negative would skip the review altogether.
 */
const VISION_HINTS = [
  'vision', '-vl', 'vl-', 'llava', 'pixtral', 'moondream',
  'gpt-4o', 'gpt-4-turbo', 'gpt-4.1', 'gpt-5',
  'claude-3', 'claude-sonnet', 'claude-opus', 'claude-haiku',
  'gemini',
  'qwen2-vl', 'qwen2.5-vl', 'qwen3-vl', 'internvl', 'minicpm-v',
  'llama-3.2-11b', 'llama-3.2-90b', 'llama-4',
  'phi-3-vision', 'phi-4-multimodal', 'cogvlm', 'fuyu'
]

const isVisionModel = (modelId) => {
  const id = String(modelId || '').toLowerCase()
  if (!id) return false
  return VISION_HINTS.some((hint) => id.indexOf(hint) > -1)
}

const modelIdOf = (model) => {
  if (typeof model === 'string') return model
  if (model && typeof model === 'object') return model.id || model.name || ''
  return ''
}

/*
 * Find a vision model among the configured providers.
 *
 * options: {
 *   providers, the enabled providers (with a key), in preference order
 *   preferredProviderId, the provider the user is chatting with (first)
 *   listModels, async (provider) => [modelIds or { id }]
 * }
 *
 * Returns { provider, model } or null.
 */
const findVisionModel = async (options) => {
  const opts = options || {}
  const providers = (opts.providers || []).filter((provider) => provider && provider.id)
  if (!providers.length || typeof opts.listModels !== 'function') return null

  const ordered = providers.slice()
  if (opts.preferredProviderId) {
    const at = ordered.findIndex((provider) => provider.id === opts.preferredProviderId)
    if (at > 0) ordered.unshift(ordered.splice(at, 1)[0])
  }

  for (const provider of ordered) {
    let models
    try {
      models = await opts.listModels(provider)
    } catch (e) {
      continue
    }
    const match = (models || []).map(modelIdOf).find(isVisionModel)
    if (match) return { provider, model: match }
  }
  return null
}

const filesToText = (files) => normalizeFiles(files)
  .map((file) => `// file: ${file.path}\n${file.code}`)
  .join('\n\n')

/*
 * Run one vision review.
 *
 * options: {
 *   requestText, what the user asked for
 *   files, the applied files [{ path, code }]
 *   findVision, async () => ({ provider, model } | null)
 *   takeScreenshot, async () => dataUrl
 *   chat, async ({ provider, model, system, messages, images }) => ({ text })
 *   applyImproved, async (files) => boolean
 *   showInfo, (message) => {}
 * }
 *
 * Returns { applied, unchanged, skipped, reason }
 */
const reviewRender = async (options) => {
  const opts = options || {}
  const skipped = (reason) => ({ applied: false, unchanged: false, skipped: true, reason })
  try {
    if (typeof opts.takeScreenshot !== 'function') return skipped('no screenshot')
    if (typeof opts.chat !== 'function') return skipped('no chat')
    if (typeof opts.findVision !== 'function') return skipped('no vision lookup')
    if (typeof opts.applyImproved !== 'function') return skipped('no apply')

    const currentFiles = normalizeFiles(opts.files || [])
    if (!currentFiles.length) return skipped('no code')

    const vision = await opts.findVision()
    if (!vision || !vision.provider || !vision.model) return skipped('no vision model')

    const screenshot = await opts.takeScreenshot()
    if (!screenshot) return skipped('empty screenshot')

    const request = opts.requestText ? `The user asked for: ${opts.requestText}\n\n` : ''
    const result = await opts.chat({
      provider: vision.provider,
      model: vision.model,
      system: prompts.VISION_REVIEW_SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: `${request}Here is a screenshot of the current render, and the current code.\n\n${filesToText(currentFiles)}`
      }],
      images: [fromDataUrl(screenshot)]
    })

    const text = String((result && result.text) || '').trim()
    if (!text) return skipped('empty answer')
    if (/^ok\b/i.test(text)) return { applied: false, unchanged: true, skipped: false }

    const improved = normalizeFiles(extractCodeFiles(text))
    if (!improved.length) return skipped('no code in the answer')
    // an "improvement" identical to what is already applied proves nothing
    // (compared trimmed : fenced blocks always end with a newline)
    const fingerprint = (list) => JSON.stringify(list.map((file) => [file.path, file.code.trim()]))
    if (fingerprint(improved) === fingerprint(currentFiles)) {
      return { applied: false, unchanged: true, skipped: false }
    }

    const applied = await opts.applyImproved(improved, vision)
    if (!applied) return skipped('the improved code does not run')
    if (typeof opts.showInfo === 'function') {
      opts.showInfo(`Vision review (${vision.provider.name || vision.provider.id}) improved the model`)
    }
    return { applied: true, unchanged: false, skipped: false, provider: vision.provider, model: vision.model }
  } catch (e) {
    return skipped(e && e.message ? e.message : 'vision review failed')
  }
}

module.exports = { isVisionModel, findVisionModel, reviewRender, VISION_HINTS }
