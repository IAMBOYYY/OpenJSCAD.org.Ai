const { editorApi } = require('../views/editor')
const { showToast } = require('../views/toast')
const projects = require('../../storage/projects')
const commands = require('../../utils/commands')

/*
 * Project actions. Used by the project manager, the AI layer and the
 * application start up.
 */

const STARTER_URL = 'starter/drone.js'

const FALLBACK_STARTER = `const { primitives, colors } = require('@jscad/modeling')

const main = (params) => {
  const size = params.size || 40
  const shape = primitives.cuboid({ size: [size, size, size] })
  return colors.colorize([0.2, 0.5, 0.9], shape)
}

const getParameterDefinitions = () => [
  { name: 'size', type: 'float', initial: 40, min: 10, max: 100, caption: 'Size' }
]

module.exports = { main, getParameterDefinitions }
`

const download = (blob, filename) => {
  const { saveAs } = require('file-saver')
  saveAs(blob, filename)
}

const getParamControls = () => {
  const table = document.getElementById('paramsTable')
  if (!table) return []
  return Array.from(table.getElementsByTagName('input'))
    .concat(Array.from(table.getElementsByTagName('select')))
}

/*
 * Copy the given parameter values into the parameter controls of the UI.
 */
const applyParamValuesToControls = (paramValues) => {
  if (!paramValues) return false
  const controls = getParamControls()
  if (!controls.length) return false
  let applied = false
  controls.forEach((control) => {
    const name = control.paramName
    if (!name || !(name in paramValues)) return
    const value = paramValues[name]
    if (control.type === 'checkbox') {
      control.checked = !!value
    } else {
      control.value = value
    }
    applied = true
  })
  if (applied) {
    const update = document.getElementById('updateDesignFromParams')
    if (update) update.click()
  }
  return applied
}

const waitFor = async (check, attempts) => {
  const tries = attempts || 40
  for (let index = 0; index < tries; index++) {
    if (check()) return true
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return false
}

/*
 * Load the contents of a project into the editor, and render it.
 */
const openProject = async (id) => {
  const project = await projects.getProject(id)
  if (!project) {
    showToast('Project not found', 'error')
    return undefined
  }
  projects.setCurrentId(project.id)
  commands.send({ type: 'setProjectName', data: project.name })
  await waitFor(() => editorApi.isReady())
  if (Array.isArray(project.files) && project.files.length) {
    // a multi-file project : repair every file, then load the whole set
    const repaired = []
    let changed = false
    for (const file of project.files) {
      let fileCode = file.code || ''
      try {
        const fixed = await repairCode(fileCode)
        if (fixed !== fileCode) {
          changed = true
          fileCode = fixed
        }
      } catch (e) {
        // best effort : the original file is used anyway
      }
      repaired.push({ path: file.path, code: fileCode })
    }
    editorApi.setFiles(repaired)
    editorApi.setBaseline(editorApi.getCode())
    if (changed) {
      try {
        await projects.saveProject(Object.assign({}, project, { files: repaired, code: editorApi.getCode() }))
      } catch (e) {
        // best effort
      }
    }
  } else {
    const code = await repairCode(project.code)
    if (code !== project.code) {
      // persist the repair, so the broken design is not loaded again
      try {
        await projects.saveProject(Object.assign({}, project, { code }))
      } catch (e) {
        // best effort : the repaired code is used anyway
      }
    }
    // reset the file list too : a previous multi-file project must not leak in
    editorApi.setFiles([{ path: 'index.js', code }])
    editorApi.setBaseline(code)
  }
  editorApi.render()
  await waitFor(() => getParamControls().length > 0)
  applyParamValuesToControls(project.paramValues)
  showToast(`Opened ${project.name}`, 'success')
  return project
}

const createProject = async (name, code, files) => {
  const project = await projects.createProject({
    name: name || 'Untitled',
    code: code === undefined ? editorApi.getCode() : code,
    files: files || (code === undefined ? editorApi.getFiles() : undefined),
    paramValues: {}
  })
  projects.setCurrentId(project.id)
  commands.send({ type: 'setProjectName', data: project.name })
  showToast(`Created ${project.name}`, 'success')
  return project
}

const renameProject = async (id, name) => {
  const project = await projects.renameProject(id, name)
  if (project) {
    if (projects.getCurrentId() === id) commands.send({ type: 'setProjectName', data: project.name })
    showToast(`Renamed to ${project.name}`, 'success')
  }
  return project
}

const duplicateProject = async (id) => {
  const project = await projects.duplicateProject(id)
  if (project) showToast(`Duplicated ${project.name}`, 'success')
  return project
}

const deleteProject = async (id) => {
  await projects.deleteProject(id)
  const remaining = await projects.listProjects()
  if (remaining.length) await openProject(remaining[0].id)
  showToast('Project deleted', 'success')
  return remaining
}

const exportProject = async (id) => {
  const project = await projects.getProject(id)
  if (!project) return
  const filename = `${project.name.replace(/[^a-z0-9-_]+/gi, '_') || 'project'}.js`
  const files = Array.isArray(project.files) ? project.files : []
  const isMulti = files.length > 1 || files.some((file) => file.path.indexOf('/') > -1)
  // a multi-file project is exported as one script with // file: markers,
  // which the AI (and the file-aware importers) can split back apart
  const content = isMulti
    ? files.map((file) => `// file: ${file.path}\n${file.code}`).join('\n\n')
    : project.code
  download(new Blob([content], { type: 'text/javascript' }), filename)
}

const exportAll = async () => {
  const list = await projects.listProjects()
  const backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    currentProjectId: projects.getCurrentId(),
    projects: list
  }
  download(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }), 'jscad-studio-projects.json')
}

