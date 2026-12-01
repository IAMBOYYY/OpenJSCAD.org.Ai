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
const scriptBlocks = (text) => {
  return findCodeBlocks(text).filter((block) => {
    if (!block.language) return /module\.exports|getParameterDefinitions/.test(block.code)
    return ['js', 'javascript', 'jscad', 'node'].indexOf(block.language) > -1
  })
}

module.exports = { findCodeBlocks, lastCodeBlock, scriptBlocks }
