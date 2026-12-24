const html = require('nanohtml')

const CodeMirror = require('codemirror')
require('codemirror/mode/javascript/javascript')
require('codemirror/addon/hint/javascript-hint')

const editorOptions = {
  mode: 'javascript',
  indentUnit: 2,
  smartIndent: false,
  indentWithTabs: false,
  lineNumbers: true,
  autofocus: false
}

let editor
let wrapper
let editorCallbackToStream
let baseline = ''
let suppressChange = false
let saveHandler
let lastSyncedMainPath = ''
let lastSyncedSource = ''
let lastSyncedFilesSig = ''

/*
 * The files of the project : [{ path, code }]. The editor buffer always
 * shows (and edits) the active file. getCode() stays backward compatible :
 * it returns the code of the main file (index.js), as before multi-file.
 */
let filesList = [{ path: 'index.js', code: '' }]
let activePath = 'index.js'
let baselineFilesSig = ''

const {
  normalizeFiles, normalizePath, pickMainFile,
  filesToEntries, entriesToFiles, filesSignature
} = require('../../ai/files')

let fileSelectEl
let deleteFileBtnEl
let nameRowEl
let nameInputEl
let nameKind = 'file'

const changeCallbacks = []

/*
 * Report an error to the application (and to the console).
 */
const reportError = (message, detail) => {
  if (typeof window !== 'undefined' && typeof window.__jscadReportError === 'function') {
    window.__jscadReportError(message, detail)
  } else {
    console.error(message, detail)
  }
}

/*
 * Show a message in the editor panel, when the editor cannot be started.
 * The application must remain usable : the failure is visible, but it does
 * not stop the other panels.
 */
const showEditorError = (message) => {
  if (!wrapper) return
  const notice = wrapper.querySelector('.editorError')
  if (notice) {
    notice.textContent = message
    return
  }
  const element = html`<div class='editorError' role='alert'>${message}</div>`
  const textarea = wrapper.querySelector('textarea')
  wrapper.insertBefore(element, textarea)
}

/*
 * Create a file tree from the contents of the editor
 */
const createFileTree = (source) => {
  if (source && source.length > 0) {
    return [{ ext: 'js', fullPath: '/changes.js', mimetype: 'javascript', name: 'changes.js', source }]
  }
  return null
}

const mainFileOf = (list) => pickMainFile(list) || (list && list[0])

const isMultiFile = (list) => (list || []).length > 1 || (list || []).some((file) => file.path.indexOf('/') > -1)

/*
 * The buffer is the source of truth for the active file : copy it back
 * into the file list before reading the list anywhere.
 */
const syncBufferToActive = () => {
  if (!editor) return
  const entry = filesList.find((file) => file.path === activePath)
  if (entry) entry.code = editor.getValue()
}

const getFilesList = () => {
  syncBufferToActive()
  return normalizeFiles(filesList)
}

const mainCode = () => {
  const main = mainFileOf(getFilesList())
  return main ? main.code : ''
}

// the pristine file set (empty index.js) is the initial baseline
baselineFilesSig = filesSignature(filesList)

/*
 * The tree to evaluate : the legacy single file for a one-file project,
 * the folder tree for a multi-file project. An empty main file evaluates
 * to nothing (as before : the previous render stays on screen).
 */
const createFileTreeFromFiles = () => {
  const files = getFilesList()
  const main = mainFileOf(files)
  if (!main || !main.code) return null
  if (!isMultiFile(files)) return createFileTree(main.code)
  return filesToEntries(files)
}

const loadActiveIntoEditor = () => {
  if (!editor) return
  const entry = filesList.find((file) => file.path === activePath) || filesList[0]
  suppressChange = true
  editor.setValue(entry ? entry.code : '')
  editor.setCursor(0, 0)
  editor.refresh()
  suppressChange = false
}

