const html = require('nanohtml')

/*
 * The color of the panels (header, bottom bar, pop ups) is derived from the
 * color of the text of the theme : a light text means a dark panel.
 * Without this, the dark theme shows white text on a white panel, and the
 * application looks like a blank page.
 */
const parseColor = (color) => {
  if (typeof color !== 'string') return undefined
  const hex = color.trim().replace('#', '')
  if (hex.length === 3) {
    return [parseInt(hex[0] + hex[0], 16), parseInt(hex[1] + hex[1], 16), parseInt(hex[2] + hex[2], 16)]
  }
  if (hex.length === 6) {
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)]
  }
  return undefined
}

const isLightText = (color) => {
  const rgb = parseColor(color)
  if (!rgb) return false
  const luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255
  return luminance > 0.5
}

const applyTheme = (state) => {
  if (!state.themes || !state.themes.themeSettings) return
  const { mainTextColor, secondaryTextColor } = state.themes.themeSettings
  const bodyEL = document.body
  if (!bodyEL) return

  bodyEL.style.setProperty('--main-text-color', `${mainTextColor || '#333333'}`)
  bodyEL.style.setProperty('--secondary-text-color', `${secondaryTextColor || '#666666'}`)

  // the panels follow the theme
  const light = isLightText(mainTextColor)
  bodyEL.style.setProperty('--panel-bg', light ? 'rgba(24, 24, 24, 0.94)' : 'rgba(255, 255, 255, 0.94)')
  bodyEL.style.setProperty('--panel-text', light ? '#f2f2f2' : '#222222')
  bodyEL.style.setProperty('--panel-border', light ? 'rgba(255, 255, 255, 0.18)' : 'rgba(0, 0, 0, 0.12)')
  bodyEL.style.setProperty('--panel-shadow', light ? '0 2px 10px rgba(0, 0, 0, 0.55)' : '0 2px 10px rgba(0, 0, 0, 0.18)')
  bodyEL.style.setProperty('--panel-button-bg', light ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.06)')
  bodyEL.style.setProperty('--panel-button-border', light ? 'rgba(255, 255, 255, 0.28)' : 'rgba(0, 0, 0, 0.16)')
}

/*
 * A view which fails must not stop the whole application : the other views
 * are still displayed, and the error is reported.
 */
const safeView = (name, factory) => {
  try {
    return factory()
  } catch (error) {
    const message = `the ${name} could not be displayed`
    if (typeof window !== 'undefined' && typeof window.__jscadReportError === 'function') {
      window.__jscadReportError(message, error && error.stack ? error.stack : String(error))
    } else {
      console.error(message, error)
    }
    return html`<div class='viewError' title='${message}'>${message}</div>`
  }
}

const dom = (state, i18n, paramsCallbacktoStream, editorCallbackToStream) => {
  const i18nFake = (x) => x
  i18nFake.translate = (x) => x
  i18n = i18n || i18nFake

  applyTheme(state)

  const options = safeView('options', () => require('./options')(state, i18n))
  const parameters = safeView('parameters', () => require('./designParameters')(state, paramsCallbacktoStream, i18n))
  const status = safeView('status', () => require('./status')(state, i18n))
  const help = safeView('help', () => require('./help')(state, i18n))

  const editor = safeView('editor', () => require('./editor').editorWrapper(state, editorCallbackToStream, i18n))
  const toolBar = safeView('toolbar', () => require('./toolbar')(state, i18n))
  const actionBar = safeView('action bar', () => require('./actionBar')(state, i18n))
  const header = safeView('header', () => require('./header')(state, i18n))
  const bottomBar = safeView('bottom bar', () => require('./bottomBar')(state, i18n))
  const morePanel = safeView('more panel', () => require('./morePanel')(state, i18n))
  const hud = safeView('hud', () => require('./hud')(state))
  const errorPanel = safeView('error panel', () => require('./errorPanel')(state, i18n))

  const viewer = safeView('viewer', () => require('./viewer')(state, i18n))
  const viewerControls = safeView('viewer controls', () => require('./viewerControls')(state, i18n))

  // the AI panel lives outside of the application tree
  try {
    require('./ai')
  } catch (error) {
    if (typeof window !== 'undefined' && typeof window.__jscadReportError === 'function') {
      window.__jscadReportError('the AI panel could not be displayed', error && error.stack ? error.stack : String(error))
    }
  }

  const busy = !!(state.status && state.status.busy)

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
