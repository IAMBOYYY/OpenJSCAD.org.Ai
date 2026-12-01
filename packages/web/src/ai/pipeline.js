const prompts = require('./prompts')

/*
 * The role pipeline : several AIs working together.
 *
 * 1. Vision/Analyst : the images and the text -> a design brief
 * 2. Planner (optional) : the brief -> a parameter list and a plan
 * 3. Coder : the brief and the plan -> the JSCAD script
 * 4. Reviewer/Fixer : the script and the error -> a fixed script
 *
 * The functions which talk to the providers are injected, so that the
 * pipeline can be tested without a network.
 */

const buildMessages = (text, images, brief, plan) => {
  const parts = []
  if (brief) parts.push(`The design brief:\n${brief}`)
  if (plan) parts.push(`The plan:\n${plan}`)
  parts.push(`The request of the user:\n${text}`)
  const content = parts.join('\n\n')
  if (images && images.length) {
    return [{ role: 'user', content }]
  }
  return [{ role: 'user', content }]
}

/**
 * Run the pipeline.
 *
 * options: {
 *   text, the request of the user
 *   images, the attached images
 *   roles, { analyst, planner, coder, fixer }
 *   getProvider, (id) => the provider
 *   runChat, async ({ provider, model, messages, images, system }) => { text }
 *   usePlanner, boolean
 * }
 *
 * Returns { brief, plan, code, error }
 */
const runPipeline = async (options) => {
  const opts = options || {}
  const roles = opts.roles || {}
  const getProvider = opts.getProvider
  const runChat = opts.runChat
  const result = { brief: '', plan: '', code: '', error: '' }

  if (typeof runChat !== 'function') throw new Error('no chat function')

  // 1. the analyst
  const analyst = roles.analyst || {}
  const analystProvider = getProvider(analyst.provider)
  if (analystProvider) {
    const response = await runChat({
      provider: analystProvider.id,
      model: analyst.model || analystProvider.defaultModel,
      messages: [{ role: 'user', content: opts.text || 'Describe this object for a CAD modeler.' }],
      images: opts.images,
      system: prompts.ANALYST_SYSTEM_PROMPT
    })
    result.brief = response.text || ''
  }

  // 2. the planner
  const planner = roles.planner || {}
  if (opts.usePlanner !== false && planner.provider) {
    const plannerProvider = getProvider(planner.provider)
    if (plannerProvider) {
      const response = await runChat({
        provider: plannerProvider.id,
        model: planner.model || plannerProvider.defaultModel,
        messages: [{ role: 'user', content: `Make a plan for this brief:\n${result.brief || opts.text}` }],
        system: prompts.PLANNER_SYSTEM_PROMPT
      })
      result.plan = response.text || ''
    }
  }

  // 3. the coder
  const coder = roles.coder || {}
  const coderProvider = getProvider(coder.provider)
  if (!coderProvider) throw new Error('no coder role is configured')
  const response = await runChat({
    provider: coderProvider.id,
    model: coder.model || coderProvider.defaultModel,
    messages: buildMessages(opts.text, opts.images, result.brief, result.plan),
    images: opts.images,
    system: prompts.CODER_SYSTEM_PROMPT
  })
  result.code = response.text || ''

  return result
}

module.exports = { runPipeline, buildMessages }
