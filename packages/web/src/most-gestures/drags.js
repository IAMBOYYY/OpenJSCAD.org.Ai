const { merge, empty } = require('most')
const { pointOf, hasPoint, touchCount } = require('./utils')

let isPinching = false

if (typeof window !== 'undefined') {
  window.addEventListener('pinchStarted', (e) => {
    // console.log("received pinch started");
    isPinching = true
  })

  window.addEventListener('pinchEnded', (e) => {
    // console.log("received pinch ended");
    isPinching = false
  })
}

// based on http://jsfiddle.net/mattpodwysocki/pfCqq/
const mouseDrags = (mouseDowns$, mouseUps, mouseMoves, settings) => {
  const { pixelRatio } = settings
  return mouseDowns$.flatMap((md) => {
    // calculate offsets when mouse down
    const startPoint = pointOf(md)
    if (!hasPoint(md)) return empty()
    const startX = startPoint.pageX * pixelRatio
    const startY = startPoint.pageY * pixelRatio
    // Calculate delta with mousemove until mouseup
    let prevX = startX
    let prevY = startY

    return mouseMoves
      .filter((e) => hasPoint(e))
      .map((e) => {
        const point = pointOf(e)
        const curX = point.pageX * pixelRatio
        const curY = point.pageY * pixelRatio

        const delta = {
          left: curX - startX,
          top: curY - startY,
          x: prevX - curX,
          y: curY - prevY
        }

        prevX = curX
        prevY = curY

        const normalized = { x: curX, y: curY }
        return { originalEvents: [e], delta, normalized, type: 'mouse' }
      })
      .takeUntil(mouseUps)
  })
}

const touchDrags = (touchStarts$, touchEnds$, touchMoves$, settings) => {
  const { pixelRatio } = settings
  return touchStarts$
    // 2020-09 FIX
    .filter((t) => (touchCount(t) === 1 || touchCount(t) === 3)) // length 2 is pinch (zoom)
    // 2020-09 FIX
    .flatMap((e) => {
      const startPoint = pointOf(e)
      // the event does not provide any usable point : the drag is ignored
      if (!hasPoint(e)) return empty()

      const startX = startPoint.pageX * pixelRatio
      const startY = startPoint.pageY * pixelRatio

      let prevX = startX
      let prevY = startY

      return touchMoves$
        .takeWhile((e) => isPinching === false)
        .filter((e) => hasPoint(e))
        .map((e) => {
          const point = pointOf(e)
          const curX = point.pageX * pixelRatio
          const curY = point.pageY * pixelRatio

          const delta = {
            left: curX - startX,
            top: curY - startY,
            x: prevX - curX,
            y: curY - prevY
          }

          prevX = curX
          prevY = curY

          const normalized = { x: curX, y: curY }
          return { originalEvents: [e], delta, normalized, type: 'touch' }
        })
        .takeUntil(touchEnds$)
    })
}

/* drag move interactions press & move(continuously firing)
*/
const drags = ({ mouseDowns$, mouseUps$, mouseMoves$, touchStarts$, touchEnds$, longTaps$, touchMoves$ }, settings) => {
  // 2020-09 FIX
  // touchMoves$ = touchMoves$.filter(t => t.touches.length === 1)
  // 2020-09 FIX
  const drags$ = merge(
    mouseDrags(mouseDowns$, mouseUps$, mouseMoves$, settings),
    touchDrags(touchStarts$, touchEnds$, touchMoves$, settings)
  )
  // .merge(merge(touchEnds$, mouseUps$).map(undefined))
  // .tap(e=>console.log('dragMoves',e))

  // .takeUntil(longTaps$) // .repeat() // no drag moves if there is a context action already taking place

  return drags$
}

module.exports = { mouseDrags, touchDrags, drags }
