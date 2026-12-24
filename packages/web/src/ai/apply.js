const WebWorkify = require('webworkify')
const { evaluation } = require('@jscad/core')
const { filesToEntries, normalizeFiles } = require('./files')

/*
 * The safe apply loop : the code of the model is evaluated in a separate
 * worker, before it replaces the current code.
 */

const DEFAULT_TIMEOUT = 8000
const DEFAULT_QUALITY = 0.35

const makeFileTree = (code) => ([{
  ext: 'js',
  fullPath: '/changes.js',
  mimetype: 'javascript',
  name: 'changes.js',
  source: code
}])

/*
 * Evaluate a script, or a set of files, in a separate worker.
 * @param {String|Array} input the script, or files [{ path, code }]
 * @param {Object} options { timeout, quality }
 * @returns {Promise} resolves with the solids, rejects with the error
 */
const dryRun = (input, options) => {
  const opts = options || {}
  const timeout = opts.timeout || DEFAULT_TIMEOUT
  const quality = opts.quality === undefined ? DEFAULT_QUALITY : opts.quality
  const isFiles = Array.isArray(input)
  const files = isFiles ? normalizeFiles(input) : null
  const mainPath = isFiles ? `/${filesToEntries(files)[0].name}/index.js` : '/changes.js'
  const filesAndFolders = isFiles ? filesToEntries(files) : makeFileTree(input)

  return new Promise((resolve, reject) => {
    let worker
    try {
      worker = WebWorkify(evaluation.rebuildGeometryWorker)
    } catch (e) {
      reject(new Error(`unable to start the worker: ${e.message}`))
      return
    }

    let finished = false
    const finish = (fn, value) => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      try {
        worker.terminate()
      } catch (e) {
        // ignore
      }
      fn(value)
    }

    const timer = setTimeout(() => {
      finish(reject, new Error(`the evaluation took more than ${Math.round(timeout / 1000)} s`))
    }, timeout)

    worker.onerror = (error) => {
      finish(reject, new Error(error && error.message ? error.message : 'unknown worker error'))
    }

    worker.onmessage = (message) => {
      const data = message && message.data ? message.data : {}
      if (data.type === 'errors') {
        const where = data.lineNumber ? ` (line ${data.lineNumber})` : ''
        finish(reject, new Error(`${data.message || 'evaluation failed'}${where}`))
        return
      }
      if (data.type === 'solids') {
        const solids = data.solids || []
        if (!solids.length) {
          finish(reject, new Error('the design is empty'))
          return
        }
        finish(resolve, solids)
      }
    }

    worker.postMessage({
      cmd: 'generate',
      mainPath,
      filesAndFolders,
      parameterValues: { _quality: quality }
    })
  })
}

/*
 * Prepare the application of a script.
 *
 * options: {
 *   code, the code of the model
 *   currentCode, the code which is in the editor
 *   autoFix, boolean
 *   fix, async (code, error) => the fixed code
 *   timeout, quality
 * }
 *
 * Returns { ok, code, error, attempts }
 */
const prepareApply = async (options) => {
  const opts = options || {}
  let code = opts.code
  let attempts = 0
  const maxRetries = opts.autoFix ? 2 : 0

  for (;;) {
    attempts++
    try {
      await dryRun(code, { timeout: opts.timeout, quality: opts.quality })
      return { ok: true, code, error: undefined, attempts }
    } catch (error) {
      if (attempts > maxRetries || typeof opts.fix !== 'function') {
        return { ok: false, code, error: error.message, attempts }
      }
      let fixed
      try {
        fixed = await opts.fix(code, error.message)
      } catch (fixError) {
        return { ok: false, code, error: fixError.message, attempts }
      }
      if (!fixed || fixed === code) {
        return { ok: false, code, error: error.message, attempts }
      }
      code = fixed
    }
  }
}

/*
 * Prepare the application of a set of files (multi-file design).
 * Same contract as prepareApply, with files instead of one script :
 * fix receives the files and the error, and returns fixed files.
 *
 * Returns { ok, files, error, attempts }
 */
const prepareApplyFiles = async (options) => {
  const opts = options || {}
  let files = normalizeFiles(opts.files || [])
  let attempts = 0
  const maxRetries = opts.autoFix ? 2 : 0
  const timeout = opts.timeout || 20000

  for (;;) {
    attempts++
    try {
      await dryRun(files, { timeout, quality: opts.quality })
      return { ok: true, files, error: undefined, attempts }
    } catch (error) {
      if (attempts > maxRetries || typeof opts.fix !== 'function' || !files.length) {
        return { ok: false, files, error: error.message, attempts }
      }
      let fixed
      try {
        fixed = await opts.fix(files, error.message)
      } catch (fixError) {
        return { ok: false, files, error: fixError.message, attempts }
      }
      const next = normalizeFiles(Array.isArray(fixed) ? fixed : [])
      if (!next.length || JSON.stringify(next) === JSON.stringify(files)) {
        return { ok: false, files, error: error.message, attempts }
      }
      files = next
    }
  }
}

module.exports = { dryRun, prepareApply, prepareApplyFiles, DEFAULT_TIMEOUT, DEFAULT_QUALITY }
