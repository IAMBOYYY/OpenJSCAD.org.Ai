const most = require('most')

const { withLatestFrom } = require('../../most-utils')

const { exportFilePathFromFormatAndDesign } = require('../../core/io/exportUtils')
const commands = require('../../utils/commands')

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

  // the export format can also be changed with a command (from the export sheet)
  const setExportFormat$ = commands.stream
    .filter((command) => command.type === 'setExportFormat')
    .map((command) => command.data)
    .thru(withLatestFrom(reducers.setExportFormat, sources.state))
    .map((payload) => Object.assign({}, { type: 'changeExportFormat', sink: 'state' }, { state: payload }))
    .multicast()

  const exportSolids = (solids, format, exportFilePath, share) => {
    const { solidsAsBlob } = require('@jscad/io')
    const blob = solidsAsBlob(solids, { format })

    if (share && typeof navigator !== 'undefined' && navigator.share) {
      try {
        const name = exportFilePath ? exportFilePath.split('/').pop() : `design.${format}`
        const file = new File([blob], name, { type: blob.type })
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: name })
          return blob
        }
      } catch (e) {
        // the share was refused or is not supported : fall back to a download
      }
    }

    const { saveAs } = require('file-saver')
    saveAs(blob, exportFilePath)
    return blob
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
  const exportAtQuality = async (options) => {
    const opts = options || {}
    const state = latestState
    if (!state || !state.io) return
    const format = opts.format || state.io.exportFormat
    if (!format) return
    const exportFilePath = opts.exportFilePath || exportFilePathFromFormatAndDesign(state.design, format).exportFilePath
    const { quality, qualityPreset, solids } = state.design

    if (quality === 1) {
      exportSolids(solids, format, exportFilePath, opts.share)
      return
    }

    commands.send({ type: 'setQuality', data: 1 })
    const newSolids = await waitForSolids(solids, 60000)
    exportSolids(newSolids, format, exportFilePath, opts.share)
    commands.send({ type: 'setQuality', data: qualityPreset || quality })
  }

  const requestExport$ = most.mergeArray([
    sources.dom.select('#exportBtn').events('click'),
    commands.stream.filter((command) => command.type === 'export')
  ])
    .tap((event) => {
      const data = event && event.data ? event.data : {}
      exportAtQuality(data)
    })

  return { initializeExports$, requestExport$, changeExportFormat$, setExportFormat$ }
}

module.exports = actions
