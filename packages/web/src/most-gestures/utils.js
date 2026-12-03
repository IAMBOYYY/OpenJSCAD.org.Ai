const { empty, continueWith } = require('most')

// for most.js
const repeat = (n, stream) => n === 0
  ? empty()
  : n === 1
    ? stream
    : continueWith(() => repeat(n - 1, stream), stream)

// see https://github.com/cujojs/most/issues/20

// this is in another package/module normally
const preventDefault = (event) => {
  event.preventDefault()
  return event
}

/* determine if distance was 'enough' to consider it a ...movement */
const isMoving = (moveDelta, deltaSqr) => true
// {
//   let distSqr = (moveDelta.x * moveDelta.x + moveDelta.y * moveDelta.y)
//   let isMoving = (distSqr > deltaSqr)
//   return isMoving
// }

const normalizeWheel = (event) => {
  let delta = { x: 0, y: 0 }
  if (event.wheelDelta) { // WebKit / Opera / Explorer 9
    delta = event.wheelDelta
  } else if (event.detail) { // Firefox older
    delta = -event.detail
  } else if (event.deltaY) { // Firefox
    delta = -event.deltaY
  }
  delta = delta >= 0 ? 1 : -1
  return delta
}

const exists = (data) => data !== null && data !== undefined

/*
 * The point (x,y) of an event.
 * A touch event has an empty list of touches when the finger is lifted,
 * so the changed touches must be used as well.
 * The event itself is returned as a last resort (mouse events).
 */
const pointOf = (e) => (e && e.changedTouches && e.changedTouches[0]) || (e && e.touches && e.touches[0]) || e

/*
 * All the points of an event (ie all the fingers which are on the screen).
 * The changed touches are used when the event does not provide any touch.
 */
const pointsOf = (e) => {
  if (!e) return []
  const touches = e.touches ? Array.prototype.slice.call(e.touches) : []
  const changed = e.changedTouches ? Array.prototype.slice.call(e.changedTouches) : []
  return touches.length >= changed.length ? touches : changed
}

/*
 * The number of fingers involved in an event.
 */
const touchCount = (e) => {
  if (!e) return 0
  if (e.touches && e.touches.length) return e.touches.length
  if (e.changedTouches && e.changedTouches.length) return e.changedTouches.length
  return 0
}

/*
 * True if the point provides usable coordinates.
 */
const isPoint = (point) => !!point && typeof point.pageX === 'number' && typeof point.pageY === 'number'

/*
 * True if the event provides a usable point.
 * Mouse events are always accepted : their coordinates may be undefined.
 * Touch events are accepted only when a finger (or the changed finger) is known.
 */
const hasPoint = (e) => {
  if (!e) return false
  if (!e.touches && !e.changedTouches) return true
  return isPoint(pointOf(e))
}

module.exports = { repeat, preventDefault, isMoving, normalizeWheel, exists, pointOf, pointsOf, touchCount, isPoint, hasPoint }
