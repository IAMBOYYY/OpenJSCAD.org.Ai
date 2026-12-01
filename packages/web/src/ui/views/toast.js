const html = require('nanohtml')

let container
let currentTimer

/*
 * Create (once) the toast container, outside of the morphed application tree,
 * so that toasts are never removed by a re-render.
 */
const ensureContainer = () => {
  if (container && document.body.contains(container)) return container
  container = html`<div id='toastContainer' role='status' aria-live='polite'></div>`
  document.body.appendChild(container)
  return container
}

/*
 * Show a short lived message.
 * @param {String} message the text to display
 * @param {String} type one of info, success, error
 */
const showToast = (message, type) => {
  const kind = type || 'info'
  const el = ensureContainer()
  const toast = html`<div class='toast ${kind}'>${message}</div>`
  el.appendChild(toast)
  if (currentTimer) clearTimeout(currentTimer)
  currentTimer = setTimeout(() => {
    if (toast.parentNode) toast.parentNode.removeChild(toast)
  }, kind === 'error' ? 6000 : 2500)
  return toast
}

module.exports = { showToast }
