const html = require('nanohtml')

/*
 * The error panel: the error of the evaluation, with the line number and a
 * one tap "Ask AI to fix".
 */

const errorPanel = (state, i18n) => {
  const status = state.status || {}
  const error = status.error
  if (!error) return ''

  let where = ''
  if (error.lineNumber) where = `line ${error.lineNumber}`
  if (error.fileName && !error.fileName.startsWith('blob')) where = `${error.fileName} ${where}`.trim()

  const message = error.message || error.name || 'unknown error'

  return html`
  <div class='errorPanel' role='alert'>
    <div class='errorPanelHeader'>
      <span class='errorPanelTitle'>${i18n.translate('error')}</span>
      ${where ? html`<span class='errorPanelWhere'>${where}</span>` : ''}
      <button type='button' id='askAiToFixBtn' class='errorPanelButton'>${i18n.translate('ask AI to fix')}</button>
    </div>
    <div class='errorPanelMessage'>${message}</div>
    ${error.stack ? html`<details class='errorPanelStack'><summary>${i18n.translate('details')}</summary><pre>${error.stack}</pre></details>` : ''}
  </div>`
}

module.exports = errorPanel