const importProjectCode = async (name, code) => {
  const project = await createProject(name, code)
  await openProject(project.id)
  return project
}

const readFile = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(reader.error)
  reader.readAsText(file)
})

const importProjectFile = async (file) => {
  const code = await readFile(file)
  const name = file.name.replace(/\.js$/i, '') || 'Imported'
  return importProjectCode(name, code)
}

const importBackupFile = async (file) => {
  const raw = await readFile(file)
  let data
  try {
    data = JSON.parse(raw)
  } catch (e) {
    showToast('Invalid backup file', 'error')
    return undefined
  }
  const list = Array.isArray(data) ? data : data.projects
  if (!list || !list.length) {
    showToast('Invalid backup file', 'error')
    return undefined
  }
  let last
  for (let index = 0; index < list.length; index++) {
    const item = list[index]
    const project = await projects.createProject({
      name: item.name,
      code: item.code,
      paramValues: item.paramValues
    })
    last = project
  }
  if (last) await openProject(last.id)
  showToast(`Imported ${list.length} project(s)`, 'success')
  return last
}

/*
 * Fetch the starter project, or fall back to a minimal example.
 */
const loadStarter = async () => {
  let code
  try {
    const response = await fetch(STARTER_URL)
    if (response.ok) {
      code = await response.text()
    }
  } catch (e) {
    code = undefined
  }
  if (!code) code = FALLBACK_STARTER
  const project = await projects.createProject({ name: 'Drone', code, paramValues: {} })
  projects.setCurrentId(project.id)
  return project
}

/*
 * The starter project of the old versions failed to render
 * ('roundRadius must be smaller than the radius of all dimensions'), and the
 * broken design was saved in the browsers. The known broken designs are
 * repaired with the current starter code when they are loaded.
 */
const { repairCode } = require('../../utils/starterRepair')

/*
 * Start up: open the last project, or create the starter project.
 */
let persistenceNoticeShown = false

const isSafeMode = () => typeof window !== 'undefined' && !!window.__JSCAD_SAFE__

const initializeProjects = async () => {
  await projects.init()

  // ask the browser to keep the projects, and warn when it refuses
  if (!persistenceNoticeShown) {
    persistenceNoticeShown = true
    try {
      const persistent = await projects.requestPersistence()
      if (!persistent) {
        const already = await projects.isPersistent()
        if (!already) {
          showToast('The storage is not persistent: the browser may delete the projects', 'info')
        }
      }
    } catch (e) {
      // the browser does not support the persistent storage
    }
  }

  // in safe mode, the saved projects are ignored : nothing is deleted
  if (isSafeMode()) {
    const starter = await loadStarter()
    await openProject(starter.id)
    return starter
  }

  const current = await projects.getCurrentProject()
  if (current && (current.code || (Array.isArray(current.files) && current.files.length))) {
    await openProject(current.id)
    return current
  }
  const list = await projects.listProjects()
  if (list.length && (list[0].code || (Array.isArray(list[0].files) && list[0].files.length))) {
    await openProject(list[0].id)
    return list[0]
  }
  const starter = await loadStarter()
  await openProject(starter.id)
  return starter
}

/*
 * Offer to restore a draft, when the draft is newer than the saved project.
 */
const offerDraftRestore = async () => {
  if (isSafeMode()) return false
  const draft = await projects.getDraft()
  if (!draft || !draft.code) return false
  const current = await projects.getCurrentProject()
  const currentUpdated = current ? new Date(current.updatedAt).getTime() : 0
  const draftUpdated = new Date(draft.updatedAt).getTime()
  if (draftUpdated <= currentUpdated) return false
  const { showToastWithAction } = require('../views/toast')
  showToastWithAction('A newer draft was found', 'Restore draft', async () => {
    if (Array.isArray(draft.files) && draft.files.length) {
      const repaired = []
      for (const file of draft.files) {
        let fileCode = file.code || ''
        try {
          fileCode = await repairCode(fileCode)
        } catch (e) {
          // best effort : the original file is used anyway
        }
        repaired.push({ path: file.path, code: fileCode })
      }
      editorApi.setFiles(repaired)
    } else {
      const code = await repairCode(draft.code)
      editorApi.setFiles([{ path: 'index.js', code }])
    }
    editorApi.setBaseline(editorApi.getCode())
    editorApi.render()
    await projects.clearDraft()
    showToast('Draft restored', 'success')
  })
  return true
}

/*
 * Keep a draft of the current work, so a crash never loses everything.
 */
const startDraftAutosave = (getState) => {
  const timer = setInterval(async () => {
    try {
      if (!editorApi.isDirty()) return
      const state = getState()
      const design = (state && state.design) || {}
      await projects.saveDraft({
        code: editorApi.getCode(),
        files: editorApi.getFiles(),
        paramValues: design.parameterValues || {}
      })
    } catch (e) {
      // ignore, the draft is best effort
    }
  }, 5000)
  return timer
}

module.exports = {
  openProject,
  createProject,
  renameProject,
  duplicateProject,
  deleteProject,
  exportProject,
  exportAll,
  importProjectFile,
  importBackupFile,
  loadStarter,
  initializeProjects,
  offerDraftRestore,
  startDraftAutosave,
  applyParamValuesToControls
}
