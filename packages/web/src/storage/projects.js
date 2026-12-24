/*
 * Project storage.
 *
 * IndexedDB is used when available, local storage is the fallback.
 * A project is: { id, name, code, files?, paramValues, createdAt, updatedAt, versions[] }
 * `code` is the main script (kept for compatibility), `files` the
 * optional multi-file set [{ path, code }] of a folder project.
 * A version is: { id, label, code, files?, createdAt }
 */

const idb = require('./idb')
const { pickMainFile } = require('../ai/files')

const DB_NAME = 'jscad-studio'
const DB_VERSION = 1
const PROJECT_STORE = 'projects'
const KV_STORE = 'kv'
const LOCAL_KEY = 'jscad-studio:data'
const SCHEMA_VERSION = 2
const MAX_VERSIONS = 50

const CURRENT_KEY = 'currentProjectId'
const DRAFT_KEY = 'draft'

let db = null
let useLocalStorage = false
let currentId = null
let projectsCache = []

const now = () => new Date().toISOString()

const makeId = (prefix) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`

const copyFiles = (files) => (Array.isArray(files) && files.length
  ? files.map((file) => ({ path: file.path, code: file.code || '' }))
  : undefined)

const mainCodeOfFiles = (files) => {
  const main = pickMainFile(Array.isArray(files) ? files : [])
  return main ? main.code : ''
}

const makeVersion = (label, code, files) => {
  const version = {
    id: makeId('version'),
    label: label || 'manual save',
    code: code || mainCodeOfFiles(files),
    createdAt: now()
  }
  const copied = copyFiles(files)
  if (copied) version.files = copied
  return version
}

const makeProject = (data) => {
  const source = data || {}
  const files = copyFiles(source.files)
  const project = {
    id: source.id || makeId('project'),
    name: source.name || 'Untitled',
    code: source.code || mainCodeOfFiles(files),
    paramValues: source.paramValues || {},
    createdAt: source.createdAt || now(),
    updatedAt: now(),
    versions: source.versions || []
  }
  if (files) project.files = files
  return project
}

/* --- local storage fallback --- */

const emptyData = () => ({ version: SCHEMA_VERSION, projects: [], currentId: undefined, draft: undefined })

const readLocal = () => {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY)
    if (!raw) return emptyData()
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object') return emptyData()
    return {
      version: SCHEMA_VERSION,
      projects: Array.isArray(data.projects) ? data.projects : [],
      currentId: data.currentId,
      draft: data.draft
    }
  } catch (e) {
    console.warn('unable to read the project data', e)
    return emptyData()
  }
}

const writeLocal = (data) => {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(Object.assign({}, data, { version: SCHEMA_VERSION })))
    return true
  } catch (e) {
    console.warn('unable to write the project data', e)
    return false
  }
}

const updateLocal = (changes) => {
  const data = readLocal()
  const updated = Object.assign({}, data, changes)
  writeLocal(updated)
  return updated
}

/* --- initialisation --- */

const init = async () => {
  if (db || useLocalStorage) return useLocalStorage ? 'localStorage' : 'indexedDB'
  try {
    db = await idb.openDatabase(DB_NAME, DB_VERSION, (database) => {
      if (!database.objectStoreNames.contains(PROJECT_STORE)) {
        database.createObjectStore(PROJECT_STORE, { keyPath: 'id' })
      }
      if (!database.objectStoreNames.contains(KV_STORE)) {
        database.createObjectStore(KV_STORE)
      }
    })
  } catch (e) {
    console.warn('IndexedDB is not available, using local storage', e)
    db = null
    useLocalStorage = true
    currentId = readLocal().currentId || null
    projectsCache = readLocal().projects
    return 'localStorage'
  }
  try {
    const stored = await idb.get(db, KV_STORE, CURRENT_KEY)
    currentId = stored || null
    projectsCache = await idb.getAll(db, PROJECT_STORE)
  } catch (e) {
    // the database is broken : the local storage is used instead
    console.warn('unable to read the project data, using local storage', e)
    db = null
    useLocalStorage = true
    currentId = readLocal().currentId || null
    projectsCache = readLocal().projects
    return 'localStorage'
  }
  return 'indexedDB'
}

/* --- projects --- */

const listProjects = async () => {
  if (!db && !useLocalStorage) await init()
  if (useLocalStorage) {
    projectsCache = readLocal().projects
  } else {
    try {
      projectsCache = await idb.getAll(db, PROJECT_STORE)
    } catch (e) {
      console.warn('unable to list the projects', e)
      projectsCache = []
    }
  }
  return projectsCache.slice().sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
}

const getProject = async (id) => {
  const projects = await listProjects()
  return projects.find((project) => project.id === id)
}

const saveProject = async (project) => {
  if (!db && !useLocalStorage) await init()
  const updated = Object.assign({}, project, { updatedAt: now() })
  if (!updated.id) updated.id = makeId('project')
  if (useLocalStorage) {
    const data = readLocal()
    const projects = data.projects.slice()
    const index = projects.findIndex((item) => item.id === updated.id)
    if (index > -1) projects[index] = updated
    else projects.push(updated)
    writeLocal(Object.assign({}, data, { projects }))
    projectsCache = projects
    return updated
  }
  await idb.put(db, PROJECT_STORE, updated)
  const index = projectsCache.findIndex((item) => item.id === updated.id)
  if (index > -1) projectsCache[index] = updated
  else projectsCache.push(updated)
  return updated
}

const createProject = async (data) => {
  const project = makeProject(data)
  await saveProject(project)
  return project
}

const deleteProject = async (id) => {
  if (!db && !useLocalStorage) await init()
  if (useLocalStorage) {
    const data = readLocal()
    const projects = data.projects.filter((project) => project.id !== id)
    writeLocal(Object.assign({}, data, { projects }))
    projectsCache = projects
    return projects
  }
  await idb.remove(db, PROJECT_STORE, id)
  projectsCache = projectsCache.filter((project) => project.id !== id)
  return projectsCache
}

const renameProject = async (id, name) => {
  const project = await getProject(id)
  if (!project) return undefined
  return saveProject(Object.assign({}, project, { name }))
}

const duplicateProject = async (id) => {
  const project = await getProject(id)
  if (!project) return undefined
  const copy = makeProject({
    name: `${project.name} (copy)`,
    code: project.code,
    files: copyFiles(project.files),
    paramValues: project.paramValues
  })
  await saveProject(copy)
  return copy
}

/* --- versions --- */

const pushVersion = async (id, label, code, files) => {
  const project = await getProject(id)
  if (!project) return undefined
  const versions = (project.versions || []).concat([makeVersion(label, code, files)])
  const capped = versions.slice(Math.max(0, versions.length - MAX_VERSIONS))
  return saveProject(Object.assign({}, project, { versions: capped }))
}

const getVersions = async (id) => {
  const project = await getProject(id)
  return (project && project.versions) || []
}

const restoreVersion = async (id, versionId) => {
  const project = await getProject(id)
  if (!project) return undefined
  const version = (project.versions || []).find((item) => item.id === versionId)
  if (!version) return undefined
  const restored = Object.assign({}, project, { code: version.code })
  const files = copyFiles(version.files)
  if (files) restored.files = files
  else delete restored.files
  return saveProject(restored)
}

/* --- parameter presets --- */

/*
 * The named sets of parameter values of a project.
 */
const getPresets = async (id) => {
  const project = await getProject(id)
  return (project && project.presets) || []
}

const savePreset = async (id, name, values) => {
  const project = await getProject(id)
  if (!project) return undefined
  const presets = (project.presets || []).filter((preset) => preset.name !== name)
  presets.push({ name, values: values || {}, createdAt: new Date().toISOString() })
  return saveProject(Object.assign({}, project, { presets }))
}

const deletePreset = async (id, name) => {
  const project = await getProject(id)
  if (!project) return undefined
  const presets = (project.presets || []).filter((preset) => preset.name !== name)
  return saveProject(Object.assign({}, project, { presets }))
}

/* --- current project --- */

const getCurrentId = () => currentId

const setCurrentId = (id) => {
  currentId = id
  if (!db && !useLocalStorage) {
    init().then(() => {
      if (useLocalStorage) updateLocal({ currentId: id })
      else idb.put(db, KV_STORE, id, CURRENT_KEY).catch(() => {})
    })
    return
  }
  if (useLocalStorage) updateLocal({ currentId: id })
  else idb.put(db, KV_STORE, id, CURRENT_KEY).catch(() => {})
}

const getCurrentProject = async () => {
  const id = getCurrentId()
  if (!id) return undefined
  return getProject(id)
}

/* --- draft (crash protection) --- */

const getDraft = async () => {
  if (!db && !useLocalStorage) await init()
  if (useLocalStorage) return readLocal().draft
  try {
    return await idb.get(db, KV_STORE, DRAFT_KEY)
  } catch (e) {
    console.warn('unable to read the draft', e)
    return undefined
  }
}

const saveDraft = async (data) => {
  if (!db && !useLocalStorage) await init()
  const draft = Object.assign({}, data, { updatedAt: now() })
  if (useLocalStorage) updateLocal({ draft })
  else await idb.put(db, KV_STORE, draft, DRAFT_KEY)
  return draft
}

const clearDraft = async () => {
  if (!db && !useLocalStorage) await init()
  if (useLocalStorage) updateLocal({ draft: undefined })
  else await idb.remove(db, KV_STORE, DRAFT_KEY)
}

/* --- storage persistence --- */

const requestPersistence = async () => {
  if (!navigator.storage || !navigator.storage.persist) return false
  try {
    return await navigator.storage.persist()
  } catch (e) {
    return false
  }
}

const isPersistent = async () => {
  if (!navigator.storage || !navigator.storage.persisted) return false
  try {
    return await navigator.storage.persisted()
  } catch (e) {
    return false
  }
}

module.exports = {
  init,
  listProjects,
  getProject,
  saveProject,
  createProject,
  deleteProject,
  renameProject,
  duplicateProject,
  pushVersion,
  getVersions,
  restoreVersion,
  getPresets,
  savePreset,
  deletePreset,
  getCurrentId,
  setCurrentId,
  getCurrentProject,
  getDraft,
  saveDraft,
  clearDraft,
  requestPersistence,
  isPersistent
}
