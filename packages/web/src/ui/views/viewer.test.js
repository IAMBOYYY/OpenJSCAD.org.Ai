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
const fakeRegl = () => (params) => { draws.push(params) }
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

// the camera used at the last draw
const lastCamera = () => {
  for (let i = draws.length - 1; i >= 0; i--) {
    if (draws[i] && draws[i].camera) return draws[i].camera
  }
  return undefined
}

const allFinite = (values) => Array.from(values || []).every((x) => typeof x !== 'number' || isFinite(x))

test.beforeEach((t) => {
  draws.length = 0
})

test.serial('the viewer renders the solids', (t) => {
  const state = makeState()
  const { cube } = require('@jscad/modeling').primitives
  state.design.solids = [cube({ size: 10 })]

  const el = viewer(state, i18nFake)
  t.truthy(el)
  pumpFrames(2)
  viewer(state, i18nFake) // solids known
  viewer(state, i18nFake) // entities generated
  pumpFrames(2)

  t.true(draws.length > 0)
  const camera = lastCamera()
  t.truthy(camera)
  t.true(allFinite(camera.position))
  t.true(allFinite(camera.view))
  t.true(allFinite(camera.projection))
})

test.serial('the preset views move the camera (and survive unknown names)', (t) => {
  const state = makeState()
  const el = viewer(state, i18nFake)
  t.truthy(el)
  pumpFrames(1)

  state.viewer.camera.position = 'top'
  viewer(state, i18nFake)
  pumpFrames(2)
  let camera = lastCamera()
  t.true(camera.position[2] > 0, 'top view : the camera is above the target')

  // the request is consumed : the state must not block the next updates
  t.is(state.viewer.camera.position, '')

  // an unknown view name must neither crash nor poison the state
  state.viewer.camera.position = 'iso'
  t.notThrows(() => viewer(state, i18nFake))
  t.is(state.viewer.camera.position, '')
  pumpFrames(2)
  camera = lastCamera()
  t.true(allFinite(camera.position))
  t.true(allFinite(camera.view))

  state.viewer.camera.position = 'front'
  viewer(state, i18nFake)
  pumpFrames(2)
  camera = lastCamera()
  t.true(camera.position[1] > 0, 'front view applied after the unknown one')
})

test.serial('the projection switch keeps a working camera', (t) => {
  const state = makeState()
  const el = viewer(state, i18nFake)
  t.truthy(el)
  pumpFrames(1)

  // perspective -> orthographic
  state.viewer.camera.projectionType = 'orthographic'
  t.notThrows(() => viewer(state, i18nFake))
  pumpFrames(3)
  let camera = lastCamera()
  t.truthy(camera, 'still drawing in orthographic')
  t.true(allFinite(camera.projection), 'the orthographic projection is finite')
  t.true(allFinite(camera.view))
  t.true(allFinite(camera.position))

  // preset views work in orthographic
  state.viewer.camera.position = 'top'
  viewer(state, i18nFake)
  pumpFrames(2)
  camera = lastCamera()
  t.true(camera.position[2] > 0, 'top view applied in orthographic')

  // orthographic -> perspective
  state.viewer.camera.projectionType = 'perspective'
  t.notThrows(() => viewer(state, i18nFake))
  pumpFrames(3)
  camera = lastCamera()
  t.truthy(camera, 'still drawing in perspective')
  t.true(allFinite(camera.projection), 'the perspective projection is finite')
  t.true(allFinite(camera.view))

  // solids are still drawn after all the switches
  const { cube } = require('@jscad/modeling').primitives
  state.design.solids = [cube({ size: 30 })]
  viewer(state, i18nFake)
  viewer(state, i18nFake)
  pumpFrames(2)
  camera = lastCamera()
  t.true(allFinite(camera.position))
})
