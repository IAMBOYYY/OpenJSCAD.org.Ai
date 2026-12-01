const html = require('nanohtml')

/*
 * A bottom sheet, used for the panels of the mobile interface.
 * The sheet can be dragged, and snaps to 35%, 70% or 95% of the screen.
 */

const SNAPS = [0.35, 0.7, 0.95]
const CLOSED = 0.02

const closestSnap = (height, viewportHeight) => {
  let best = SNAPS[0]
  let distance = Infinity
  SNAPS.forEach((snap) => {
    const delta = Math.abs(snap * viewportHeight - height)
    if (delta < distance) {
      distance = delta
      best = snap
    }
  })
  return best
}

const createSheet = (options) => {
  const opts = options || {}
  const title = opts.title || ''
  const onClose = opts.onClose

  const element = html`
    <div class='sheet' id='${opts.id || 'sheet'}'>
      <div class='sheetBackdrop'></div>
      <div class='sheetPanel' role='dialog' aria-modal='true' aria-label='${title}'>
        <div class='sheetHandle' title='drag'></div>
        <div class='sheetHeader'>
          <h3 class='sheetTitle'>${title}</h3>
          <button type='button' class='sheetClose' aria-label='close'>✕</button>
        </div>
        <div class='sheetContent'></div>
      </div>
    </div>`

  const panel = element.querySelector('.sheetPanel')
  const content = element.querySelector('.sheetContent')
  const titleElement = element.querySelector('.sheetTitle')
  const handle = element.querySelector('.sheetHandle')

  let currentSnap = opts.snap || 0.7
  let dragStartY = 0
  let dragStartHeight = 0
  let dragging = false

  const applyHeight = (ratio) => {
    currentSnap = ratio
    panel.style.height = `${Math.round(ratio * 100)}%`
  }

  const open = () => {
    element.classList.add('open')
    element.setAttribute('aria-hidden', 'false')
    applyHeight(currentSnap)
    if (typeof opts.onOpen === 'function') opts.onOpen(content)
  }

  const close = () => {
    element.classList.remove('open')
    element.setAttribute('aria-hidden', 'true')
    if (typeof onClose === 'function') onClose()
  }

  const setTitle = (value) => {
    titleElement.textContent = value
  }

  const setContent = (value) => {
    content.innerHTML = ''
    content.appendChild(value)
  }

  element.querySelector('.sheetClose').onclick = () => close()
  element.querySelector('.sheetBackdrop').onclick = () => close()

  handle.addEventListener('pointerdown', (event) => {
    dragging = true
    dragStartY = event.clientY
    dragStartHeight = panel.getBoundingClientRect().height
    handle.setPointerCapture(event.pointerId)
  })

  handle.addEventListener('pointermove', (event) => {
    if (!dragging) return
    const viewportHeight = window.innerHeight
    const height = dragStartHeight - (event.clientY - dragStartY)
    const ratio = Math.min(0.95, Math.max(CLOSED, height / viewportHeight))
    applyHeight(ratio)
  })

  const endDrag = (event) => {
    if (!dragging) return
    dragging = false
    if (handle.hasPointerCapture && event.pointerId !== undefined) {
      try {
        handle.releasePointerCapture(event.pointerId)
      } catch (e) {
        // ignore
      }
    }
    const viewportHeight = window.innerHeight
    const height = panel.getBoundingClientRect().height
    if (height / viewportHeight <= 0.2) {
      close()
      return
    }
    applyHeight(closestSnap(height, viewportHeight))
  }

  handle.addEventListener('pointerup', endDrag)
  handle.addEventListener('pointercancel', endDrag)

  if (typeof document !== 'undefined' && !document.body.contains(element)) {
    document.body.appendChild(element)
  }

  return { element, content, open, close, setTitle, setContent }
}

module.exports = { createSheet, SNAPS }
