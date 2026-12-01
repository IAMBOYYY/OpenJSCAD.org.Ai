/*
 * Targeted edits : replace one function of a file.
 * Pure functions.
 */

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/*
 * Find the end of a block of braces, ignoring strings and comments.
 * @param {String} code the source
 * @param {Number} startIndex the index of the opening brace
 * @returns {Number} the index of the closing brace, or -1
 */
const findBlockEnd = (code, startIndex) => {
  let depth = 0
  let index = startIndex
  while (index < code.length) {
    const char = code[index]
    if (char === '/' && code[index + 1] === '/') {
      while (index < code.length && code[index] !== '\n') index++
      continue
    }
    if (char === '/' && code[index + 1] === '*') {
      index += 2
      while (index < code.length && !(code[index] === '*' && code[index + 1] === '/')) index++
      index += 2
      continue
    }
    if (char === '"' || char === "'" || char === '`') {
      const quote = char
      index++
      while (index < code.length) {
        if (code[index] === '\\') {
          index += 2
          continue
        }
        if (code[index] === quote) break
        index++
      }
      index++
      continue
    }
    if (char === '{') depth++
    else if (char === '}') {
      depth--
      if (depth === 0) return index
    }
    index++
  }
  return -1
}

/*
 * Find the opening brace of the body of a function.
 */
const findBodyStart = (code, from) => {
  let index = from
  let depth = 0
  let sawParen = false
  while (index < code.length) {
    const char = code[index]
    if (char === '(') {
      depth++
      sawParen = true
    } else if (char === ')') {
      depth--
      if (depth === 0) {
        index++
        break
      }
    } else if (char === '=' && code[index + 1] === '>') {
      index += 2
      break
    } else if (char === '{' && !sawParen) {
      break
    } else if (char === ';' && !sawParen) {
      return -1
    }
    index++
  }
  while (index < code.length && code[index] !== '{') {
    if (code[index] === ';') return -1
    index++
  }
  return index < code.length ? index : -1
}

/*
 * Find a function in the source.
 * @param {String} code the source
 * @param {String} name the name of the function
 * @returns {Object} { start, end, declaration } or undefined
 */
const findFunction = (code, name) => {
  if (!code || !name) return undefined
  const source = String(code)
  const pattern = new RegExp(`(?:const|let|var|function)\\s+${escapeRegExp(name)}\\b`)
  const match = pattern.exec(source)
  if (!match) return undefined

  // the declaration starts at the beginning of the line
  let start = source.lastIndexOf('\n', match.index) + 1
  while (start < match.index && source[start] === ' ') start++

  const bodyStart = findBodyStart(source, match.index)
  if (bodyStart === -1) return undefined
  const bodyEnd = findBlockEnd(source, bodyStart)
  if (bodyEnd === -1) return undefined

  return {
    start,
    end: bodyEnd + 1,
    declaration: source.slice(start, bodyEnd + 1)
  }
}

/*
 * Replace one function of the source.
 * @param {String} code the source
 * @param {String} name the name of the function
 * @param {String} replacement the new function
 * @returns {String} the new source, or the original when the function was not found
 */
const spliceFunction = (code, name, replacement) => {
  const found = findFunction(code, name)
  if (!found) return typeof code === 'string' ? code : ''
  const before = code.slice(0, found.start)
  const after = code.slice(found.end)
  const newFunction = String(replacement).replace(/\s+$/, '')
  return `${before}${newFunction}${after}`
}

/*
 * The names of the functions of the source.
 */
const extractFunctionNames = (code) => {
  const source = typeof code === 'string' ? code : ''
  const names = []
  const pattern = /(?:const|let|var|function)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*(?:=\s*(?:async\s*)?\(|\()/g
  let match = pattern.exec(source)
  while (match) {
    if (names.indexOf(match[1]) === -1) names.push(match[1])
    match = pattern.exec(source)
  }
  return names
}

/*
 * Find the function which is named in the message.
 * @param {String} message the message of the user
 * @param {String} code the current source
 * @returns {String} the name of the function, or undefined
 */
const findNamedFunction = (message, code) => {
  const text = String(message || '')
  const names = extractFunctionNames(code)
  const found = names.find((name) => {
    return new RegExp(`\\b${escapeRegExp(name)}\\b`).test(text)
  })
  return found
}

module.exports = { findFunction, spliceFunction, extractFunctionNames, findNamedFunction, findBlockEnd }
