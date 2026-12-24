const html = require('nanohtml')

// viewer data
const rendererStuff = require('@jscad/regl-renderer')

const { pointerGestures } = require('../../most-gestures')
const { prepareRender, drawCommands, cameras, entitiesFromSolids } = rendererStuff
const perspectiveCamera = cameras.perspective
const orthographicCamera = cameras.orthographic
const orbitControls = rendererStuff.controls.orbit

// params
const rotateSpeed = 0.002
const panSpeed = 1
const zoomSpeed = 0.08

// internal state
let render
let viewerOptions
let setupError
let reportedLoopError = false
let camera = Object.assign({}, perspectiveCamera.defaults)
let controls = Object.assign({}, orbitControls.defaults)
let rotateDelta = [0, 0]
let panDelta = [0, 0]
let zoomDelta = 0
let zoomToFit = false
let updateView = true
let needsResize = true
let projectionDirty = true
let projectionType = 'perspective'

const cameraApi = () => {
  if (projectionType === 'orthographic' && orthographicCamera) return orthographicCamera
  return perspectiveCamera
}

const grid = { // command to draw the grid
  visuals: {
    drawCmd: 'drawGrid',
    show: true,
    color: [0, 0, 0, 1],
    subColor: [0, 0, 1, 0.5],
    fadeOut: false,
    transparent: true
  },
  size: [200, 200],
  ticks: [10, 1]
}

const axes = { // command to draw the axes
  visuals: {
    drawCmd: 'drawAxis',
    show: true
  }
}

let prevEntities = []
let prevSolids
let prevColor = []

// the latest state, used for the rendering options
let viewerState

/*
 * The viewer part of the theme. The theme is optional : the application must
 * work even when the theme was not loaded (yet).
 */
const defaultThemeViewer = {
  rendering: {
    background: [1, 1, 1, 1],
    meshColor: [0, 0.6, 1, 1]
  },
  grid: {
    color: [1, 1, 1, 0.1],
    subColor: [0, 0, 1, 0.5]
  }
}

const getThemeViewer = (state) => {
  const settings = state && state.themes && state.themes.themeSettings
  const themeViewer = settings && settings.viewer
  if (!themeViewer) return defaultThemeViewer
  return {
    rendering: Object.assign({}, defaultThemeViewer.rendering, themeViewer.rendering),
    grid: Object.assign({}, defaultThemeViewer.grid, themeViewer.grid)
  }
}

const commands = require('../../utils/commands')

// fit the model in the view, on request
commands.stream
  .filter((command) => command.type === 'fitView')
  .forEach(() => {
    zoomToFit = true
    updateView = true
  })

const getPixelRatio = () => {
  const deviceRatio = window.devicePixelRatio || 1
  const state = viewerState || {}
  const design = state.design || {}
  if (design.sharpRendering) return deviceRatio
  if (design.lowPowerMode) return Math.min(deviceRatio, 1)
  return Math.min(deviceRatio, 1.5)
}

