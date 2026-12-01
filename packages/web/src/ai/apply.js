const WebWorkify = require('webworkify')
const { evaluation } = require('@jscad/core')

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
 * Evaluate a script in a separate worker.
 * @param {String} code the script
 * @param {Object} options { timeout, quality }
 * @returns {Promise} resolves with the solids, rejects with the error
 */
const dryRun = (code, options) => {
  const opts = options || {}
  const timeout = opts.timeout || DEFAULT_TIMEOUT
  const quality = opts.quality === undefined ? DEFAULT_QUALITY : opts.quality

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
      mainPath: '/changes.js',
      filesAndFolders: makeFileTree(code),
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

module.exports = { dryRun, prepareApply, DEFAULT_TIMEOUT, DEFAULT_QUALITY }
