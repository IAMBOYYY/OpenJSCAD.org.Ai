const vec3 = require('gl-vec3')
const mat4 = require('gl-mat4')

const fromOrthographicToPerspective = (orthographicCamera) => {
  const { near, far, fov, zoom } = orthographicCamera
  // recompute projection matrix to use perspective camera projection matrix
  const { viewport } = orthographicCamera
  const perspectiveCamera = require('./perspectiveCamera')
  const input = { width: viewport ? viewport[2] : undefined, height: viewport ? viewport[3] : undefined }
  if (!input.width || !input.height) {
    // no viewport : fall back to the aspect ratio
    input.width = orthographicCamera.aspect || 1
    input.height = 1
  }
  const projection = perspectiveCamera.setProjection(orthographicCamera, orthographicCamera, input)
  const { projectionType } = perspectiveCamera.cameraState
  return Object.assign({}, orthographicCamera, projection, { projectionType }, { near, far, fov, zoom })
}

const fromPerspectiveToOrthographic = (perspectiveCamera) => {
  const { fov, aspect } = perspectiveCamera

  // set the orthographic view rectangle to 0,0,width,height
  // see here : http://stackoverflow.com/questions/13483775/set-zoomvalue-of-a-perspective-equal-to-perspective

  const distance = vec3.length(vec3.subtract([], perspectiveCamera.position, perspectiveCamera.target)) * 0.3
  const width = Math.tan(fov) * distance * aspect
  const height = Math.tan(fov) * distance

  // we re-use near, far, & projection matrix of orthographicCamera
  const { near, far, viewport } = perspectiveCamera
  const fCam = {
    zoom: 1,
    near,
    far,
    fov,
    position: perspectiveCamera.position,
    target: perspectiveCamera.target
  }
  const orthographicCamera = require('./orthographicCamera')
  const projection = orthographicCamera.setProjection(fCam, { width, height })
  return Object.assign({}, orthographicCamera.cameraState, perspectiveCamera, projection, { projectionType: orthographicCamera.cameraState.projectionType, viewport })
}

const toPerspectiveView = ({ camera }) => {
  const offsetToTarget = vec3.distance(camera.position, camera.target)
  const distance = offsetToTarget
  const position = [distance, distance, distance]
  const view = mat4.lookAt(mat4.create(), position, camera.target, camera.up)

  return { view, position }
}

/*
 * The preset views : the position of the camera, relative to the target.
 */
const presetViews = {
  top: [0, -0.000001, 1],
  bottom: [0, 0, -1],
  front: [0, 1, 0],
  back: [0, -1, 0],
  left: [-1, 0, 0],
  right: [1, 0, 0]
}

/* Aliases accepted for the preset views */
const presetViewAliases = {
  topview: 'top',
  bottomview: 'bottom',
  frontview: 'front',
  backview: 'back',
  leftview: 'left',
  rightview: 'right',
  side: 'right',
  sideview: 'right',
  default: 'front'
}

/*
 * Resolve the name of a preset view. Returns undefined when unknown.
 */
const resolvePresetView = (viewName) => {
  if (viewName && typeof viewName === 'object') {
    // tolerate { position: 'top' } style data
    viewName = viewName.position
  }
  if (typeof viewName !== 'string') return undefined
  const name = viewName.trim().toLowerCase()
  if (name in presetViews) return name
  if (name in presetViewAliases) return presetViewAliases[name]
  return undefined
}

/**
 * Calculate the camera view and position for acheiving the given preset view.
 * Unknown view names are ignored : the current position is kept (no crash).
 */
const toPresetView = (viewName, { camera }) => {
  const name = resolvePresetView(viewName)
  const target = camera.target || [0, 0, 0]
  const up = camera.up || [0, 0, 1]
  const current = camera.position || target

  const offsetToTarget = vec3.distance(current, target) || 1000
  if (name === undefined) {
    // unknown view : keep the current position
    return { view: mat4.lookAt(mat4.create(), current, target, up), position: current }
  }

  const position = vec3.add(vec3.create(), presetViews[name].map((x) => x * offsetToTarget), target)
  const view = mat4.lookAt(mat4.create(), position, target, up)

  return { view, position }
}

module.exports = {
  toPerspectiveView,
  toPresetView,
  presetViews,
  resolvePresetView,
  fromOrthographicToPerspective,
  fromPerspectiveToOrthographic
}
