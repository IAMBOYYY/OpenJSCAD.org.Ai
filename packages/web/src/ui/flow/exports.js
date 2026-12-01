const most = require('most')

const { withLatestFrom } = require('../../most-utils')

const { exportFilePathFromFormatAndDesign } = require('../../core/io/exportUtils')

const reducers = {
  initialize: (state) => {
    const io = {
      exportFormat: '',
      exportFilePath: '', // default export file path
      availableExportFormats: []
    }
    return { io }
  },

  setExportFormat: (state, exportFormat) => {
    const io = Object.assign({ }, state.io, exportFilePathFromFormatAndDesign(state.design, exportFormat), { exportFormat })
    return { io }
  }
}

const actions = ({ sources }) => {
  let latestState

  sources.state.forEach((state) => {
    latestState = state
  })

  const initializeExports$ = most.just({})
    .thru(withLatestFrom(reducers.initialize, sources.state))
    .map((payload) => Object.assign({}, { type: 'initializeExports', sink: 'state' }, { state: payload }))

  const changeExportFormat$ = sources.dom.select('#exportFormats').events('change')
    .map((e) => e.target.value)
    .thru(withLatestFrom(reducers.setExportFormat, sources.state))
    .map((payload) => Object.assign({}, { type: 'changeExportFormat', sink: 'state' }, { state: payload }))
    .multicast()

  const exportSolids = (solids, format, exportFilePath) => {
    const { solidsAsBlob } = require('@jscad/io')
    const { saveAs } = require('file-saver')
    const blob = solidsAsBlob(solids, { format })
    saveAs(blob, exportFilePath)
  }

  /*
   * Wait for the new solids, after the quality was changed.
   */
  const waitForSolids = async (previousSolids, timeout) => {
    const start = Date.now()
    while (Date.now() - start < timeout) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      const state = latestState
      if (!state) continue
      if (state.status && state.status.busy) continue
      if (state.design.solids !== previousSolids) return state.design.solids
    }
    return latestState ? latestState.design.solids : []
  }

  /*
   * Export the design. The geometry is always re-evaluated at quality 1.0,
   * the preview quality is restored afterwards.
   */
  const exportAtQuality = async () => {
    const state = latestState
    if (!state || !state.io || !state.io.exportFormat) return
    const { exportFormat, exportFilePath } = state.io
    const { quality, qualityPreset, solids } = state.design
    const commands = require('../../utils/commands')

    if (quality === 1) {
      exportSolids(solids, exportFormat, exportFilePath)
      return
    }

    commands.send({ type: 'setQuality', data: 1 })
    const newSolids = await waitForSolids(solids, 60000)
    exportSolids(newSolids, exportFormat, exportFilePath)
    commands.send({ type: 'setQuality', data: qualityPreset || quality })
  }

  const requestExport$ = sources.dom.select('#exportBtn').events('click')
    .tap(() => {
      exportAtQuality()
    })

  return { initializeExports$, requestExport$, changeExportFormat$ }
}

module.exports = actions
