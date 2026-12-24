/*
 * Integration tests of the project flow : the app dependencies (editor, toast,
 * storage, commands) are mocked, the repair of the known broken starter
 * designs is real.
 */
const test = require('ava')
const path = require('path')

require('browser-env')()

// ---- mock the app dependencies before loading the flow ----
const calls = { setCode: [], setFiles: [], saved: [], toasts: [], rendered: 0 }
let currentProject

const mockModule = (exports, rel, fromDir) => {
  const filename = require.resolve(rel, { paths: [fromDir] })
  require.cache[filename] = { id: filename, filename, loaded: true, exports }
}

const flowDir = path.join(__dirname)
mockModule({
  editorApi: {
    isReady: () => true,
    isDirty: () => false,
    setCode: (code) => calls.setCode.push(code),
    setFiles: (files) => calls.setFiles.push(files),
    getFiles: () => [{ path: 'index.js', code: '' }],
    setBaseline: () => {},
    render: () => { calls.rendered++ },
    getCode: () => ''
  }
}, '../views/editor', flowDir)
mockModule({
  showToast: (message, kind) => calls.toasts.push([message, kind]),
  showToastWithAction: (message, action, fn) => calls.toasts.push([message, 'action'])
}, '../views/toast', flowDir)
mockModule({
  init: async () => {},
  requestPersistence: async () => true,
  isPersistent: async () => true,
  getCurrentProject: async () => currentProject,
  setCurrentId: () => {},
  listProjects: async () => (currentProject ? [currentProject] : []),
  getProject: async (id) => (currentProject && currentProject.id === id ? currentProject : undefined),
  saveProject: async (project) => { calls.saved.push(project); currentProject = project },
  getDraft: async () => undefined,
  clearDraft: async () => {},
  createProject: async (data) => Object.assign({ id: 'starter', paramValues: {} }, data)
}, '../../storage/projects', flowDir)
mockModule({ send: () => {} }, '../../utils/commands', flowDir)

// the starter fetch : the 'fixed' starter code
global.fetch = async () => ({
  ok: true,
  text: async () => 'FIXED STARTER CODE\nparametric quadcopter drone'
})
window.fetch = global.fetch

const flow = require('./projects')

// the broken starter of the old versions
const BROKEN = `// title : Parametric Quadcopter Drone Design
// rounded
const prop = roundedCuboid({ size: [p.armWidth, p.armWidth, p.armHeight], roundRadius: p.armWidth / 3, segments: 16 })
`

test.serial('a saved broken starter project is repaired when opened', async (t) => {
  calls.setCode.length = 0
  calls.setFiles.length = 0
  calls.saved.length = 0
  currentProject = { id: 'p1', name: 'Drone', code: BROKEN, paramValues: {} }

  await flow.openProject('p1')

  t.is(calls.setFiles[0][0].code, 'FIXED STARTER CODE\nparametric quadcopter drone', 'the repaired code goes to the editor')
  t.is(calls.saved.length, 1, 'the repair is persisted')
  t.is(calls.saved[0].code, 'FIXED STARTER CODE\nparametric quadcopter drone')
})

test.serial('a healthy project keeps its code', async (t) => {
  calls.setCode.length = 0
  calls.setFiles.length = 0
  calls.saved.length = 0
  currentProject = { id: 'p2', name: 'Custom', code: 'const main = () => 1', paramValues: {} }

  await flow.openProject('p2')

  t.is(calls.setFiles[0][0].code, 'const main = () => 1')
  t.is(calls.saved.length, 0, 'nothing is saved')
})

test.serial('the start up opens the saved project through the repair', async (t) => {
  calls.setCode.length = 0
  calls.setFiles.length = 0
  calls.saved.length = 0
  currentProject = { id: 'p3', name: 'Drone', code: BROKEN, paramValues: {} }

  const opened = await flow.initializeProjects()

  t.is(opened.id, 'p3')
  t.is(calls.setFiles[0][0].code, 'FIXED STARTER CODE\nparametric quadcopter drone', 'the broken starter is repaired at the start up')
})

test.serial('a multi-file project opens with its whole file set', async (t) => {
  calls.setCode.length = 0
  calls.setFiles.length = 0
  calls.saved.length = 0
  currentProject = {
    id: 'p4',
    name: 'Detailed',
    code: 'const main = () => []',
    files: [
      { path: 'index.js', code: 'const main = () => []\nmodule.exports = { main }' },
      { path: 'parts/wheel.js', code: 'module.exports = () => 1' }
    ],
    paramValues: {}
  }

  await flow.openProject('p4')

  t.is(calls.setFiles.length, 1)
  t.deepEqual(calls.setFiles[0].map((file) => file.path), ['index.js', 'parts/wheel.js'])
  t.is(calls.setFiles[0][1].code, 'module.exports = () => 1')
  t.is(calls.saved.length, 0, 'nothing needed repair')
})
