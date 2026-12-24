const test = require('ava')
const path = require('path')

/*
 * Integration tests of the 3d viewer : the real cameras, controls and
 * entitiesFromSolids are used ; only the regl layer (WebGL) is mocked, and
 * the animation frames are pumped by hand (no timers).
 *
 * They guard against the historical bugs : the viewer which stops rendering
 * after an error, the preset views which crash on unknown names, and the
 * perspective/orthographic switch which destroyed the camera.
 */

// ---------- DOM ----------
const browserEnv = require('browser-env')
browserEnv()

const fakeGL = new Proxy({}, {
  get: (target, prop) => {
    if (prop === 'canvas') return {}
    if (typeof prop === 'string' && /^[A-Z0-9_]+$/.test(prop)) return 1
    return () => null
  }
})
window.HTMLCanvasElement.prototype.getContext = function (type) {
  if (String(type).indexOf('webgl') !== -1) return fakeGL
  return null
}
window.HTMLCanvasElement.prototype.getBoundingClientRect = function () {
  return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0 }
}
window.devicePixelRatio = 1
Object.defineProperty(document, 'hidden', { value: false, configurable: true })

// browser-env MouseEvents have no pageX/pageY : map them to clientX/clientY
if (window.MouseEvent && window.MouseEvent.prototype && window.MouseEvent.prototype.pageX === undefined) {
  Object.defineProperty(window.MouseEvent.prototype, 'pageX', {
    get: function () { return (this.clientX || 0) + (window.pageXOffset || 0) },
    configurable: true
  })
  Object.defineProperty(window.MouseEvent.prototype, 'pageY', {
    get: function () { return (this.clientY || 0) + (window.pageYOffset || 0) },
    configurable: true
  })
}

// requestAnimationFrame is a queue, pumped by hand : no timers, tests stay fast
let rafQueue = []
window.requestAnimationFrame = (fn) => { rafQueue.push(fn); return rafQueue.length }
global.requestAnimationFrame = window.requestAnimationFrame

const pumpFrames = (n) => {
  for (let i = 0; i < n; i++) {
    const queue = rafQueue
    rafQueue = []
    queue.forEach((fn) => fn(Date.now()))
  }
}

// ---------- fake regl ----------
const draws = []
const fakeRegl = () => (params) => {
  // snapshot the camera at draw time : the live camera keeps changing
  draws.push({
    camera: params && params.camera
      ? {
          position: Array.from(params.camera.position || []),
          target: Array.from(params.camera.target || []),
          view: Array.from(params.camera.view || []),
          projection: Array.from(params.camera.projection || [])
        }
      : undefined
  })
}
fakeRegl.buffer = () => ({})
fakeRegl.elements = () => ({})
fakeRegl.clear = () => {}
fakeRegl.poll = () => {}
fakeRegl.limits = { lineWidthDims: [1, 1] }
fakeRegl.context = () => ({})

const reglPath = require.resolve('regl', { paths: [path.join(__dirname, '../../../../utils/regl-renderer')] })
require.cache[reglPath] = { id: reglPath, filename: reglPath, loaded: true, exports: () => fakeRegl }

// ---------- the viewer ----------
const viewer = require('./viewer')
const i18nFake = (x) => x
i18nFake.translate = (x) => x

// the gestures are attached once (during the setup) : the events must go to
// the canvas of the FIRST call
let gestureTarget

const makeState = () => ({
  design: {
    name: 'test',
    solids: [],
    quality: 1,
    sharpRendering: false,
    lowPowerMode: false
  },
  viewer: {
    rendering: { background: [1, 1, 1, 1], meshColor: [0, 0.6, 1, 1], autoRotate: false, autoZoom: true },
    grid: { show: true, color: [1, 1, 1, 0.1] },
    axes: { show: true },
    camera: { position: '', projectionType: 'perspective' }
  },
  themes: {
    themeSettings: {
      viewer: {
        rendering: { background: [1, 1, 1, 1], meshColor: [0, 0.6, 1, 1] },
        grid: { color: [0, 0, 0, 0.1], subColor: [0, 0, 1, 0.5] }
      }
    }
  },
  status: {}
})

// the camera used at the last draw (snapshotted at draw time)
const lastCamera = () => {
  for (let i = draws.length - 1; i >= 0; i--) {
    if (draws[i] && draws[i].camera) return draws[i].camera
  }
  return undefined
}

// simulate a drag on the viewer (the gestures need mouse events with points)
const drag = async (el, from, to) => {
  const mouse = (type, x, y) => {
    const evt = new window.MouseEvent(type, {
      bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0
    })
    // browser-env MouseEvents have no pageX/pageY : set them on the instance
    Object.defineProperty(evt, 'pageX', { value: x, configurable: true })
    Object.defineProperty(evt, 'pageY', { value: y, configurable: true })
    return evt
  }
  el.dispatchEvent(mouse('mousedown', from[0], from[1]))
  for (let i = 1; i <= 5; i++) {
    el.dispatchEvent(mouse('mousemove', from[0] + (to[0] - from[0]) * i / 5, from[1] + (to[1] - from[1]) * i / 5))
  }
  el.dispatchEvent(mouse('mouseup', to[0], to[1]))
  // the gesture streams process the events asynchronously : let them settle
  await new Promise((resolve) => setTimeout(resolve, 10))
}