const refreshFileBar = () => {
  if (!fileSelectEl) return
  fileSelectEl.innerHTML = ''
  filesList.forEach((file) => {
    const option = document.createElement('option')
    option.value = file.path
    option.textContent = file.path
    fileSelectEl.appendChild(option)
  })
  fileSelectEl.value = activePath
  if (deleteFileBtnEl) deleteFileBtnEl.disabled = filesList.length <= 1
}

const showNameRow = (kind) => {
  if (!nameRowEl || !nameInputEl) return
  nameKind = kind
  nameInputEl.placeholder = kind === 'folder' ? 'parts (folder)' : 'parts/wheel.js'
  nameRowEl.hidden = false
  nameInputEl.value = ''
  if (typeof nameInputEl.focus === 'function') nameInputEl.focus()
}

const hideNameRow = () => {
  if (nameRowEl) nameRowEl.hidden = true
}

const notifyChange = (code) => {
  changeCallbacks.forEach((callback) => {
    try {
      callback(code)
    } catch (e) {
      console.warn('editor change callback failed', e)
    }
  })
}

/*
 * Create a HTML wrapper for the editor (single instance)
 */
const createWrapper = (state, callbackToStream) => {
  if (!wrapper) {
    wrapper = html`
    <section class='popup-menu' id='editor' key='editor' style='visibility:${state.activeTool === 'editor' ? 'visible' : 'hidden'}'>
    <textarea>
    </textarea>
    </section>
    `
    wrapper.onkeydown = (e) => e.stopPropagation()
    wrapper.onkeyup = (e) => e.stopPropagation()

    // the text area of the editor : it is retrieved explicitly, as the panel
    // contains other elements (the toolbar of the snippets)
    const textarea = wrapper.querySelector('textarea')
    if (!textarea) {
      editor = undefined
      showEditorError('the editor could not be started: the text area is missing')
      reportError('the editor could not be started', 'the text area of the editor panel is missing')
      return wrapper
    }

    // a small toolbar, with the snippets
    const toolbar = html`<div class='editorToolbar'>
      <button type='button' id='openSnippetsBtn' class='editorToolbarButton'>Snippets</button>
      <button type='button' id='clearCodeBtn' class='editorToolbarButton editorToolbarDanger' title='Delete all code'>Delete all code</button>
    </div>`
    wrapper.insertBefore(toolbar, textarea)
    toolbar.querySelector('#openSnippetsBtn').onclick = () => {
      const { openSnippetsDrawer } = require('./snippets')
      openSnippetsDrawer()
    }
    // delete all the code of the editor, with an undo in the toast
    toolbar.querySelector('#clearCodeBtn').onclick = () => {
      const previousFiles = editorApi.getFiles()
      if (!previousFiles.some((file) => file.code)) return
      editorApi.setFiles(previousFiles.map((file) => ({ path: file.path, code: '' })))
      const { showToastWithAction } = require('./toast')
      showToastWithAction('All code deleted', 'Undo', () => {
        editorApi.setFiles(previousFiles)
      })
    }

    // the file bar : multi-file projects (index.js + parts/...)
    const fileBar = html`<div class='editorFileBar'>
      <select id='fileSelect' class='editorFileSelect' title='Open a file of the project'></select>
      <button type='button' id='newFileBtn' class='editorToolbarButton' title='Create a new file'>+ File</button>
      <button type='button' id='newFolderBtn' class='editorToolbarButton' title='Create a new folder'>+ Folder</button>
      <button type='button' id='deleteFileBtn' class='editorToolbarButton editorToolbarDanger' title='Delete the open file'>Delete file</button>
    </div>`
    wrapper.insertBefore(fileBar, textarea)
    fileSelectEl = fileBar.querySelector('#fileSelect')
    deleteFileBtnEl = fileBar.querySelector('#deleteFileBtn')
    fileSelectEl.onchange = () => editorApi.openFile(fileSelectEl.value)
    fileBar.querySelector('#newFileBtn').onclick = () => showNameRow('file')
    fileBar.querySelector('#newFolderBtn').onclick = () => showNameRow('folder')
    deleteFileBtnEl.onclick = () => editorApi.deleteActiveFile()

    // inline naming row for the new file / folder
    const nameRow = html`<div class='editorFileNameRow' hidden>
      <input id='fileNameInput' class='editorFileNameInput' type='text' autocapitalize='off' autocorrect='off' spellcheck='false' autocomplete='off'>
      <button type='button' id='fileNameOk' class='editorToolbarButton'>Create</button>
      <button type='button' id='fileNameCancel' class='editorToolbarButton'>Cancel</button>
    </div>`
    wrapper.insertBefore(nameRow, textarea)
    nameRowEl = nameRow.querySelector('.editorFileNameRow') || nameRow
    nameInputEl = nameRow.querySelector('#fileNameInput')
    nameRow.querySelector('#fileNameOk').onclick = () => {
      editorApi.createFile(nameInputEl.value, nameKind === 'folder')
      hideNameRow()
    }
    nameRow.querySelector('#fileNameCancel').onclick = () => hideNameRow()
    nameInputEl.onkeydown = (e) => {
      if (e.key === 'Enter') {
        editorApi.createFile(nameInputEl.value, nameKind === 'folder')
        hideNameRow()
      } else if (e.key === 'Escape') {
        hideNameRow()
      }
    }
    refreshFileBar()

    // and add the editor
    try {
      editor = CodeMirror.fromTextArea(textarea, editorOptions)
    } catch (error) {
      editor = undefined
      const message = `the editor could not be started: ${error && error.message ? error.message : error}`
      showEditorError(message)
      reportError('the editor could not be started', error && error.stack ? error.stack : String(error))
      return wrapper
    }

    // the keyboard of a phone should not change the code
    const input = editor.getInputField()
    input.setAttribute('autocapitalize', 'off')
    input.setAttribute('autocorrect', 'off')
    input.setAttribute('spellcheck', 'false')
    input.setAttribute('autocomplete', 'off')

    // a row of symbols, above the keyboard
    const symbolRow = require('./symbolRow')(editor)
    wrapper.appendChild(symbolRow)

    editor.on('change', (cm, change) => {
      if (suppressChange) return
      if (change.origin === 'setValue') return
      syncBufferToActive()
      notifyChange(mainCode())
    })

    // inject style sheet for the editor
    const head = document.getElementsByTagName('HEAD')[0]
    const link = document.createElement('LINK')
    link.rel = 'stylesheet'
    link.href = './css/codemirror.css'
    head.appendChild(link)
  }
  return wrapper
}

