const html = require('nanohtml')

const dom = (state, i18n, paramsCallbacktoStream, editorCallbackToStream) => {
  const i18nFake = (x) => x
  i18nFake.translate = (x) => x
  i18n = i18n || i18nFake

  const options = require('./options')(state, i18n)
  const parameters = require('./designParameters')(state, paramsCallbacktoStream, i18n)
  const status = require('./status')(state, i18n)
  const help = require('./help')(state, i18n)

  const editor = require('./editor').editorWrapper(state, editorCallbackToStream, i18n)
  const toolBar = require('./toolbar')(state, i18n)
  const actionBar = require('./actionBar')(state, i18n)
  const header = require('./header')(state, i18n)
  const bottomBar = require('./bottomBar')(state, i18n)
  const morePanel = require('./morePanel')(state, i18n)
  const hud = require('./hud')(state)
  const errorPanel = require('./errorPanel')(state, i18n)

  const viewer = require('./viewer')(state, i18n)
  const viewerControls = require('./viewerControls')(state, i18n)

  // the AI panel lives outside of the application tree
  require('./ai')

  const busy = !!(state.status && state.status.busy)

  if (state.themes && state.themes.themeSettings) {
    // set the global CSS variables (theme)
    const { mainTextColor, secondaryTextColor } = state.themes.themeSettings
    const bodyEL = document.body
    bodyEL.style.setProperty('--main-text-color', `${mainTextColor}`)
    bodyEL.style.setProperty('--secondary-text-color', `${secondaryTextColor}`)
  }

  const output = html`
  <div id='container'>
    ${header}

    ${toolBar}
    ${actionBar}
    ${viewerControls}

    <!-- bare bones essentials -->
    <!--Status information/errors-->
    ${status}

    <!--Viewer-->
    ${viewer}
    ${hud}
    ${errorPanel}

    <!-- cancel the render, while busy -->
    <button id='cancelRenderBtn' class='cancelRender' style='visibility:${busy ? 'visible' : 'hidden'}' aria-label='cancel render'>
      ${i18n.translate('cancel')}
    </button>

    <!--Params-->
    ${parameters}
    <!-- Options Popup -->
    ${options}
    <!-- More Popup -->
    ${morePanel}
    <!-- Editor Popup -->
    ${state.activeTool === 'editor' ? editor : ''}
    <!-- Help Popup -->
    ${help}

    ${bottomBar}
  </div>
  `

  return output
}

module.exports = dom
