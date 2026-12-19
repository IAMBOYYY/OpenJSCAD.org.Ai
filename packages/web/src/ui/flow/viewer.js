const most = require('most')

const { withLatestFrom } = require('../../most-utils')

const reducers = {
  initialize: (state) => {
    const viewer = {
      rendering: {
        background: [1, 1, 1, 1],
        meshColor: [0, 0.6, 1, 1],
        autoRotate: false,
        autoZoom: true
      },
      grid: {
        show: true,
        color: [1, 1, 1, 0.1]
      },
      axes: {
        show: true
      },
      camera: {
        position: '',
        projectionType: 'perspective'
      }
    }
    return { viewer }
  },

  toggleAutoRotate: (state, autoRotate) => {
    const rendering = Object.assign({}, state.viewer.rendering, { autoRotate })
    const viewer = Object.assign({}, state.viewer, { rendering })
    return { viewer }
  },

  toggleAutoZoom: (state, autoZoom) => {
    const rendering = Object.assign({}, state.viewer.rendering, { autoZoom })
    const viewer = Object.assign({}, state.viewer, { rendering })
    return { viewer }
  },

  toggleGrid: (state, show) => {
    const grid = Object.assign({}, state.viewer.grid, { show })
    const viewer = Object.assign({}, state.viewer, { grid })
    return { viewer }
  },

  toggleAxes: (state, show) => {
    const axes = Object.assign({}, state.viewer.axes, { show })
    const viewer = Object.assign({}, state.viewer, { axes })
    return { viewer }
  },

  toPresetView: (state, position) => {
    if (position && typeof position === 'object') position = position.position
    const camera = Object.assign({}, state.viewer.camera, { position })
    const viewer = Object.assign({}, state.viewer, { camera })
    return { viewer }
  },

  setProjectionType: (state, projectionType) => {
    if (projectionType && typeof projectionType === 'object') projectionType = projectionType.projectionType
    // the other fields of the camera (position, etc) are kept
    const camera = Object.assign({}, state.viewer.camera, { projectionType })
    const viewer = Object.assign({}, state.viewer, { camera })
    return { viewer }
  }

}

const actions = ({ sources }) => {
  const initializeViewer$ = most.just({})
    .thru(withLatestFrom(reducers.initialize, sources.state))
    .map((payload) => Object.assign({}, { type: 'initializeViewer', sink: 'state' }, { state: payload }))

  const toggleGrid$ = most.mergeArray([
    sources.dom.select('#toggleGrid').events('click')
      .map((e) => e.target.checked)
    // sources.store
    // .filter((reply) => reply.target === 'settings' && reply.type === 'read' && reply.data && reply.data.viewer && reply.data.viewer.grid && reply.data.viewer.grid.show !== undefined)
    // .map((reply) => reply.data.viewer.grid.show)
  ])
    .thru(withLatestFrom(reducers.toggleGrid, sources.state))
    .map((data) => ({ type: 'toggleGrid', state: data, sink: 'state' }))

  const toggleAxes$ = most.mergeArray([
    sources.dom.select('#toggleAxes').events('click')
      .map((e) => e.target.checked)
    // sources.store
    // .filter((reply) => reply.target === 'settings' && reply.type === 'read' && reply.data && reply.data.viewer && reply.data.viewer.axes && reply.data.viewer.axes.show !== undefined)
    // .map((reply) => reply.data.viewer.axes.show)
  ])
    .thru(withLatestFrom(reducers.toggleAxes, sources.state))
    .map((data) => ({ type: 'toggleAxes', state: data, sink: 'state' }))

  const toggleAutoRotate$ = most.mergeArray([
    sources.dom.select('#toggleAutoRotate').events('click')
      .map((e) => e.target.checked)
  ])
    .thru(withLatestFrom(reducers.toggleAutoRotate, sources.state))
    .map((data) => ({ type: 'toggleAutoRotate', state: data, sink: 'state' }))

  const toggleAutoZoom$ = most.mergeArray([
    sources.dom.select('#toggleAutoZoom').events('click')
      .map((e) => e.target.checked)
  ])
    .thru(withLatestFrom(reducers.toggleAutoZoom, sources.state))
    .map((data) => ({ type: 'toggleAutoZoom', state: data, sink: 'state' }))

  // all other viewer actions, triggered from elsewhere (shortcuts, AI, etc).
  // the actions which were already reduced (they carry a state) must not be
  // processed again : only the raw actions ({ type, data }) are reduced here.
  const otherActions = ['toPresetView', 'setProjectionType']
  const otherViewerActions$ = sources.actions
    .filter((action) => otherActions.includes(action.type) && !action.sink)
    .thru(withLatestFrom((state, action) => reducers[action.type](state, action.data), sources.state))
    .map((data) => ({ type: 'otherActions', state: data, sink: 'state' }))

  // camera presets, from the viewer controls
  const presetViews$ = most.mergeArray([
    sources.dom.select('#viewTopBtn').events('click').map(() => 'top'),
    sources.dom.select('#viewFrontBtn').events('click').map(() => 'front'),
    sources.dom.select('#viewSideBtn').events('click').map(() => 'right'),
    sources.commands.filter((command) => command.type === 'toPresetView').map((command) => {
      const data = command.data
      return (data && typeof data === 'object') ? data.position : data
    })
  ])
    .thru(withLatestFrom(reducers.toPresetView, sources.state))
    .map((data) => ({ type: 'toPresetView', state: data, sink: 'state' }))

  // fit the model in the view
  const fitView$ = sources.dom.select('#fitViewBtn').events('click')
    .map(() => {
      const commands = require('../../utils/commands')
      commands.send({ type: 'fitView' })
      return undefined
    })

  // perspective / orthographic
  const setProjectionType$ = most.mergeArray([
    sources.dom.select('#toggleProjectionBtn').events('click'),
    sources.commands.filter((command) => command.type === 'setProjectionType')
  ])
    .thru(withLatestFrom((state, command) => {
      const current = state.viewer.camera.projectionType
      const requested = command && command.data ? command.data : undefined
      const projectionType = requested || (current === 'orthographic' ? 'perspective' : 'orthographic')
      const camera = Object.assign({}, state.viewer.camera, { projectionType })
      const viewer = Object.assign({}, state.viewer, { camera })
      return { viewer }
    }, sources.state))
    .map((data) => ({ type: 'setProjectionType', state: data, sink: 'state' }))

  return {
    // 3d viewer
    initializeViewer$,
    toggleGrid$,
    toggleAxes$,
    toggleAutoRotate$,
    toggleAutoZoom$,
    otherViewerActions$,
    presetViews$,
    fitView$,
    setProjectionType$
  }
}

module.exports = actions
