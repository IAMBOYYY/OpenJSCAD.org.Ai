const { merge, empty } = require('most')
const { pointsOf, touchCount, isPoint } = require('./utils')

/* the CustomEvent of the window we dispatch on (a global from another
 * realm, e.g. Node in tests, is rejected by the window) */
const windowCustomEvent = () => {
  if (typeof window !== 'undefined' && typeof window.CustomEvent === 'function') return window.CustomEvent
  if (typeof CustomEvent !== 'undefined') return CustomEvent
  return undefined
}

/* two fingers with usable coordinates are required */
const arePoints = (points) => points.length >= 2 && isPoint(points[0]) && isPoint(points[1])

const pinchZooms = ({ touchStarts$, touchMoves$, touchEnds$ }, settings) => {
  const { pixelRatio, pinchThreshold } = settings
  // generic custom gesture handling
  // very very vaguely based on http://stackoverflow.com/questions/11183174/simplest-way-to-detect-a-pinch
  return touchStarts$
    .filter((t) => touchCount(t) === 2)
    .flatMap((ts) => {
      const startPoints = pointsOf(ts)
      // the event does not provide two fingers : the pinch is ignored
      if (!arePoints(startPoints)) return empty()

      const startX1 = startPoints[0].pageX * pixelRatio
      const startY1 = startPoints[0].pageY * pixelRatio

      const startX2 = startPoints[1].pageX * pixelRatio
      const startY2 = startPoints[1].pageY * pixelRatio

      const startDist = ((startX1 - startX2) * (startX1 - startX2)) + ((startY1 - startY2) * (startY1 - startY2))

      return touchMoves$
        .tap((e) => e.preventDefault())
        .filter((t) => touchCount(t) === 2)
        .filter((t) => arePoints(pointsOf(t)))
        .tap((e) => {
          // console.log("pinch started");
          const StartedEvent = windowCustomEvent()
          if (StartedEvent) {
            const pinchStarted = new StartedEvent('pinchStarted', {
              detail: true
            })

            window.dispatchEvent(pinchStarted)
          }
        })
        .map((e) => {
          const points = pointsOf(e)
          const curX1 = points[0].pageX * pixelRatio
          const curY1 = points[0].pageY * pixelRatio

          const curX2 = points[1].pageX * pixelRatio
          const curY2 = points[1].pageY * pixelRatio

          const currentDist = ((curX1 - curX2) * (curX1 - curX2)) + ((curY1 - curY2) * (curY1 - curY2))
          return currentDist
        })
        .loop((prev, cur) => {
          if (prev) {
            if (Math.abs(cur - prev) < pinchThreshold) {
              return { seed: cur, value: undefined }
            }
            return { seed: cur, value: cur - prev }
          }
          return { seed: cur, value: cur - startDist }
        }, undefined)
        .filter((x) => x !== undefined)
        .map((x) => x * 0.000003) // arbitrary, in order to harmonise desktop /mobile up to a point
        /* .map(function (e) {
          const scale = e > 0 ? Math.sqrt(e) : -Math.sqrt(Math.abs(e))
          return scale
        }) */
        .takeUntil(touchEnds$.tap((e) => {
          // console.log("pinch ended");
          const EndedEvent = windowCustomEvent()
          if (EndedEvent) {
            const pinchEnded = new EndedEvent('pinchEnded', {
              detail: true
            })

            window.dispatchEvent(pinchEnded)
          }
        }))
    })
}

/*
 * Two fingers dragging together : pan (move the view along X and Y).
 * The midpoint of the two fingers is tracked, with the same delta
 * convention as the one-finger drags (x = previous - current).
 * Pinching at the same time still zooms (pinchZooms above).
 */
const twoFingerPans = ({ touchStarts$, touchMoves$, touchEnds$ }, settings) => {
  const { pixelRatio } = settings
  return touchStarts$
    .filter((t) => touchCount(t) === 2)
    .flatMap((ts) => {
      const startPoints = pointsOf(ts)
      if (!arePoints(startPoints)) return empty()
      let prevX = ((startPoints[0].pageX + startPoints[1].pageX) / 2) * pixelRatio
      let prevY = ((startPoints[0].pageY + startPoints[1].pageY) / 2) * pixelRatio
      return touchMoves$
        .filter((t) => touchCount(t) === 2)
        .filter((t) => arePoints(pointsOf(t)))
        .map((e) => {
          const points = pointsOf(e)
          const curX = ((points[0].pageX + points[1].pageX) / 2) * pixelRatio
          const curY = ((points[0].pageY + points[1].pageY) / 2) * pixelRatio
          const delta = { x: prevX - curX, y: curY - prevY }
          prevX = curX
          prevY = curY
          return { delta, type: 'touch', fingers: 2 }
        })
        .takeUntil(touchEnds$)
    })
}

const zooms = ({ touchStarts$, touchMoves$, touchEnds$, wheel$ }, settings) => {
  const zooms$ = merge(
    pinchZooms({ touchStarts$, touchMoves$, touchEnds$ }, settings), // for Android (no gestureXX events)
    wheel$
  )
    .map((x) => x * settings.zoomMultiplier)
  return zooms$
}

module.exports = { pinchZooms, twoFingerPans, zooms }
