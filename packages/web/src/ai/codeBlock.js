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
/*
 * The unclosed tail of an answer cut in the middle of a code block.
 */
const unclosedTail = (source) => {
  const open = source.lastIndexOf('```')
  if (open < 0) return undefined
  const lines = source.slice(open + 3).split('\n')
  const language = (lines[0] || '').trim().toLowerCase()
  const code = lines.slice(1).join('\n')
  if (!code.trim()) return undefined
  return { language, code }
}

/*
 * Extract every file of a multi-file answer.
 *
 * A model may split a detailed model into several files : one fenced
 * js block per file, the first line of each block naming the file
 * (// file: parts/wheel.js). Blocks without a marker are guessed :
 * the one exporting main() becomes index.js, the others part1.js,
 * part2.js, ... A single unmarked block is the classic one-file answer.
 *
 * @param {String} text the answer of the model
 * @returns {Array} [{ path, code }] (empty when there is no code)
 */
const extractCodeFiles = (text) => {
  const source = typeof text === 'string' ? text : ''
  const blocks = findCodeBlocks(text)
  const fences = (source.match(/```/g) || []).length
  if (fences % 2 === 1) {
    const tail = unclosedTail(source)
    if (tail) blocks.push(tail)
  }
  const scripts = blocks.filter((block) => {
    if (!block.language) return /module\.exports|getParameterDefinitions|require\(|function\s+\w+/.test(block.code)
    return ['js', 'javascript', 'jscad', 'node'].indexOf(block.language) > -1
  })
  if (!scripts.length) return []

  const files = []
  let unnamed = 0
  scripts.forEach((block) => {
    const marked = block.code.split('\n').find((line) => /^\s*\/\/\s*file:/.test(line))
    if (marked) {
      const match = marked.match(/^\s*\/\/\s*file:\s*(\S+)\s*$/)
      const path = match ? match[1].replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\//, '') : ''
      if (path) {
        const code = block.code.split('\n').filter((line) => line !== marked).join('\n')
        files.push({ path: /\.[a-z0-9]+$/i.test(path) ? path : `${path}.js`, code })
        return
      }
    }
    if (scripts.length === 1) {
      files.push({ path: 'index.js', code: block.code })
    } else if (/module\.exports\s*=\s*\{[^}]*\bmain\b/.test(block.code) || /exports\.main\s*=/.test(block.code)) {
      files.push({ path: 'index.js', code: block.code })
    } else {
      unnamed++
      files.push({ path: `part${unnamed}.js`, code: block.code })
    }
  })
  return files
}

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

module.exports = { findCodeBlocks, lastCodeBlock, scriptBlocks, extractLastCode, extractCodeFiles }
