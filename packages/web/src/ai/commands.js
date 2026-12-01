/*
 * The parser of the slash commands.
 *
 * Pure functions, so they can be unit tested.
 *
 * Examples:
 *   /gemini make a drone          -> a chat, sent to the gemini provider
 *   /gemini:2.5-flash make a drone -> a chat, with an explicit model
 *   /gemini analyse /nvidia code  -> a chain of two segments
 *   /all compare these designs    -> a chat, sent to all favorites
 *   /quality draft                -> a command
 *   make a drone                  -> a chat, sent to the default target
 */

const COMMANDS = [
  'all',
  'pipeline',
  'fix',
  'undo',
  'redo',
  'clear',
  'render',
  'save',
  'quality',
  'param',
  'model',
  'help',
  'diff',
  'apply',
  'stop'
]

const levenshtein = (first, second) => {
  const a = first || ''
  const b = second || ''
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let previous = []
  for (let index = 0; index <= b.length; index++) previous.push(index)
  for (let row = 0; row < a.length; row++) {
    const current = [row + 1]
    for (let column = 0; column < b.length; column++) {
      const cost = a[row] === b[column] ? 0 : 1
      current.push(Math.min(current[column] + 1, previous[column + 1] + 1, previous[column] + cost))
    }
    previous = current
  }
  return previous[b.length]
}

/*
 * Suggest similar names, for a friendly error.
 */
const suggest = (name, candidates) => {
  if (!name) return []
  const needle = name.toLowerCase()
  const close = []
  candidates.forEach((candidate) => {
    const distance = levenshtein(needle, candidate.toLowerCase())
    if (distance <= Math.max(2, Math.floor(candidate.length / 3))) close.push({ candidate, distance })
  })
  close.sort((first, second) => first.distance - second.distance)
  return close.slice(0, 3).map((item) => item.candidate)
}

/*
 * Find the places where a new segment starts.
 * A segment starts with /token, at the beginning of the text or after a
 * space, and not inside a quoted text.
 */
const findSegments = (input, tokens) => {
  const starts = []
  let quote = ''
  let index = 0

  while (index < input.length) {
    const char = input[index]
    if (quote) {
      if (char === quote) quote = ''
      index++
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      index++
      continue
    }
    if (char === '/') {
      const match = /^\/([a-zA-Z0-9_.-]+(?::[a-zA-Z0-9_.-]+)?)/.exec(input.slice(index))
      if (match) {
        const token = match[1]
        const name = token.split(':')[0].toLowerCase()
        const isBoundary = index === 0 || /\s/.test(input[index - 1])
        if (isBoundary && tokens.indexOf(name) > -1) {
          starts.push({ index, length: match[0].length, token })
          index += match[0].length
          continue
        }
      }
    }
    index++
  }

  return starts
}

/*
 * Parse the input of the chat.
 *
 * options: { aliases, defaultTarget, favorites, models }
 *   aliases : { 'gemini': 'gemini', 'g': 'gemini', ... }
 *
 * Returns:
 *   { kind: 'chat', text, provider, model }
 *   { kind: 'chain', segments: [ { provider, model, text } ] }
 *   { kind: 'command', command, args }
 *   { kind: 'error', error, suggestions }
 */
const parse = (input, options) => {
  const opts = options || {}
  const aliases = opts.aliases || {}
  const defaultTarget = opts.defaultTarget || 'gemini'
  const text = typeof input === 'string' ? input : ''

  if (!text.trim()) {
    return { kind: 'error', error: 'nothing to do', suggestions: ['help'] }
  }

  const tokens = Object.keys(aliases).concat(COMMANDS)
  const starts = findSegments(text, tokens)

  // no command at all : the default target
  if (!starts.length) {
    if (text.trim().startsWith('/')) {
      const name = text.trim().slice(1).split(/[\s:]/)[0]
      return {
        kind: 'error',
        error: `unknown command: /${name}`,
        suggestions: suggest(name, Object.keys(aliases).concat(COMMANDS))
      }
    }
    return {
      kind: 'chat',
      text: text.trim(),
      provider: defaultTarget,
      model: ''
    }
  }

  const leading = text.slice(0, starts[0].index).trim()
  if (leading) {
    // text before the first command : not supported, the command comes first
    return {
      kind: 'error',
      error: 'the command must be the first thing in the message',
      suggestions: []
    }
  }

  const segments = []
  for (let index = 0; index < starts.length; index++) {
    const start = starts[index]
    const end = index + 1 < starts.length ? starts[index + 1].index : text.length
    const name = start.token.split(':')[0].toLowerCase()
    const model = start.token.indexOf(':') > -1 ? start.token.split(':').slice(1).join(':') : ''
    const body = text.slice(start.index + start.length, end).trim()

    if (COMMANDS.indexOf(name) > -1) {
      if (index > 0) {
        return {
          kind: 'error',
          error: `the command /${name} cannot be used in a chain`,
          suggestions: []
        }
      }
      if (name === 'all') {
        return {
          kind: 'chat',
          parallel: true,
          text: body,
          provider: '',
          model: ''
        }
      }
      if (name === 'pipeline') {
        return { kind: 'pipeline', text: body }
      }
      return { kind: 'command', command: name, args: body }
    }

    segments.push({
      provider: aliases[name],
      model,
      text: body
    })
  }

  if (segments.length === 1) {
    return {
      kind: 'chat',
      text: segments[0].text,
      provider: segments[0].provider,
      model: segments[0].model
    }
  }

  return { kind: 'chain', segments }
}

/*
 * Find the model which matches the given prefix.
 * @param {String} prefix the model id, or a part of it
 * @param {Array} models the list of models
 * @returns {Object} { exact, matches, ambiguous }
 */
const resolveModel = (prefix, models) => {
  const list = models || []
  if (!prefix) return { exact: undefined, matches: [], ambiguous: false }
  const needle = prefix.toLowerCase()
  const exact = list.find((model) => (model.id || '').toLowerCase() === needle)
  if (exact) return { exact, matches: [exact], ambiguous: false }
  const matches = list.filter((model) => (model.id || '').toLowerCase().indexOf(needle) === 0)
  return { exact: undefined, matches, ambiguous: matches.length > 1 }
}

/*
 * The commands, as shown in the help.
 */
const help = (aliases) => {
  const names = Object.keys(aliases || {})
  return [
    '/all <text> - send to all favorite providers',
    '/pipeline <text> - run the role pipeline',
    '/fix - send the code and the last error to the fixer',
    '/undo, /redo, /clear - undo, redo or clear the chat',
    '/render, /save - render or save the design',
    '/quality draft|medium|high|0.5 - change the quality',
    '/param name=value - change a parameter',
    '/model - show the default models',
    '/help - this list',
    `/${names.join(', /')} <text> - send to that provider`
  ]
}

module.exports = { parse, resolveModel, suggest, help, COMMANDS }