const viewer = (state, i18n) => {
  const el = html`<canvas id='renderTarget'> </canvas>`

  viewerState = state

  if (!render) {
    if (setupError) {
      return html`<b class='viewerError'>${setupError}</b>`
    }
    const options = setup(el, state)
    if (options.error) {
      setupError = options.error
      if (typeof window !== 'undefined' && typeof window.__jscadReportError === 'function') {
        window.__jscadReportError(options.error)
      }
      return html`<b class='viewerError'>${options.error}</b>`
    }
    viewerOptions = options.viewerOptions
    camera = options.camera
    render = prepareRender(viewerOptions)
    const gestures = pointerGestures(el)

    window.addEventListener('resize', (evt) => { updateView = true; needsResize = true })

    // the size of the canvas follows the size of the layout
    if (typeof ResizeObserver !== 'undefined') {
      try {
        const observer = new ResizeObserver(() => { updateView = true; needsResize = true })
        observer.observe(el)
      } catch (e) {
        // no resize observer : the window resize event is enough
      }
    }

    // rotate & pan : drag rotates, Shift-drag and right-drag move the view
    gestures.drags
      .forEach((data) => {
        const ev = data.originalEvents[0]
        const { x, y } = data.delta
        const shiftKey = (ev.shiftKey === true) || (ev.touches && ev.touches.length > 1)
        const rightButton = data.type === 'mouse' && (ev.button === 2 || ev.buttons === 2)
        if (shiftKey || rightButton) {
          panDelta[0] += x
          panDelta[1] += y
        } else {
          rotateDelta[0] -= x
          rotateDelta[1] -= y
        }
      })

    // two-finger drag : move the view along X/Y (pinching still zooms)
    if (gestures.pans) {
      gestures.pans
        .forEach((data) => {
          panDelta[0] += data.delta.x
          panDelta[1] += data.delta.y
        })
    }

    // keyboard : arrow keys move the view along X/Y, + / - along Z, 0 fits
    window.addEventListener('keydown', (event) => {
      const target = event.target
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return
      const step = event.shiftKey ? 120 : 40
      let handled = true
      switch (event.key) {
        case 'ArrowLeft': panDelta[0] += step; break
        case 'ArrowRight': panDelta[0] -= step; break
        case 'ArrowUp': panDelta[1] -= step; break
        case 'ArrowDown': panDelta[1] += step; break
        case '+': case '=': case 'PageUp': zoomDelta -= 60; break
        case '-': case '_': case 'PageDown': zoomDelta += 60; break
        case '0': zoomToFit = true; break
        default: handled = false
      }
      if (handled) event.preventDefault()
    })

    // zoom
    gestures.zooms
      .forEach((x) => {
        zoomDelta -= x
      })

    // auto fit
    gestures.taps
      .filter((taps) => taps.nb === 2)
      .forEach((x) => {
        zoomToFit = true
      })

    // true when a gesture (rotate/pan/zoom) was applied on the current frame
    let frameHadInput = false

    const doRotatePanZoom = () => {
      frameHadInput = false

      if (rotateDelta[0] || rotateDelta[1]) {
        const updated = orbitControls.rotate({ controls, camera, speed: rotateSpeed }, rotateDelta)
        rotateDelta = [0, 0]
        controls = { ...controls, ...updated.controls }
        updateView = true
        frameHadInput = true
      }

      if (panDelta[0] || panDelta[1]) {
        const updated = orbitControls.pan({ controls, camera, speed: panSpeed }, panDelta)
        panDelta = [0, 0]
        camera.position = updated.camera.position
        camera.target = updated.camera.target
        updateView = true
        frameHadInput = true
      }

      if (zoomDelta) {
        const updated = orbitControls.zoom({ controls, camera, speed: zoomSpeed }, zoomDelta)
        controls = { ...controls, ...updated.controls }
        zoomDelta = 0
        updateView = true
        frameHadInput = true
      }

      if (zoomToFit) {
        controls.zoomToFit.tightness = 1.5
        const updated = orbitControls.zoomToFit({ controls, camera, entities: prevEntities })
        controls = { ...controls, ...updated.controls }
        // the camera must also be moved to the center of the model
        if (updated.camera && updated.camera.target) camera.target = updated.camera.target
        zoomToFit = false
        updateView = true
      }
    }

    // the heart of rendering, as themes, controls, etc change
    const updateAndRender = (timestamp) => {
      window.requestAnimationFrame(updateAndRender)

      // do not waste battery when the tab is hidden
      if (typeof document !== 'undefined' && document.hidden) {
        return
      }

      try {
        doRotatePanZoom()

        if (updateView) {
          const updated = orbitControls.update({ controls, camera })
          controls = { ...controls, ...updated.controls }
          // the elasticity of rotate/zoom continues while the camera moves,
          // and a frame with user input must always be rendered (the camera
          // barely moves at the poles, but the orientation changes)
          updateView = controls.changed || frameHadInput

          camera.position = updated.camera.position
          cameraApi().update(camera)

          needsResize = false
          resize(el)
          render(viewerOptions)
        } else if (needsResize) {
          // the canvas may have been resized by the layout
          needsResize = false
          if (resize(el)) render(viewerOptions)
        }
      } catch (error) {
        // a failing frame must not stop the rendering loop
        if (!reportedLoopError) {
          reportedLoopError = true
          if (typeof window !== 'undefined' && typeof window.__jscadReportError === 'function') {
            window.__jscadReportError('the 3d viewer hit an error', error && error.stack ? error.stack : String(error))
          } else {
            console.error('the 3d viewer hit an error', error)
          }
        }
      }
    }
    window.requestAnimationFrame(updateAndRender)
  } else {
    // only generate entities when the solids change
    // themes, options, etc also change the viewer state
    const solids = (state.design.solids || []).filter((solid) => solid && (solid instanceof Object))
    const theme = getThemeViewer(state)
    const color = theme.rendering.meshColor
    const sameColor = sameColors(prevColor, color)
    const sameSolids = prevSolids ? compareSolids(solids, prevSolids) : false
    if (!(sameSolids && sameColor)) {
      prevEntities = entitiesFromSolids({ color }, solids)
      prevColor = color

      zoomToFit = !!(state.viewer.rendering && state.viewer.rendering.autoZoom)
    }
    prevSolids = solids

    grid.visuals.color = theme.grid.color
    grid.visuals.subColor = theme.grid.subColor

    if (viewerOptions.rendering) {
      viewerOptions.rendering.background = theme.rendering.background
      viewerOptions.rendering.meshColor = theme.rendering.meshColor
      updateView = true
    }

    // the renderer always follows the current camera object
    viewerOptions.camera = camera

    viewerOptions.entities = [
      (state.viewer.grid && state.viewer.grid.show) ? grid : undefined,
      (state.viewer.axes && state.viewer.axes.show) ? axes : undefined,
      ...prevEntities
    ].filter((x) => x !== undefined)

    // special camera commands
    const cameraState = (state.viewer && state.viewer.camera) || {}
    if (cameraState.projectionType && cameraState.projectionType !== projectionType) {
      // switch between perspective & orthographic : the camera is rebuilt from
      // the defaults of the new camera type, keeping the current point of view
      projectionType = cameraState.projectionType
      const api = cameraApi()
      const previous = camera
      camera = Object.assign({}, api.defaults)
      camera.position = previous.position || camera.position
      camera.target = previous.target || camera.target
      controls = Object.assign({}, orbitControls.defaults)
      // the renderer must follow the new camera object (the old one is stale)
      if (viewerOptions) viewerOptions.camera = camera
      updateView = true
      needsResize = true
      projectionDirty = true
    }
    // a preset view was requested ('top', 'front', ...) : consume the request
    // first, so a failure cannot block the viewer at the next update
    const requestedView = cameraState.position
    cameraState.position = ''
    if (requestedView) {
      try {
        const adjustment = cameras.camera.toPresetView(requestedView, { camera })
        camera.position = adjustment.position
        cameraApi().update(camera)
        updateView = true
      } catch (error) {
        if (typeof window !== 'undefined' && typeof window.__jscadReportError === 'function') {
          window.__jscadReportError('the camera could not be set to the requested view', error && error.stack ? error.stack : String(error))
        }
      }
    }
    if (state.viewer.rendering) {
      controls.autoRotate.enabled = state.viewer.rendering.autoRotate
    }
  }

  return el
}

