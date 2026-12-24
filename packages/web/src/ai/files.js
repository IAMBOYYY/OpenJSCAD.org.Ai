/*
 * Multi-file projects.
 *
 * A project is no longer only one script : it can be a set of files
 * ({ path, code }), for example index.js + parts/wheel.js. The whole set
 * is loaded by the JSCAD core as one folder, index.js being the entry
 * point (the loader resolves a folder through package.json, else
 * index.js / index.jscad).
 *
 * Pure functions, used by the AI layer (answers split into files), by the
 * editor (the file list above the code) and by the project storage.
 */

const MAIN_FILE = 'index.js'
const DEFAULT_CONTAINER = 'project'

/*
 * Normalise a path coming from a model answer or from the file bar :
 * posix separators, no leading ./ or /, no escaping the project root,
 * and a .js extension when none is given.
 * Returns null for empty paths and folder-only paths (trailing /).
 */
const normalizePath = (raw) => {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim().replace(/\\/g, '/')
  if (!trimmed || trimmed.endsWith('/')) return null
  const segments = []
  trimmed.split('/').forEach((segment) => {
    if (!segment || segment === '.') return
    if (segment === '..') {
      segments.pop()
      return
    }
    segments.push(segment)
  })
  if (!segments.length) return null
  let result = segments.join('/')
  if (!/\.[a-z0-9]+$/i.test(result)) result += '.js'
  return result
}

/*
 * Parse the optional marker on the first non-empty line of a file :
 *   // file: parts/wheel.js
 * Returns { path, code } with the marker line removed, or undefined.
 */
const parseFileMarker = (code) => {
  const source = typeof code === 'string' ? code : ''
  const lines = source.split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim()) continue
    const match = lines[i].match(/^\s*\/\/\s*file:\s*(\S+)\s*$/)
    if (!match) return undefined
    const path = normalizePath(match[1])
    if (!path) return undefined
    const rest = lines.slice(i + 1).join('\n')
    return { path, code: rest.replace(/^\n+/, '') }
  }
  return undefined
}

const looksLikeMain = (code) => /module\.exports\s*=\s*\{[^}]*\bmain\b/.test(code || '') ||
  /exports\.main\s*=/.test(code || '')

/*
 * Pick the entry file of a set : index.js first, then main.js, then the
 * file exporting a main function, then the first file.
 */
const pickMainFile = (files) => {
  if (!files || !files.length) return undefined
  const byIndex = files.find((file) => file.path === MAIN_FILE)
  if (byIndex) return byIndex
  const byMain = files.find((file) => file.path === 'main.js')
  if (byMain) return byMain
  const byExports = files.find((file) => looksLikeMain(file.code))
  if (byExports) return byExports
  return files[0]
}

/*
 * Normalise a list of files : paths cleaned, duplicates merged (the last
 * version of a file wins), empty entries dropped.
 */
const normalizeFiles = (files) => {
  const byPath = {}
  const order = []
  ;(files || []).forEach((file) => {
    if (!file) return
    const path = normalizePath(file.path)
    if (!path) return
    if (!byPath[path]) order.push(path)
    byPath[path] = { path, code: typeof file.code === 'string' ? file.code : String(file.code || '') }
  })
  return order.map((path) => byPath[path])
}

/*
 * Build the filesAndFolders tree the core understands from a file list :
 * one root folder holding nested folders and files. The root index.js is
 * guaranteed to exist (a main.js is renamed, a nested main gets a small
 * re-export shim at the root), and index.js is always the first entry so
 * the entry point resolution is deterministic.
 */
const filesToEntries = (files, containerName) => {
  const container = (typeof containerName === 'string' && containerName.trim()) ? containerName.trim() : DEFAULT_CONTAINER
  const list = normalizeFiles(files)
  const main = pickMainFile(list)

  const root = {
    name: container,
    fullPath: `/${container}`,
    children: []
  }
  const folders = { '': root }
  const folderFor = (directory) => {
    if (folders[directory]) return folders[directory]
    const parent = folderFor(directory.split('/').slice(0, -1).join('/'))
    const name = directory.split('/').pop()
    const entry = { name, fullPath: `${parent.fullPath}/${name}`, children: [] }
    parent.children.push(entry)
    folders[directory] = entry
    return entry
  }

  const fileEntry = (path, code) => ({
    name: path.split('/').pop(),
    ext: 'js',
    fullPath: `/${container}/${path}`,
    mimetype: 'javascript',
    source: code
  })

  const written = []
  list.forEach((file) => {
    let path = file.path
    // a root main.js becomes the index.js the folder loader looks for
    if (file === main && path === 'main.js') path = MAIN_FILE
    const directory = path.includes('/') ? path.split('/').slice(0, -1).join('/') : ''
    const entry = fileEntry(path, file.code)
    folderFor(directory).children.push(entry)
    written.push({ path, entry })
  })

  // guarantee a root index.js
  const hasRootIndex = written.some((file) => file.path === MAIN_FILE)
  if (main && !hasRootIndex) {
    const shimPath = MAIN_FILE
    const target = main.path === 'main.js' ? MAIN_FILE : main.path
    const shim = fileEntry(shimPath, `module.exports = require('./${target}')\n`)
    root.children.unshift(shim)
    written.unshift({ path: shimPath, entry: shim })
  }

  // index.js first at the root, for a deterministic entry point
  const indexAt = root.children.findIndex((entry) => entry.fullPath === `/${container}/${MAIN_FILE}`)
  if (indexAt > 0) {
    const [indexEntry] = root.children.splice(indexAt, 1)
    root.children.unshift(indexEntry)
  }

  return [root]
}

/*
 * Flatten a filesAndFolders tree back to a file list ({ path, code }),
 * with the root index.js first.
 */
const entriesToFiles = (filesAndFolders) => {
  const files = []
  const walk = (entries, prefix) => {
    ;(entries || []).forEach((entry) => {
      if (!entry) return
      const path = prefix ? `${prefix}/${entry.name}` : entry.name
      if (Array.isArray(entry.children)) {
        walk(entry.children, path)
      } else if (typeof entry.source === 'string') {
        files.push({ path, code: entry.source })
      }
    })
  }
  const top = Array.isArray(filesAndFolders) ? filesAndFolders : []
  if (top.length === 1 && Array.isArray(top[0].children)) {
    walk(top[0].children, '')
  } else {
    walk(top, '')
  }
  return files
}

/*
 * A cheap signature of a file set, for dirty checks.
 */
const filesSignature = (files) => JSON.stringify(normalizeFiles(files).map((file) => [file.path, file.code]))

module.exports = {
  MAIN_FILE,
  DEFAULT_CONTAINER,
  normalizePath,
  parseFileMarker,
  looksLikeMain,
  pickMainFile,
  normalizeFiles,
  filesToEntries,
  entriesToFiles,
  filesSignature
}
