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
      const previous = editorApi.getCode()
      if (!previous) return
      editorApi.setCode('')
      const { showToastWithAction } = require('./toast')
      showToastWithAction('All code deleted', 'Undo', () => {
        editorApi.setCode(previous)
      })
    }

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
      notifyChange(cm.getValue())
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
  const code = editor ? editor.getValue() : ''
  if (saveHandler) {
    await saveHandler(code)
  }
  baseline = code
}

/*
 * The editor API, exposed for other parts of the application.
 * No globals, except window.__jscadStudio (see index.js)
 */
const editorApi = {
  getCode: () => (editor ? editor.getValue() : ''),

  setCode: (code, options) => {
    const opts = options || {}
    if (!editor) return
    suppressChange = true
    editor.setValue(code === undefined || code === null ? '' : code)
    editor.setCursor(0, 0)
    editor.refresh()
    suppressChange = false
    if (!opts.silent) notifyChange(editor.getValue())
  },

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

  // evaluate the current editor code only. NO save.
  render: () => {
    if (!editorCallbackToStream || !editor) return false
    const fileTree = createFileTree(editor.getValue())
    if (!fileTree) return false
    editorCallbackToStream.callback({ type: 'read', id: 'loadRemote', data: fileTree })
    return true
  },

  // persist the project, then render
  saveAndRender: async () => {
    await save()
    return editorApi.render()
  },

  isDirty: () => {
    if (!editor) return false
    return editor.getValue() !== baseline
  },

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
  setBaseline: (code) => { baseline = code === undefined || code === null ? '' : code },
  getBaseline: () => baseline,
  isReady: () => !!editor
}

/*
 * Create the editor wrapper for handling changes to file contents.
 *
 * Note: Only the contents of a single file are loaded into the editor. No projects.
 * Note: Only the contents of javascript files are loaded into the editor. No external formats.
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
        editorApi.setCode(source)
        editorApi.setBaseline(source)
        lastSyncedMainPath = mainPath
        lastSyncedSource = source
        if (editor) setTimeout(() => editor.refresh(), 0)
      }
    }
  }

  return el
}

module.exports = {
  editorWrapper,
  editorApi
}