const isEditorFocused = () => {
  if (!editor) return false
  const active = document.activeElement
  if (!active) return false
  return active === editor.getInputField()
}

const save = async () => {
  const payload = { code: mainCode(), files: getFilesList() }
  if (saveHandler) {
    await saveHandler(payload)
  }
  baseline = payload.code
  baselineFilesSig = filesSignature(payload.files)
}

/*
 * The editor API, exposed for other parts of the application.
 * No globals, except window.__jscadStudio (see index.js)
 */
const editorApi = {
  // the code of the main file (index.js) : the historic single-file view
  getCode: () => mainCode(),

  /*
   * Set the code of the main file (index.js). In a one-file project that
   * is the only file ; in a multi-file project an AI answer or an undo
   * always lands in the entry file, never in a part file.
   */
  setCode: (code, options) => {
    const opts = options || {}
    const value = code === undefined || code === null ? '' : code
    syncBufferToActive()
    const main = mainFileOf(filesList)
    if (main) main.code = value
    else filesList = [{ path: 'index.js', code: value }]
    if (!editor) return
    loadActiveIntoEditor()
    if (!opts.silent) notifyChange(mainCode())
  },

  // all the files of the project [{ path, code }]
  getFiles: () => getFilesList(),

  // replace the whole file set (AI multi-file answers, project loading)
  setFiles: (files, options) => {
    const opts = options || {}
    const list = normalizeFiles(files || [])
    filesList = list.length ? list : [{ path: 'index.js', code: '' }]
    const main = mainFileOf(filesList)
    activePath = main ? main.path : filesList[0].path
    loadActiveIntoEditor()
    refreshFileBar()
    if (!opts.silent) notifyChange(mainCode())
  },

  // open another file in the buffer (the current edits are kept)
  openFile: (path) => {
    const target = normalizePath(path)
    if (!target || target === activePath) return false
    if (!filesList.some((file) => file.path === target)) return false
    syncBufferToActive()
    activePath = target
    loadActiveIntoEditor()
    refreshFileBar()
    notifyChange(mainCode())
    return true
  },

  // create a file (or a folder, with an index.js inside) and open it
  createFile: (rawPath, isFolder) => {
    syncBufferToActive()
    const wanted = isFolder
      ? normalizePath(`${String(rawPath || '').trim()}/index.js`)
      : normalizePath(rawPath)
    if (!wanted) return null
    let path = wanted
    let counter = 1
    while (filesList.some((file) => file.path === path)) {
      counter++
      path = wanted.replace(/\.js$/, `${counter}.js`)
      if (counter > 50) return null
    }
    const stub = isFolder
      ? '// new folder : export a part from here, or leave empty\nmodule.exports = {}\n'
      : '// new file\n'
    filesList.push({ path, code: stub })
    activePath = path
    loadActiveIntoEditor()
    refreshFileBar()
    notifyChange(mainCode())
    return path
  },

  // delete the open file (never the last remaining one)
  deleteActiveFile: () => {
    if (filesList.length <= 1) return false
    syncBufferToActive()
    filesList = filesList.filter((file) => file.path !== activePath)
    const main = mainFileOf(filesList)
    activePath = main ? main.path : filesList[0].path
    loadActiveIntoEditor()
    refreshFileBar()
    notifyChange(mainCode())
    return true
  },

  getActivePath: () => activePath,
  isMultiFile: () => isMultiFile(getFilesList()),

  getSelection: () => (editor ? editor.getSelection() : ''),

  // insert some code at the cursor (or in place of the selection)
  insertAtCursor: (text) => {
    if (!editor) return false
    const cursor = editor.getCursor()
    editor.replaceSelection(text === undefined || text === null ? '' : String(text))
    editor.setCursor(cursor.line, cursor.ch + String(text).length)
    editor.refresh()
    notifyChange(editor.getValue())
    return true
  },

  // evaluate the current editor files only. NO save.
  render: () => {
    if (!editorCallbackToStream) return false
    const fileTree = createFileTreeFromFiles()
    if (!fileTree) return false
    editorCallbackToStream.callback({ type: 'read', id: 'loadRemote', data: fileTree })
    return true
  },

  // persist the project, then render
  saveAndRender: async () => {
    await save()
    return editorApi.render()
  },

  isDirty: () => filesSignature(getFilesList()) !== baselineFilesSig,

  onChange: (callback) => {
    changeCallbacks.push(callback)
    return () => {
      const index = changeCallbacks.indexOf(callback)
      if (index > -1) changeCallbacks.splice(index, 1)
    }
  },

  // internal helpers, used by the views and the application shell
  isFocused: isEditorFocused,
  setSaveHandler: (handler) => { saveHandler = handler },
  setBaseline: (code) => {
    syncBufferToActive()
    baseline = code === undefined || code === null ? mainCode() : code
    baselineFilesSig = filesSignature(filesList)
  },
  getBaseline: () => baseline,
  isReady: () => !!editor
}

