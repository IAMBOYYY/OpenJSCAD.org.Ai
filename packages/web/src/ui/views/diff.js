const { diffLines, summarize } = require('../diff/lineDiff')

/*
 * Render a line diff between two texts.
 * @param {String} oldText the previous contents
 * @param {String} newText the new contents
 * @param {HTMLElement} container the element to fill
 */
const renderDiff = (oldText, newText, container) => {
  const rows = diffLines(oldText, newText)
  const summary = summarize(rows)

  container.innerHTML = ''

  const info = document.createElement('div')
  info.className = 'diffInfo'
  info.textContent = `+${summary.added} / -${summary.removed}`
  container.appendChild(info)

  const table = document.createElement('div')
  table.className = 'diffTable'

  rows.forEach((row) => {
    const line = document.createElement('div')
    line.className = `diffLine ${row.type}`
    const marker = document.createElement('span')
    marker.className = 'diffMarker'
    marker.textContent = row.type === 'add' ? '+' : (row.type === 'remove' ? '-' : ' ')
    const text = document.createElement('span')
    text.className = 'diffText'
    text.textContent = row.text
    line.appendChild(marker)
    line.appendChild(text)
    table.appendChild(line)
  })

  container.appendChild(table)
  return summary
}

module.exports = { renderDiff }
