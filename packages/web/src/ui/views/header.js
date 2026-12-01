const html = require('nanohtml')

const { editorApi } = require('./editor')

/*
 * A slim header: the name of the project, the unsaved indicator and an
 * overflow menu.
 */

const updateDirtyIndicator = () => {
  const dirty = editorApi.isDirty()
  const dots = document.getElementsByClassName('unsavedDot')
  Array.from(dots).forEach((dot) => {
    dot.style.display = dirty ? 'block' : 'none'
  })
}

let registered = false
const registerChangeListener = () => {
  if (registered) return
  registered = true
  editorApi.onChange(() => updateDirtyIndicator())
}

const header = (state, i18n) => {
  registerChangeListener()
  updateDirtyIndicator()

  const projectName = state.design.projectName || state.design.name || i18n.translate('Untitled')

  return html`
  <header id='header'>
    <span id='designName' title='${projectName}'>
      <h3>${projectName}</h3>
      <span class='unsavedDot' style='display:${editorApi.isDirty() ? 'block' : 'none'}'></span>
    </span>
    <span id='headerActions'>
      <button id='toggleMore' aria-label='more options'>⋯</button>
    </span>
  </header>`
}

module.exports = header