const createContext = (canvas, contextAttributes) => {
  const get = (type) => {
    try {
      // NOTE: older browsers may return null from getContext()
      const context = canvas.getContext(type, contextAttributes)
      return context ? { gl: context, type } : null
    } catch (e) {
      return null
    }
  }
  return (
    get('webgl2') ||
    get('webgl') ||
    get('experimental-webgl') ||
    get('webgl-experimental')
  )
}

const setup = (element, state) => {
  // prepare the camera
  let error
  const camera = Object.assign({}, perspectiveCamera.defaults)
  camera.position = [150, -180, 233]

  const lowPower = !!(state && state.design && state.design.lowPowerMode)
  const contextAttributes = {
    antialias: !lowPower,
    // required to take screenshots of the canvas
    preserveDrawingBuffer: true
  }

  const { gl, type } = createContext(element, contextAttributes)

  if (!gl) {
    return {
      viewerOptions: undefined,
      camera,
      error: 'WebGL is not available: the 3D viewer cannot be displayed. Please enable the hardware acceleration of the browser.'
    }
  }

  // the background and the color of the mesh come from the theme
  const theme = getThemeViewer(state)
  const stateRendering = (state && state.viewer && state.viewer.rendering) || {}

  const viewerOptions = {
    glOptions: { gl },
    camera,
    rendering: {
      background: theme.rendering.background || stateRendering.background,
      meshColor: theme.rendering.meshColor || stateRendering.meshColor
    },
    drawCommands: {
      // draw commands bootstrap themselves the first time they are run
      drawAxis: drawCommands.drawAxis,
      drawGrid: drawCommands.drawGrid,
      drawLines: drawCommands.drawLines,
      drawMesh: drawCommands.drawMesh
    },
    // data
    entities: []
  }
  if (type === 'webgl') {
    if (gl.getExtension('OES_element_index_uint')) {
      viewerOptions.glOptions.optionalExtensions = ['oes_element_index_uint']
    }
  }
  return { viewerOptions, camera, error }
}

const resize = (viewerElement) => {
  const pixelRatio = getPixelRatio()
  const bounds = viewerElement.getBoundingClientRect()

  // the size of the canvas must be an integer, or the browser resets it
  const width = Math.max(1, Math.round((bounds.right - bounds.left) * pixelRatio))
  const height = Math.max(1, Math.round((bounds.bottom - bounds.top) * pixelRatio))

  const prevWidth = viewerElement.width
  const prevHeight = viewerElement.height

  if (prevWidth !== width || prevHeight !== height || projectionDirty) {
    projectionDirty = false
    viewerElement.width = width
    viewerElement.height = height

    const api = cameraApi()
    api.setProjection(camera, camera, { width, height })
    api.update(camera, camera)
    return true
  }
  return false
}

let idCounter = Date.now()
const compareSolids = (current, previous) => {
  // add an id to each solid if not already
  current = current.map((s) => {
    if (!s.id) s.id = ++idCounter
    return s
  })
  // check if the solids are the same
  if (!previous) return false
  if (current.length !== previous.length) return false
  return current.reduce((acc, id, i) => acc && current[i].id === previous[i].id, true)
}

const sameColors = (first, second) => {
  if (!first || !second) return false
  if (first.length !== second.length) return false
  return first.every((value, index) => value === second[index])
}

module.exports = viewer