/*
 * Create the editor wrapper for handling changes to file contents.
 *
 * Note: A project is a set of files (usually index.js + parts). Only javascript
 * files are loaded into the editor. No external formats.
 */
const editorWrapper = (state, callbackToStream) => {
  const el = createWrapper(state, callbackToStream)
  editorCallbackToStream = callbackToStream

  // and adjust the state
  if (state.activeTool === 'editor') {
    el.style.visibility = 'visible'
    el.focus()

    // the appearance of the editor
    const fontSize = state.design && state.design.editorFontSize ? state.design.editorFontSize : 14
    el.style.setProperty('--editor-font-size', `${fontSize}px`)
    if (editor) {
      editor.setOption('lineWrapping', !!(state.design && state.design.editorLineWrap))
      editor.setOption('viewportMargin', 20)
    }

    let compileShortcut = state.shortcuts.find((shortcut) => shortcut.args === 'reevaluate')
    if (!compileShortcut) compileShortcut = { args: 'Shift-Enter' }
    let key = compileShortcut.key.toUpperCase()
    // can you say PAIN? codemirror has very specific control prefixes!
    key = key.replace(/enter/i, 'Enter')
    key = key.replace(/alt[+-]/i, 'Alt-')
    key = key.replace(/cmd[+-]/i, 'Cmd-')
    key = key.replace(/control[+-]/i, 'Ctrl-')
    key = key.replace(/shift[+-]/i, 'Shift-')

    const extraKeys = {
      Tab: (cm) => {
        const spaces = Array(cm.getOption('indentUnit') + 1).join(' ')
        cm.replaceSelection(spaces)
      },
      'Ctrl-S': (cm) => {
        cm.getInputField().blur()
        editorApi.saveAndRender()
        return false
      },
      'Cmd-S': (cm) => {
        cm.getInputField().blur()
        editorApi.saveAndRender()
        return false
      }
    }
    extraKeys[key] = (cm) => {
      editorApi.render()
      return false
    }

    if (editor) {
      editor.setOption('extraKeys', extraKeys)

      editor.focus()
      editor.scrollIntoView({ line: 0, ch: 0 })
      // workaround to make content appear without clicking the editor after loading an example
      // call the refresh in a setTimeout to force js to run it in the next global event loop
      setTimeout(() => editor.refresh(), 0)
    }
  } else {
    el.style.visibility = 'hidden'
  }

  // and adjust the contents if any
  // NOTE: the contents are only replaced when another design was loaded.
  // Rendering the editor contents changes the design as well, but must not
  // discard the changes made by the user.
  if (state.design && state.design.filesAndFolders) {
    if (state.design.filesAndFolders.length === 1) {
      const file0 = state.design.filesAndFolders[0]
      if (file0 && Array.isArray(file0.children)) {
        // a multi-file design : load the whole file set into the editor
        const files = entriesToFiles(state.design.filesAndFolders)
        const sig = filesSignature(files)
        if (sig !== lastSyncedFilesSig) {
          editorApi.setFiles(files)
          editorApi.setBaseline(mainCode())
          lastSyncedFilesSig = sig
          lastSyncedMainPath = state.design.mainPath || ''
          lastSyncedSource = mainCode()
          if (editor) setTimeout(() => editor.refresh(), 0)
        }
      } else {
        let source = file0.source ? file0.source : ''
        if (file0.mimetype) {
          if (file0.mimetype.indexOf('javascript') < 0) source = '// imported from external format'
        } else {
          source = '// imported from project'
        }
        const mainPath = state.design.mainPath || ''
        const isNewDesign = mainPath !== lastSyncedMainPath
        const contentChanged = source !== lastSyncedSource
        if (isNewDesign && contentChanged) {
          editorApi.setFiles([{ path: 'index.js', code: source }])
          editorApi.setBaseline(source)
          lastSyncedMainPath = mainPath
          lastSyncedSource = source
          lastSyncedFilesSig = ''
          if (editor) setTimeout(() => editor.refresh(), 0)
        }
      }
    }
  }

  return el
}

module.exports = {
  editorWrapper,
  editorApi
}
