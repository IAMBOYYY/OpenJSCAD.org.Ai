const test = require('ava')

const {
  normalizePath, parseFileMarker, normalizeFiles, pickMainFile,
  filesToEntries, entriesToFiles, filesSignature
} = require('./files')

test('normalizePath cleans model paths', (t) => {
  t.is(normalizePath('index.js'), 'index.js')
  t.is(normalizePath('./parts/wheel.js'), 'parts/wheel.js')
  t.is(normalizePath('/parts/wheel'), 'parts/wheel.js')
  t.is(normalizePath('parts\\wheel.js'), 'parts/wheel.js')
  t.is(normalizePath('../escape.js'), 'escape.js')
  t.is(normalizePath('a/../b.js'), 'b.js')
  t.is(normalizePath('parts/'), null)
  t.is(normalizePath(''), null)
  t.is(normalizePath(undefined), null)
})

test('parseFileMarker reads the first line and strips it', (t) => {
  const parsed = parseFileMarker('// file: parts/wheel.js\nconst x = 1\n')
  t.is(parsed.path, 'parts/wheel.js')
  t.is(parsed.code, 'const x = 1\n')
  t.is(parseFileMarker('\n\n// file: index.js\ncode').path, 'index.js')
  t.is(parseFileMarker('// file: index.js\ncode').path, 'index.js')
  t.is(parseFileMarker('const x = 1\n// file: index.js\n'), undefined)
  t.is(parseFileMarker(''), undefined)
})

test('normalizeFiles dedupes and pickMainFile prefers the entry file', (t) => {
  const files = normalizeFiles([
    { path: 'parts/a.js', code: 'one' },
    { path: './parts/a.js', code: 'two' },
    { path: 'index', code: 'main' }
  ])
  t.is(files.length, 2)
  t.is(files[0].code, 'two')
  t.is(pickMainFile(files).path, 'index.js')

  const byExports = [
    { path: 'part.js', code: 'module.exports = () => 1' },
    { path: 'model.js', code: 'const main = () => []\nmodule.exports = { main }' }
  ]
  t.is(pickMainFile(byExports).path, 'model.js')
  t.is(pickMainFile([]), undefined)
})

test('filesToEntries builds a folder tree with index.js first', (t) => {
  const entries = filesToEntries([
    { path: 'parts/wheel.js', code: 'wheel' },
    { path: 'index.js', code: 'main' },
    { path: 'parts/axle.js', code: 'axle' }
  ])
  t.is(entries.length, 1)
  const root = entries[0]
  t.is(root.fullPath, '/project')
  t.is(root.children[0].name, 'index.js')
  t.is(root.children[0].fullPath, '/project/index.js')
  const parts = root.children.find((entry) => entry.name === 'parts')
  t.deepEqual(parts.children.map((entry) => entry.name).sort(), ['axle.js', 'wheel.js'])
  t.deepEqual(parts.children.map((entry) => entry.fullPath).sort(), ['/project/parts/axle.js', '/project/parts/wheel.js'])
})

test('filesToEntries renames a root main.js to index.js', (t) => {
  const entries = filesToEntries([{ path: 'main.js', code: 'main' }])
  t.is(entries[0].children[0].name, 'index.js')
  t.is(entries[0].children[0].source, 'main')
})

test('filesToEntries shims a root index.js for a nested main', (t) => {
  const entries = filesToEntries([
    { path: 'src/model.js', code: 'const main = () => []\nmodule.exports = { main }' },
    { path: 'src/part.js', code: 'part' }
  ])
  const root = entries[0]
  t.is(root.children[0].name, 'index.js')
  t.true(root.children[0].source.indexOf("require('./src/model.js')") > -1)
})

test('entriesToFiles round-trips a file set', (t) => {
  const files = [
    { path: 'index.js', code: 'main' },
    { path: 'parts/wheel.js', code: 'wheel' },
    { path: 'parts/deep/axle.js', code: 'axle' }
  ]
  const round = entriesToFiles(filesToEntries(files))
  t.deepEqual(round.map((file) => file.path), ['index.js', 'parts/wheel.js', 'parts/deep/axle.js'])
  t.deepEqual(round.map((file) => file.code), ['main', 'wheel', 'axle'])
})

test('entriesToFiles flattens a legacy single file', (t) => {
  const files = entriesToFiles([{ name: 'changes.js', fullPath: '/changes.js', source: 'code' }])
  t.deepEqual(files, [{ path: 'changes.js', code: 'code' }])
})

test('filesSignature is stable for the same set', (t) => {
  const files = [{ path: 'index.js', code: 'a' }]
  t.is(filesSignature(files), filesSignature([{ path: './index.js', code: 'a' }]))
  t.not(filesSignature(files), filesSignature([{ path: 'index.js', code: 'b' }]))
})