const allFinite = (values) => Array.from(values || []).every((x) => typeof x !== 'number' || isFinite(x))

test.beforeEach((t) => {
  draws.length = 0
})

test.serial('the viewer renders the solids', async (t) => {
  const state = makeState()
  const { cube } = require('@jscad/modeling').primitives
  state.design.solids = [cube({ size: 10 })]

  const el = viewer(state, i18nFake)
  gestureTarget = el // the gestures are attached to the first canvas
  t.truthy(el)
  await pumpFrames(2)
  viewer(state, i18nFake) // solids known
  viewer(state, i18nFake) // entities generated
  await pumpFrames(2)

  t.true(draws.length > 0)
  const camera = lastCamera()
  t.truthy(camera)
  t.true(allFinite(camera.position))
  t.true(allFinite(camera.view))
  t.true(allFinite(camera.projection))
})

test.serial('the preset views move the camera (and survive unknown names)', async (t) => {
  const state = makeState()
  const el = viewer(state, i18nFake)
  t.truthy(el)
  await pumpFrames(1)

  state.viewer.camera.position = 'top'
  viewer(state, i18nFake)
  await pumpFrames(2)
  let camera = lastCamera()
  t.true(camera.position[2] > 0, 'top view : the camera is above the target')
  t.true(Math.abs(camera.position[0]) < 1 && Math.abs(camera.position[1]) < 1, 'top view : the camera is at the pole')

  // the request is consumed : the state must not block the next updates
  t.is(state.viewer.camera.position, '')

  // an unknown view name must neither crash nor poison the state
  state.viewer.camera.position = 'iso'
  t.notThrows(() => viewer(state, i18nFake))
  t.is(state.viewer.camera.position, '')
  await pumpFrames(2)
  camera = lastCamera()
  t.true(allFinite(camera.position))
  t.true(allFinite(camera.view))

  state.viewer.camera.position = 'front'
  viewer(state, i18nFake)
  await pumpFrames(2)
  camera = lastCamera()
  t.true(camera.position[1] > 0, 'front view applied after the unknown one')
})

test.serial('the projection switch keeps a working camera', async (t) => {
  const state = makeState()
  const el = viewer(state, i18nFake)
  t.truthy(el)
  await pumpFrames(1)

  // perspective -> orthographic
  state.viewer.camera.projectionType = 'orthographic'
  t.notThrows(() => viewer(state, i18nFake))
  await pumpFrames(3)
  let camera = lastCamera()
  t.truthy(camera, 'still drawing in orthographic')
  t.true(allFinite(camera.projection), 'the orthographic projection is finite')
  t.true(allFinite(camera.view))
  t.true(allFinite(camera.position))

  // preset views work in orthographic
  state.viewer.camera.position = 'top'
  viewer(state, i18nFake)
  await pumpFrames(2)
  camera = lastCamera()
  t.true(camera.position[2] > 0, 'top view applied in orthographic')

  // orthographic -> perspective
  state.viewer.camera.projectionType = 'perspective'
  t.notThrows(() => viewer(state, i18nFake))
  await pumpFrames(3)
  camera = lastCamera()
  t.truthy(camera, 'still drawing in perspective')
  t.true(allFinite(camera.projection), 'the perspective projection is finite')
  t.true(allFinite(camera.view))

  // solids are still drawn after all the switches
  const { cube } = require('@jscad/modeling').primitives
  state.design.solids = [cube({ size: 30 })]
  viewer(state, i18nFake)
  viewer(state, i18nFake)
  await pumpFrames(2)
  camera = lastCamera()
  t.true(allFinite(camera.position))
})

test.serial('the rendered camera follows the real one after a projection switch', async (t) => {
  const state = makeState()
  const el = viewer(state, i18nFake)
  t.truthy(el)
  await pumpFrames(1)

  state.viewer.camera.projectionType = 'orthographic'
  viewer(state, i18nFake)
  await pumpFrames(2)

  // the top view must reach the RENDERED camera (the renderer must not keep
  // drawing with the stale camera of the previous projection)
  state.viewer.camera.position = 'top'
  viewer(state, i18nFake)
  await pumpFrames(2)
  const camera = lastCamera()
  t.truthy(camera)
  t.true(Math.abs(camera.position[0]) < 1, `x is at the pole (got ${camera.position[0]})`)
  t.true(Math.abs(camera.position[1]) < 1, `y is at the pole (got ${camera.position[1]})`)
  t.true(camera.position[2] > 0, `z is above the target (got ${camera.position[2]})`)
})

