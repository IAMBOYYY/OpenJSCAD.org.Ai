const html = require('nanohtml')

/*
 * The controls of the viewer. All buttons are large enough to be used with
 * a finger.
 */

const viewerControls = (state, i18n) => html`
<div id='controls'>
  <div class='controlButtons'>
    <button id='fitViewBtn' type='button' aria-label='${i18n.translate('fit to view')}'>⛶</button>
    <button id='viewTopBtn' type='button' aria-label='${i18n.translate('top')}'>${i18n.translate('top')}</button>
    <button id='viewFrontBtn' type='button' aria-label='${i18n.translate('front')}'>${i18n.translate('front')}</button>
    <button id='viewSideBtn' type='button' aria-label='${i18n.translate('side')}'>${i18n.translate('side')}</button>
    <button id='toggleProjectionBtn' type='button' aria-label='${i18n.translate('view type')}'>${state.viewer.camera.projectionType === 'orthographic' ? i18n.translate('orthographic') : i18n.translate('perspective')}</button>
  </div>
  <div class='controlToggles'>
    <label for="toggleGrid">${i18n.translate('grid')}
      <input type="checkbox" id="toggleGrid" checked=${state.viewer.grid.show} />
    </label>
    <label for="toggleAxes">${i18n.translate('axes')}
      <input type="checkbox" id="toggleAxes" checked=${state.viewer.axes.show} />
    </label>
    <label for="toggleAutoRotate">${i18n.translate('auto rotate')}
      <input type="checkbox" id="toggleAutoRotate" checked=${state.viewer.rendering.autoRotate}/>
    </label>
    <label for="toggleAutoZoom">${i18n.translate('auto zoom')}
      <input type="checkbox" id="toggleAutoZoom" checked=${state.viewer.rendering.autoZoom}/>
    </label>
  </div>
</div>`

module.exports = viewerControls
