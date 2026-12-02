const html = require('nanohtml')

/*
 * The "More" panel: load project, export, themes, language and the other
 * settings which do not fit on a small screen.
 */

const morePanel = (state, i18n) => {
  const languages = (state.languages && state.languages.available ? state.languages.available : []).map((language) => {
    const selected = state.languages.active === language.code
    return html`<option value='${language.code}' selected=${selected}>${i18n.translate(language.fullName)}</option>`
  })

  const themes = Object.entries((state.themes && state.themes.available) || {}).map((theme) => {
    const value = theme[0]
    const name = theme[1].name
    const selected = state.themes.active === value
    return html`<option value='${value}' selected=${selected}>${name}</option>`
  })

  const availableExportFormats = (state.io && state.io.availableExportFormats) || []
  const formatsList = availableExportFormats
    .map(({ name, displayName }) => {
      const selected = state.io.exportFormat ? state.io.exportFormat.toLowerCase() === name.toLowerCase() : undefined
      return html`<option value=${name} selected='${selected}'>${i18n.translate(displayName)}</option>`
    })

  const exportAvailable = availableExportFormats.length > 0
  const quality = (state.design && state.design.qualityPreset) || 'high'

  return html`
  <section class='popup-menu' id='more' style='visibility:${state.activeTool === 'more' ? 'visible' : 'hidden'}; color:var(--panel-text, inherit)'>

    <fieldset>
      <legend><h3>${i18n`Project`}</h3></legend>
      <input type="file" id="fileLoader" multiple webkitdirectory mozdirectory msdirectory odirectory directory />
      <label for="fileLoader">${i18n`load project`}</label>
      <button id='openProjectsBtnMore' type='button'>${i18n`projects`}</button>
    </fieldset>

    <fieldset>
      <legend><h3>${i18n`Quality`}</h3></legend>
      <label for='qualitySelect'>${i18n`quality`}</label>
      <select id='qualitySelect'>
        <option value='draft' selected=${quality === 'draft'}>${i18n`draft`} (0.35)</option>
        <option value='medium' selected=${quality === 'medium'}>${i18n`medium`} (0.6)</option>
        <option value='high' selected=${quality === 'high'}>${i18n`high`} (1.0)</option>
        <option value='custom' selected=${quality === 'custom'}>${i18n`custom`} (${state.design.quality})</option>
      </select>
    </fieldset>

    <fieldset>
      <legend><h3>${i18n`export`}</h3></legend>
      <span id='exports' style='visibility:${exportAvailable ? 'visible' : 'hidden'}'>
        <select id='exportFormats'>${formatsList}</select>
        <input type='button' value="${i18n`export`}" id="exportBtn"/>
      </span>
      <button id='openExportSheetBtn' type='button'>${i18n`export`}...</button>
    </fieldset>

    <fieldset>
      <legend><h3>${i18n`screenshot`}</h3></legend>
      <button id='screenshotBtn' type='button'>${i18n`screenshot`}</button>
      <button id='screenshotToAiBtn' type='button'>${i18n`screenshot`} &rarr; AI</button>
    </fieldset>

    <fieldset>
      <legend><h3>${i18n`Themes`}</h3></legend>
      <select id='themeSwitcher'>${themes}</select>
    </fieldset>

    <fieldset>
      <legend><h3>${i18n`Languages`}</h3></legend>
      <select id='languageSwitcher'>${languages}</select>
    </fieldset>

    <fieldset>
      <legend><h3>${i18n`Rendering`}</h3></legend>
      <label for='toggleAutoReload'>${i18n`auto reload`}
        <input type='checkbox' id='toggleAutoReload' checked=${state.design.autoReload}/>
      </label>
    </fieldset>

    <div class='moreButtons'>
      <button id='moreOptionsBtn' type='button'>${i18n`options`}</button>
      <button id='moreHelpBtn' type='button'>${i18n`help`}</button>
    </div>
  </section>`
}

module.exports = morePanel
