/*
 * Project storage.
 *
 * Phase 1 : a single project, kept in local storage.
 * Phase 2 : replaces this implementation with IndexedDB (local storage fallback),
 *           multiple projects, version history and drafts.
 *
 * The interface is stable, so that the UI does not have to change.
 */

const PROJECTS_KEY = 'jscad-studio:projects'
const CURRENT_KEY = 'jscad-studio:current'
const DRAFT_KEY = 'jscad-studio:draft'

const now = () => new Date().toISOString()

const readJson = (key, fallback) => {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw)
  } catch (e) {
    return fallback
  }
}

const writeJson = (key, data) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(data))
    return true
  } catch (e) {
    console.warn('unable to write to local storage', e)
    return false
  }
}

const remove = (key) => {
  try {
    window.localStorage.removeItem(key)
  } catch (e) {
    console.warn('unable to remove from local storage', e)
  }
}

const makeProject = (data) => {
  const source = data || {}
  return {
    id: source.id || 'current',
    name: source.name || 'Untitled',
    code: source.code || '',
    paramValues: source.paramValues || {},
    createdAt: source.createdAt || now(),
    updatedAt: now(),
    versions: source.versions || []
  }
}

const listProjects = async () => {
  const projects = readJson(PROJECTS_KEY, [])
  if (!projects.length) {
    const project = makeProject({ id: 'current', name: 'Untitled' })
    writeJson(PROJECTS_KEY, [project])
    return [project]
  }
  return projects
}

const getProject = async (id) => {
  const projects = await listProjects()
  return projects.find((project) => project.id === id)
}

const saveProject = async (project) => {
  const projects = await listProjects()
  const updated = Object.assign({}, project, { updatedAt: now() })
  const index = projects.findIndex((item) => item.id === updated.id)
  if (index > -1) {
    projects[index] = updated
  } else {
    projects.push(updated)
  }
  writeJson(PROJECTS_KEY, projects)
  return updated
}

const createProject = async (data) => {
  const projects = await listProjects()
  const project = makeProject(Object.assign({}, data, {
    id: `project-${Date.now()}`,
    createdAt: now()
  }))
  projects.push(project)
  writeJson(PROJECTS_KEY, projects)
  return project
}

const deleteProject = async (id) => {
  const projects = await listProjects()
  const remaining = projects.filter((project) => project.id !== id)
  writeJson(PROJECTS_KEY, remaining)
  return remaining
}

const renameProject = async (id, name) => {
  const project = await getProject(id)
  if (!project) return undefined
  return saveProject(Object.assign({}, project, { name }))
}

const duplicateProject = async (id) => {
  const project = await getProject(id)
  if (!project) return undefined
  return createProject(Object.assign({}, project, {
    id: undefined,
    name: `${project.name} (copy)`
  }))
}

const getCurrentId = () => readJson(CURRENT_KEY, 'current')

const setCurrentId = (id) => writeJson(CURRENT_KEY, id)

const getDraft = async () => readJson(DRAFT_KEY, undefined)

const saveDraft = async (data) => writeJson(DRAFT_KEY, Object.assign({}, data, { updatedAt: now() }))

const clearDraft = async () => remove(DRAFT_KEY)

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
  listProjects,
  getProject,
  saveProject,
  createProject,
  deleteProject,
  renameProject,
  duplicateProject,
  getCurrentId,
  setCurrentId,
  getDraft,
  saveDraft,
  clearDraft,
  requestPersistence,
  isPersistent
}
