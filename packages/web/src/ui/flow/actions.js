const { editorApi } = require('../views/editor')
const { showToast } = require('../views/toast')
const projects = require('../../storage/projects')
const projectActions = require('./projects')
const most = require('most')

const AUTO_RENDER_DELAY = 1500

/*
 * Imperative actions, shared with the AI layer (slash commands) and the
 * keyboard shortcuts. Filled in when the flow is created.
 */
const studio = {
  render: () => false,
  save: async () => false,
  saveAndRender: async () => false,
  setQuality: () => false,
  getQuality: () => 1,
  getState: () => undefined
}

const actions = ({ sources }) => {
  let latestState
  let autoRenderTimer

  sources.state.forEach((state) => {
    latestState = state
  })

  const currentDesign = () => (latestState && latestState.design) || {}

  // persist the current code (and the whole file set), as part of the
  // current project. Accepts the editor payload { code, files } or a
  // plain code string (older callers).
  const persist = async (payload) => {
    const design = currentDesign()
    const code = typeof payload === 'string' ? payload : (payload && payload.code) || ''
    const files = (payload && payload.files) || editorApi.getFiles()
    let currentId = projects.getCurrentId()
    if (!currentId) {
      const created = await projects.createProject({ name: 'Untitled', code: '', paramValues: {} })
      currentId = created.id
      projects.setCurrentId(currentId)
    }
    const project = await projects.getProject(currentId)
    const updated = Object.assign({}, project || {}, {
      id: currentId,
      name: (project && project.name) || design.name || 'Untitled',
      code,
      files,
      paramValues: design.parameterValues || {}
    })
    await projects.saveProject(updated)
    await projects.pushVersion(currentId, 'manual save', code, files)
    showToast('Saved', 'success')
    return updated
  }

  const save = async () => {
    const code = editorApi.getCode()
    const updated = await persist({ code, files: editorApi.getFiles() })
    editorApi.setBaseline(code)
    return updated
  }

  const render = () => {
    const result = editorApi.render()
    if (!result) showToast('Nothing to render', 'error')
    return result
  }

  const saveAndRender = async () => {
    await save()
    return render()
  }

  studio.render = render
  studio.save = save
  studio.saveAndRender = saveAndRender
  studio.getState = () => latestState

  // the editor uses this to persist the project before rendering
  editorApi.setSaveHandler(persist)

  // render, without saving
  const renderRequested$ = sources.dom.select('#renderBtn').events('click')
    .tap(() => {
      render()
    })

  // save and render
  const saveRequested$ = sources.dom.select('#saveAndRenderBtn').events('click')
    .tap(() => {
      saveAndRender()
    })

  // the project manager
  const openProjects$ = most.mergeArray([
    sources.dom.select('#openProjectsBtn').events('click'),
    sources.dom.select('#openProjectsBtnMore').events('click')
  ])
    .tap(() => {
      const { openProjectManager } = require('../views/projectManager')
      openProjectManager()
    })

  // the export sheet
  const openExportSheet$ = sources.dom.select('#openExportSheetBtn').events('click')
    .tap(() => {
      const { openExportSheet } = require('../views/exportSheet')
      openExportSheet()
    })

  // a screenshot of the viewer
  const screenshot$ = sources.dom.select('#screenshotBtn').events('click')
    .tap(() => {
      const { downloadScreenshot } = require('../views/screenshot')
      downloadScreenshot()
    })

  // a screenshot of the viewer, sent to the AI
  const screenshotToAi$ = sources.dom.select('#screenshotToAiBtn').events('click')
    .tap(() => {
      const { sendScreenshotToAI } = require('../views/screenshot')
      sendScreenshotToAI()
    })

  // ask the AI to fix the last error
  const askAiToFix$ = sources.dom.select('#askAiToFixBtn').events('click')
    .tap(() => {
      const commands = require('../../utils/commands')
      commands.send({ type: 'panel', data: 'ai' })
      const chat = require('../views/chat')
      chat.askAiToFix()
    })

  // the parameter presets
  const openParamPresets$ = sources.dom.select('#openParamPresetsBtn').events('click')
    .tap(() => {
      const { openParamPresets } = require('../views/paramPresets')
      openParamPresets()
    })

  // keep a draft of the work, in case of a crash
  projectActions.startDraftAutosave(() => latestState)

  // auto render, after typing has stopped (disabled by default)
  editorApi.onChange(() => {
    if (!latestState || !latestState.design || !latestState.design.autoRenderAfterTyping) return
    if (autoRenderTimer) clearTimeout(autoRenderTimer)
    autoRenderTimer = setTimeout(() => {
      autoRenderTimer = undefined
      if (latestState.design.autoRenderAfterTyping) render()
    }, AUTO_RENDER_DELAY)
  })

  // feedback about the result of a render
  let wasBusy = false
  sources.state.forEach((state) => {
    const busy = !!(state.status && state.status.busy)
    if (wasBusy && !busy) {
      if (state.status.error) {
        showToast(`Error: ${state.status.error.message}`, 'error')
      } else if (state.design && state.design.debug && state.design.debug.totalTime) {
        const seconds = (state.design.debug.totalTime / 1000).toFixed(1)
        showToast(`Rendered in ${seconds} s`, 'success')
      }
    }
    wasBusy = busy
  })

  // Ctrl/Cmd + S, when the editor is not focused
  const onKeyDown = (event) => {
    const key = event.key ? event.key.toLowerCase() : ''
    if (key !== 's') return
    if (!(event.ctrlKey || event.metaKey)) return
    if (editorApi.isFocused()) return // handled by the editor itself
    event.preventDefault()
    saveAndRender()
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', onKeyDown)
  }

  return {
    renderRequested$,
    saveRequested$,
    openProjects$,
    openExportSheet$,
    screenshot$,
    screenshotToAi$,
    askAiToFix$,
    openParamPresets$
  }
}

module.exports = actions
module.exports.studio = studio
