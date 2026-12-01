/*
 * A simple line based diff, implemented by hand (no dependencies).
 * Based on the longest common subsequence of both sets of lines.
 */

const MAX_CELLS = 4000000

const splitLines = (text) => {
  if (!text) return []
  return String(text).split(/\r\n|\r|\n/)
}

const fallbackDiff = (oldLines, newLines) => {
  const rows = []
  oldLines.forEach((text, index) => {
    rows.push({ type: 'remove', text, oldNumber: index + 1, newNumber: undefined })
  })
  newLines.forEach((text, index) => {
    rows.push({ type: 'add', text, oldNumber: undefined, newNumber: index + 1 })
  })
  return rows
}

/**
 * Compare two texts, line by line.
 * @param {String} oldText the previous contents
 * @param {String} newText the new contents
 * @returns {Array} rows: { type: 'same' | 'remove' | 'add', text, oldNumber, newNumber }
 */
const diffLines = (oldText, newText) => {
  const oldLines = splitLines(oldText)
  const newLines = splitLines(newText)

  if (oldLines.length * newLines.length > MAX_CELLS) return fallbackDiff(oldLines, newLines)

  const rows = oldLines.length
  const columns = newLines.length
  const table = []
  for (let row = 0; row <= rows; row++) {
    table.push(new Array(columns + 1).fill(0))
  }

  for (let row = rows - 1; row >= 0; row--) {
    for (let column = columns - 1; column >= 0; column--) {
      if (oldLines[row] === newLines[column]) {
        table[row][column] = table[row + 1][column + 1] + 1
      } else {
        table[row][column] = Math.max(table[row + 1][column], table[row][column + 1])
      }
    }
  }

  const result = []
  let row = 0
  let column = 0
  while (row < rows && column < columns) {
    if (oldLines[row] === newLines[column]) {
      result.push({ type: 'same', text: oldLines[row], oldNumber: row + 1, newNumber: column + 1 })
      row++
      column++
    } else if (table[row + 1][column] >= table[row][column + 1]) {
      result.push({ type: 'remove', text: oldLines[row], oldNumber: row + 1, newNumber: undefined })
      row++
    } else {
      result.push({ type: 'add', text: newLines[column], oldNumber: undefined, newNumber: column + 1 })
      column++
    }
  }
  while (row < rows) {
    result.push({ type: 'remove', text: oldLines[row], oldNumber: row + 1, newNumber: undefined })
    row++
  }
  while (column < columns) {
    result.push({ type: 'add', text: newLines[column], oldNumber: undefined, newNumber: column + 1 })
    column++
  }

  return result
}

/**
 * A short summary of the changes.
 * @param {Array} rows the result of diffLines
 * @returns {Object} { added, removed, changed }
 */
const summarize = (rows) => {
  const result = { added: 0, removed: 0, changed: 0 }
  rows.forEach((row) => {
    if (row.type === 'add') result.added++
    else if (row.type === 'remove') result.removed++
  })
  result.changed = Math.max(result.added, result.removed)
  return result
}

module.exports = { diffLines, summarize, splitLines }
