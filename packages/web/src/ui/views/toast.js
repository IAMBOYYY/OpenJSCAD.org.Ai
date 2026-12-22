/*
 * Toasts : short lived messages ("Saved", "Rendered in 1.2 s", ...).
 *
 * Every toast has its OWN removal timer. (They used to share a single
 * timer: showing a new toast cancelled the removal of the previous ones,
 * so after a save followed by a render the first toasts stayed on screen
 * forever.) A toast fades out before being removed from the container.
 */

const html = require('nanohtml')

const FADE_MS = 350
const INFO_MS = 3000
const ERROR_MS = 6000
const ACTION_MS = 8000

let container
const timers = new WeakMap()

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

const dismissToast = (toast) => {
  const timer = timers.get(toast)
  if (timer) {
    clearTimeout(timer)
    timers.delete(toast)
  }
  if (!toast.parentNode || toast.classList.contains('leaving')) return
  toast.classList.add('leaving')
  setTimeout(() => {
    if (toast.parentNode) toast.parentNode.removeChild(toast)
  }, FADE_MS)
}

const armTimer = (toast, delay) => {
  timers.set(toast, setTimeout(() => dismissToast(toast), delay))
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
  armTimer(toast, kind === 'error' ? ERROR_MS : INFO_MS)
  return toast
}

/*
 * Show a message with a single action, for example to restore a draft.
 * @param {String} message the text to display
 * @param {String} label the label of the action
 * @param {Function} onClick the action
 */
const showToastWithAction = (message, label, onClick) => {
  const el = ensureContainer()
  const button = html`<button type='button' class='toastAction'>${label}</button>`
  const toast = html`<div class='toast info'>${message} ${button}</div>`
  el.appendChild(toast)
  button.onclick = () => {
    dismissToast(toast)
    if (typeof onClick === 'function') onClick()
  }
  armTimer(toast, ACTION_MS)
  return toast
}

module.exports = { showToast, showToastWithAction }
