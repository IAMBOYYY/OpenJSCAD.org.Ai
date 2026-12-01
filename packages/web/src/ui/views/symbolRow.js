const html = require('nanohtml')

/*
 * A row of symbols, shown above the keyboard on mobile.
 */

const SYMBOLS = [
  '{', '}', '(', ')', '[', ']', ';', ',', '.', '=', '=>', '"', "'", '+', '-', '*', '/', '<', '>'
]

const symbolRow = (editor) => {
  const row = html`<div class='symbolRow' role='toolbar' aria-label='symbols'></div>`

  const addButton = (label, title, onClick) => {
    const button = html`<button type='button' class='symbolButton' title='${title}'>${label}</button>`
    // keep the focus in the editor, so the keyboard stays open
    button.onmousedown = (event) => event.preventDefault()
    button.ontouchstart = (event) => event.preventDefault()
    button.onclick = (event) => {
      event.preventDefault()
      onClick()
    }
    row.appendChild(button)
    return button
  }

  SYMBOLS.forEach((symbol) => {
    addButton(symbol, symbol, () => {
      editor.replaceSelection(symbol)
      editor.focus()
    })
  })

  addButton('⌫', 'backspace', () => {
    editor.replaceSelection('')
    const cursor = editor.getCursor()
    if (cursor.ch > 0) {
      editor.setCursor(cursor.line, cursor.ch - 1)
      editor.replaceRange('', editor.getCursor(), { line: cursor.line, ch: cursor.ch })
    }
    editor.focus()
  })
  addButton('Tab', 'tab', () => {
    const spaces = Array(editor.getOption('indentUnit') + 1).join(' ')
    editor.replaceSelection(spaces)
    editor.focus()
  })
  addButton('↶', 'undo', () => {
    editor.undo()
    editor.focus()
  })
  addButton('↷', 'redo', () => {
    editor.redo()
    editor.focus()
  })

  return row
}

module.exports = symbolRow
