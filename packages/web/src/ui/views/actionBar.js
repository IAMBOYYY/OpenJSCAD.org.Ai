const html = require('nanohtml')

const { editorApi } = require('./editor')

const playIcon = html`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="feather feather-play"><polygon points="5 3 19 12 5 21 5 3"/></svg>`
const saveIcon = html`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="feather feather-save"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>`
const folderIcon = html`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="feather feather-folder"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`

/*
 * Update the small dot which indicates unsaved changes.
 * The action bar is re-created on every render, so the dot is updated directly.
 */
const updateDirtyIndicator = () => {
  const dot = document.getElementById('unsavedDot')
  if (!dot) return
  dot.style.display = editorApi.isDirty() ? 'block' : 'none'
}

let registered = false
const registerChangeListener = () => {
  if (registered) return
  registered = true
  editorApi.onChange(() => updateDirtyIndicator())
}

/*
 * The action bar: big touch buttons for the two most used actions.
 */
const actionBar = (state, i18n) => {
  registerChangeListener()
  updateDirtyIndicator()

  return html`
  <div id='actionBar'>
    <button id='renderBtn' class='actionButton' title='Render (Shift+Enter)' aria-label='Render'>
      ${playIcon}
      <span class='actionLabel'>${i18n`render`}</span>
    </button>
    <button id='saveAndRenderBtn' class='actionButton' title='Save and render (Ctrl+S)' aria-label='Save and render'>
      ${saveIcon}
      <span class='actionLabel'>${i18n`save`}</span>
      <span id='unsavedDot' class='unsavedDot' style='display:${editorApi.isDirty() ? 'block' : 'none'}'></span>
    </button>
    <button id='openProjectsBtn' class='actionButton' title='Projects' aria-label='Projects'>
      ${folderIcon}
      <span class='actionLabel'>${i18n`projects`}</span>
    </button>
  </div>`
}

module.exports = actionBar
