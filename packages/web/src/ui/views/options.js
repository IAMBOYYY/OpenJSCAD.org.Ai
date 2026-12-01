const html = require('nanohtml')

const options = (state, i18n) => {
  const shortcuts = require('./shortcuts')(state, i18n)

  const quality = state.design.quality === undefined ? 1 : state.design.quality

  return html`
  <section class="popup-menu" id='options' style='visibility:${state.activeTool === 'options' ? 'visible' : 'hidden'}; color:${state.themes.themeSettings.secondaryTextColor}'>

  <fieldset>
    <legend> <h3> ${i18n`Generation`}</h3> </legend>
    <label for='solidsTimeout'>${i18n`max render time`}
      <input id='solidsTimeout' type='number' min=0 max=200000 value=${state.design.solidsTimeOut} />
    </label>
    <label for='qualityCustom'>${i18n`custom quality`}
      <input id='qualityCustom' type='range' min='0.2' max='1.5' step='0.05' value=${quality} />
    </label>
  </fieldset>

  <fieldset>
    <legend> <h3> ${i18n`Editing`}</h3> </legend>
    <label for='toggleAutoRender'>${i18n`auto render after typing stops`}
      <input id='toggleAutoRender' type='checkbox' checked=${state.design.autoRenderAfterTyping} />
    </label>
    <label for='editorFontSize'>${i18n`editor font size`}
      <input id='editorFontSize' type='range' min='12' max='20' step='1' value=${state.design.editorFontSize || 14} />
    </label>
    <label for='toggleEditorLineWrap'>${i18n`line wrapping`}
      <input id='toggleEditorLineWrap' type='checkbox' checked=${state.design.editorLineWrap === undefined ? true : state.design.editorLineWrap} />
    </label>
  </fieldset>

  <fieldset>
    <legend> <h3> ${i18n`Rendering`}</h3> </legend>
    <label for='toggleSharpRendering'>${i18n`sharp rendering`}
      <input id='toggleSharpRendering' type='checkbox' checked=${state.design.sharpRendering} />
    </label>
    <label for='toggleLowPowerMode'>${i18n`low power mode`}
      <input id='toggleLowPowerMode' type='checkbox' checked=${state.design.lowPowerMode} />
    </label>
  </fieldset>

  ${shortcuts}

</section>`
}

module.exports = options
