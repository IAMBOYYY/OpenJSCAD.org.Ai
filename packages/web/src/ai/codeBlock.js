/*
 * Extract the code blocks of an answer.
 * Pure functions.
 */

/*
 * Find all the fenced code blocks of a text.
 * @param {String} text the answer of the model
 * @returns {Array} [{ language, code }]
 */
const findCodeBlocks = (text) => {
  const source = typeof text === 'string' ? text : ''
  const blocks = []
  const pattern = /```([a-zA-Z0-9_+-]*)[ \t]*\r?\n([\s\S]*?)```/g
  let match = pattern.exec(source)
  while (match) {
    blocks.push({
      language: (match[1] || '').toLowerCase(),
      code: match[2]
    })
    match = pattern.exec(source)
  }
  return blocks
}

/*
 * The last code block of an answer, which is the one to apply.
 * @param {String} text the answer of the model
 * @returns {Object} { language, code } or undefined
 */
const lastCodeBlock = (text) => {
  const blocks = findCodeBlocks(text)
  if (!blocks.length) return undefined
  return blocks[blocks.length - 1]
}

/*
 * The code blocks which look like JSCAD scripts.
 */
const scriptBlocks = (text) => findCodeBlocks(text).filter((block) => {
  if (!block.language) return /module\.exports|getParameterDefinitions/.test(block.code)
  return ['js', 'javascript', 'jscad', 'node'].indexOf(block.language) > -1
})

/*
 * The last code block of an answer, even when the answer was cut off:
 * an unclosed fence (the token budget ran out in the middle of the code)
 * or a script that was never fenced at all. The caller validates the
 * script before applying it, so a salvaged block cannot break the editor.
 *
 * @param {String} text the answer of the model
 * @returns {Object} { language, code } or undefined
 */
const extractLastCode = (text) => {
  const closed = lastCodeBlock(text)
  if (closed) return closed
  const source = typeof text === 'string' ? text : ''
  const open = source.lastIndexOf('```')
  if (open > -1) {
    const lines = source.slice(open + 3).split('\n')
    const language = (lines[0] || '').trim().toLowerCase()
    const code = lines.slice(1).join('\n')
    if (code.trim()) return { language, code }
  }
  if (source.indexOf('module.exports') > -1) {
    const lines = source.split('\n')
    const start = lines.findIndex((line) => /^\s*(const|let|var|function|module\.exports)\b/.test(line))
    if (start > -1) {
      const code = lines.slice(start).join('\n').trim()
      if (code.indexOf('module.exports') > -1) return { language: 'js', code }
    }
  }
  return undefined
}

module.exports = { findCodeBlocks, lastCodeBlock, scriptBlocks, extractLastCode }
