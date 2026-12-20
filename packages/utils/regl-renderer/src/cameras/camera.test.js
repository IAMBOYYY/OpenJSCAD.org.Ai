const test = require('ava')

const camera = require('./camera')
const perspective = require('./perspectiveCamera')
const orthographic = require('./orthographicCamera')
const orbitControls = require('../controls/orbitControls')

const perspectiveWithView = () => {
  const cam = Object.assign({}, perspective.defaults)
  cam.position = [150, -180, 233]
  perspective.setProjection(cam, cam, { width: 800, height: 600 })
  perspective.update(cam, cam)
  return cam
}

const orthographicWithView = () => {
  const cam = Object.assign({}, orthographic.defaults)
  cam.position = [150, -180, 233]
  orthographic.setProjection(cam, cam, { width: 800, height: 600 })
  orthographic.update(cam, cam)
  return cam
}

const allFinite = (values) => Array.from(values || []).every((x) => typeof x !== 'number' || isFinite(x))

test('the cameras have the same API', (t) => {
  t.is(typeof perspective.defaults, 'object')
  t.is(typeof orthographic.defaults, 'object')
  t.is(typeof perspective.setProjection, 'function')
  t.is(typeof orthographic.setProjection, 'function')
  t.is(typeof perspective.update, 'function')
  t.is(typeof orthographic.update, 'function')
  // the viewer calls update() & setProjection() with the same signature
  t.is(perspective.setProjection.length, 3)
  t.is(orthographic.setProjection.length, 3)
})

test('setProjection of the orthographic camera (3 arguments)', (t) => {
  const cam = Object.assign({}, orthographic.defaults)
  const out = orthographic.setProjection(cam, cam, { width: 800, height: 600 })
  t.is(out.aspect, 800 / 600)
  t.deepEqual(out.viewport, [0, 0, 800, 600])
  t.true(allFinite(out.projection))
})

test('setProjection of the orthographic camera (2 arguments)', (t) => {
  const cam = Object.assign({}, orthographic.defaults)
  const out = orthographic.setProjection(cam, { width: 400, height: 400 })
  t.is(out, cam)
  t.is(out.aspect, 1)
  t.true(allFinite(out.projection))
})

test('update of the orthographic camera computes the view & the projection', (t) => {
  const cam = orthographicWithView()
  orthographic.update(cam, cam)
  t.true(allFinite(cam.view))
  t.true(allFinite(cam.projection))
  t.deepEqual(Array.from(cam.position).map(Math.round), [150, -180, 233])
})

test('toPresetView (known views)', (t) => {
  const cam = perspectiveWithView()
  const top = camera.toPresetView('top', { camera: cam })
  t.true(top.position[2] > 0)
  t.true(allFinite(top.view))
  const front = camera.toPresetView('front', { camera: cam })
  t.true(front.position[1] > 0)
  const right = camera.toPresetView('right', { camera: cam })
  t.true(right.position[0] > 0)
  const bottom = camera.toPresetView('bottom', { camera: cam })
  t.true(bottom.position[2] < 0)
})

test('toPresetView (aliases & case)', (t) => {
  const cam = perspectiveWithView()
  const a = camera.toPresetView('Top', { camera: cam })
  const b = camera.toPresetView('topview', { camera: cam })
  t.deepEqual(Array.from(a.position), Array.from(b.position))
})

test('toPresetView (unknown view names do not crash)', (t) => {
  const cam = perspectiveWithView()
  const before = Array.from(cam.position)
  for (const name of ['iso', '', undefined, null, 42, {}, { position: 'bogus' }]) {
    const out = camera.toPresetView(name, { camera: cam })
    t.deepEqual(Array.from(out.position), before)
    t.true(allFinite(out.view))
  }
})

test('toPresetView (object data)', (t) => {
  const cam = perspectiveWithView()
  const out = camera.toPresetView({ position: 'top' }, { camera: cam })
  t.true(out.position[2] > 0)
})

test('fromPerspectiveToOrthographic & back', (t) => {
  const persp = perspectiveWithView()
  const ortho = camera.fromPerspectiveToOrthographic(persp)
  t.is(ortho.projectionType, 'orthographic')
  t.true(allFinite(ortho.projection))

  const back = camera.fromOrthographicToPerspective(ortho)
  t.is(back.projectionType, 'perspective')
  t.true(allFinite(back.projection))
  t.true(allFinite(back.view))
})

test('orbitControls update & zoom keep the orthographic camera intact', (t) => {
  const cam = orthographicWithView()
  const controls = Object.assign({}, orbitControls.defaults)

  const updated = orbitControls.update({ controls, camera: cam })
  t.truthy(updated.camera.position)
  t.true(allFinite(updated.camera.view))

  const zoomed = orbitControls.zoom({ controls, camera: cam, speed: 0.08 }, -1)
  // the whole camera must be returned : position, target, etc
  t.truthy(zoomed.camera.position)
  t.truthy(zoomed.camera.target)
  t.truthy(zoomed.camera.view)
  t.true(allFinite(zoomed.camera.projection))
})

test('orbitControls zoomToFit with entities', (t) => {
  const cam = perspectiveWithView()
  const controls = Object.assign({}, orbitControls.defaults)
  const entities = [{
    geometry: {
      positions: [0, 0, 0, 10, 0, 0, 0, 10, 0, 10, 10, 10],
      transforms: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    }
  }]
  const updated = orbitControls.zoomToFit({ controls, camera: cam, entities })
  t.truthy(updated.controls.scale)
  t.true(isFinite(updated.controls.scale))
  t.truthy(updated.camera.target)
})