test.serial('the view can be rotated after a preset view (no sticking)', async (t) => {
  const state = makeState()
  const el = viewer(state, i18nFake)
  t.truthy(el)
  await pumpFrames(1)

  // park at the pole (the 'stuck' case)
  state.viewer.camera.position = 'top'
  viewer(state, i18nFake)
  await await pumpFrames(2)
  const before = lastCamera()
  t.truthy(before)

  // drag to rotate : the camera or the view must change
  await drag(gestureTarget, [400, 300], [520, 380])
  await await pumpFrames(3)
  const after = lastCamera()
  t.truthy(after)

  const positionMoved = JSON.stringify(before.position) !== JSON.stringify(after.position)
  const viewMoved = JSON.stringify(before.view) !== JSON.stringify(after.view)
  t.true(positionMoved || viewMoved, 'the view is stuck after the preset')

  // and the same in orthographic
  state.viewer.camera.projectionType = 'orthographic'
  viewer(state, i18nFake)
  await await pumpFrames(2)
  state.viewer.camera.position = 'top'
  viewer(state, i18nFake)
  await await pumpFrames(2)
  const beforeOrtho = lastCamera()
  await drag(gestureTarget, [400, 300], [500, 360])
  await await pumpFrames(3)
  const afterOrtho = lastCamera()
  const orthoMoved = JSON.stringify(beforeOrtho.position) !== JSON.stringify(afterOrtho.position) ||
    JSON.stringify(beforeOrtho.view) !== JSON.stringify(afterOrtho.view)
  t.true(orthoMoved, 'the view is stuck in orthographic')
})

// ---------- moving the view along X/Y/Z ----------

const movedFrom = (before, after) =>
  Math.abs(before[0] - after[0]) > 1e-6 ||
  Math.abs(before[1] - after[1]) > 1e-6 ||
  Math.abs(before[2] - after[2]) > 1e-6

const settleWithSolids = async () => {
  const state = makeState()
  const { cube } = require('@jscad/modeling').primitives
  state.design.solids = [cube({ size: 10 })]
  viewer(state, i18nFake)
  await pumpFrames(2)
  viewer(state, i18nFake)
  viewer(state, i18nFake)
  await pumpFrames(2)
  return lastCamera()
}

const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 10))
  await pumpFrames(3)
  return lastCamera()
}

test.serial('right-drag pans the view (moves along X/Y)', async (t) => {
  const before = await settleWithSolids()
  const mouse = (type, x, y) => {
    const evt = new window.MouseEvent(type, {
      bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2, buttons: 2
    })
    Object.defineProperty(evt, 'pageX', { value: x, configurable: true })
    Object.defineProperty(evt, 'pageY', { value: y, configurable: true })
    return evt
  }
  gestureTarget.dispatchEvent(mouse('mousedown', 400, 300))
  for (let i = 1; i <= 5; i++) {
    gestureTarget.dispatchEvent(mouse('mousemove', 400 + i * 20, 300 + i * 12))
  }
  gestureTarget.dispatchEvent(mouse('mouseup', 500, 360))
  const after = await settle()
  t.truthy(after)
  t.true(movedFrom(before.target, after.target), 'panning moves the camera target')
  t.true(allFinite(after.position) && allFinite(after.target))
})

test.serial('two-finger drag pans the view', async (t) => {
  const before = await settleWithSolids()
  const touch = (type, points) => {
    const evt = new window.Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(evt, 'touches', { value: points, configurable: true })
    Object.defineProperty(evt, 'changedTouches', { value: points, configurable: true })
    return evt
  }
  const at = (cx, cy) => [{ pageX: cx - 50, pageY: cy }, { pageX: cx + 50, pageY: cy }]
  gestureTarget.dispatchEvent(touch('touchstart', at(150, 150)))
  gestureTarget.dispatchEvent(touch('touchmove', at(200, 180)))
  gestureTarget.dispatchEvent(touch('touchmove', at(260, 220)))
  gestureTarget.dispatchEvent(touch('touchend', []))
  const after = await settle()
  t.truthy(after)
  t.true(movedFrom(before.target, after.target), 'two-finger drag moves the camera target')
  t.true(allFinite(after.position) && allFinite(after.target))
})

test.serial('the arrow keys move the view, + zooms, 0 fits', async (t) => {
  const before = await settleWithSolids()
  const key = (value) => {
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }))
  }
  key('ArrowRight')
  let after = await settle()
  t.true(movedFrom(before.target, after.target), 'ArrowRight pans')

  const beforeZoom = lastCamera()
  key('+')
  after = await settle()
  const dist = (cam) => Math.hypot(cam.position[0] - cam.target[0], cam.position[1] - cam.target[1], cam.position[2] - cam.target[2])
  t.true(dist(after) < dist(beforeZoom), '+ zooms in (along Z)')

  key('0')
  after = await settle()
  t.true(allFinite(after.position) && allFinite(after.target), 'fit keeps a finite camera')
})

test.serial('arrow keys typed in an input do not move the view', async (t) => {
  const before = await settleWithSolids()
  const input = document.createElement('input')
  document.body.appendChild(input)
  input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
  const after = await settle()
  document.body.removeChild(input)
  t.false(movedFrom(before.target, after.target), 'typing in a field must not pan')
})
