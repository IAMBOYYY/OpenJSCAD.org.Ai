const mat4 = require('gl-mat4')
const vec3 = require('gl-vec3')

const cameraState = {
  view: mat4.identity(new Float32Array(16)),
  projection: mat4.identity(new Float32Array(16)),
  matrix: mat4.identity(new Float32Array(16)), // not sure if needed
  near: 1, // 0.01,
  far: 1300,
  up: [0, 0, 1],
  // distance: 10.0, // not sure if needed
  eye: new Float32Array(3), // same as position
  position: [150, 250, 200],
  target: [0, 0, 0],
  fov: Math.PI / 4,
  aspect: 1,
  viewport: [0, 0, 0, 0],
  zoom: 1,
  projectionType: 'orthographic'
}

const cameraProps = {}
const defaults = Object.assign({}, cameraState, cameraProps)

/*
 * Compute the projection matrix of an orthographic camera.
 *
 * The view rectangle follows the perspective camera at the current distance :
 * the visible size of the scene is the same as the perspective camera with the
 * same fov & position (so switching projection does not change the apparent
 * size of the models). 'zoom' is an extra multiplier, and 'input' provides the
 * aspect ratio (via width & height : any unit works).
 *
 * Both call signatures are supported :
 *   setProjection(output, camera, input)  (same as the perspective camera)
 *   setProjection(camera, input)          (mutates & returns the camera)
 */
const setProjection = (output, camera, input) => {
  if (input === undefined) {
    input = camera
    camera = output
    output = camera
  }
  if (!camera) throw new Error('orthographicCamera.setProjection : a camera is required')
  if (!input) input = {}

  const width = input.width
  const height = input.height
  const aspect = (width && height && height !== 0) ? width / height : (camera.aspect || 1)

  const position = camera.position || cameraState.position
  const target = camera.target || cameraState.target
  const distance = vec3.distance(position, target) || 1
  const fov = (camera.fov === undefined) ? cameraState.fov : camera.fov
  const zoom = (camera.zoom === undefined) ? 1 : camera.zoom

  // the half size of the view rectangle, in world units
  const halfHeight = Math.tan(fov / 2) * distance * zoom
  const halfWidth = halfHeight * aspect

  const near = Math.max(0.01, distance * 0.001)
  const far = Math.max(camera.far || cameraState.far, distance * 10)

  const projection = mat4.ortho([], -halfWidth, halfWidth, -halfHeight, halfHeight, near, far)

  // optional mutation
  const out = output || {}
  out.projection = projection
  out.aspect = aspect
  out.near = near
  out.far = far
  if (width && height) {
    out.viewport = [0, 0, width, height]
  } else if (!out.viewport) {
    out.viewport = camera.viewport || cameraState.viewport
  }

  return out
}

/*
 * Compute the view matrix (and refresh the projection) of an orthographic
 * camera. Same signature as the perspective camera :
 *   update(output, camera) or update(camera)
 */
const update = (output, camera) => {
  if (!camera) {
    camera = output
  }
  const { position, target, up } = camera
  const offset = vec3.subtract([], position, target)
  const newPosition = vec3.add(vec3.create(), target, offset)
  const newView = mat4.lookAt(mat4.create(), newPosition, target, up)

  // optional mutation
  const out = output || {}
  out.position = newPosition
  out.view = newView
  // the projection follows the distance : zooming (dolly) changes the visible
  // size of the scene, like with the perspective camera
  setProjection(out, out)
  return out
}

module.exports = { cameraState, cameraProps, defaults, setProjection, update }
