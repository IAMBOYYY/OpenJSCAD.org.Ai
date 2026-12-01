const html = require('nanohtml')

const { measureSolids, formatSize } = require('../measure')

/*
 * A small heads up display: the time of the last render, the number of
 * polygons and the size of the model.
 */

const hud = (state) => {
  const debug = state.design.debug || {}
  const seconds = debug.totalTime ? (debug.totalTime / 1000).toFixed(1) : '0.0'
  const measured = measureSolids(state.design.solids)
  const busy = !!(state.status && state.status.busy)

  const slow = state.design.qualityPreset === 'draft' && debug.totalTime > 4000

  return html`
  <div id='hud' aria-live='polite'>
    <span class='hudItem'>${busy ? 'rendering…' : `${seconds} s`}</span>
    <span class='hudItem'>${measured.polygons} polys</span>
    <span class='hudItem'>${formatSize(measured.size)}</span>
    ${slow ? html`<span class='hudItem hudWarning'>Lower quality or reduce boolean ops</span>` : ''}
  </div>`
}

module.exports = hud
