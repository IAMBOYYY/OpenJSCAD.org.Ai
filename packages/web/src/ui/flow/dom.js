const html = require('nanohtml')

/*
 * The user interface is built from the state of the application.
 * A view which fails must not stop the whole application : the error is
 * reported, and a minimal interface is displayed.
 */
const buildView = (state, i18n, extras) => {
  try {
    return require('../views/main')(state, i18n, extras.paramsCallbacktoStream, extras.editorCallbackToStream)
  } catch (error) {
    const message = 'unable to display the application'
    if (typeof window !== 'undefined' && typeof window.__jscadReportError === 'function') {
      window.__jscadReportError(message, error && error.stack ? error.stack : String(error))
    } else {
      console.error(message, error)
    }
    return html`<div id='container'><div class='viewError'>${message}</div></div>`
  }
}

const makeOutput = ({ sources, extras }) => sources.state
  .filter((state) => state.design && state.languages && state.viewer)
  // TODO: add omiting of a few complex fields like the cache , the filetree, the solids
  .skipRepeatsWith((state, previousState) => JSON.stringify(state) === JSON.stringify(previousState))
  .combine((state, i18n) => buildView(state, i18n, extras),
    sources.i18n.filter((x) => x.type === 'changeSettings').map((x) => x.data))

module.exports = makeOutput
