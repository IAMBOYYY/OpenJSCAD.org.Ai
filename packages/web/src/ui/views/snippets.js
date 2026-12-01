const { createSheet } = require('./sheet')
const { SNIPPETS } = require('../snippets')
const { editorApi } = require('./editor')
const { showToast } = require('./toast')

/*
 * The snippets drawer: common JSCAD building blocks, inserted at the cursor.
 */

const createSnippetsDrawer = () => {
  const sheet = createSheet({
    id: 'snippetsDrawer',
    title: 'Snippets'
  })

  const refresh = () => {
    const content = sheet.content
    content.innerHTML = ''

    SNIPPETS.forEach((snippet) => {
      const item = document.createElement('div')
      item.className = 'snippetItem'

      const title = document.createElement('div')
      title.className = 'snippetTitle'
      title.textContent = snippet.title
      item.appendChild(title)

      const preview = document.createElement('pre')
      preview.className = 'snippetPreview'
      preview.textContent = snippet.code
      item.appendChild(preview)

      const actions = document.createElement('div')
      actions.className = 'projectButtons'
      const insert = document.createElement('button')
      insert.type = 'button'
      insert.className = 'primaryButton'
      insert.textContent = 'Insert'
      insert.onclick = () => {
        editorApi.insertAtCursor(snippet.code)
        showToast(`${snippet.title} inserted`, 'success')
        sheet.close()
      }
      actions.appendChild(insert)
      item.appendChild(actions)

      content.appendChild(item)
    })
  }

  const open = () => {
    refresh()
    sheet.open()
  }

  return { sheet, open, refresh }
}

let drawer

const openSnippetsDrawer = () => {
  if (!drawer) drawer = createSnippetsDrawer()
  drawer.open()
  return drawer
}

module.exports = { createSnippetsDrawer, openSnippetsDrawer }
