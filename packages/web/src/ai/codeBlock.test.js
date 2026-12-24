const test = require('ava')

const { findCodeBlocks, lastCodeBlock, scriptBlocks, extractLastCode, extractCodeFiles } = require('./codeBlock')

test('a code block is found', (t) => {
  const blocks = findCodeBlocks('here it is:\n```js\nconst a = 1\n```\nthanks')
  t.is(blocks.length, 1)
  t.is(blocks[0].language, 'js')
  t.is(blocks[0].code, 'const a = 1\n')
})

test('several code blocks are found', (t) => {
  const blocks = findCodeBlocks('```js\none\n```\nand\n```js\ntwo\n```')
  t.is(blocks.length, 2)
  t.is(blocks[0].code, 'one\n')
  t.is(blocks[1].code, 'two\n')
})

test('a text without code block has none', (t) => {
  t.is(findCodeBlocks('just some text').length, 0)
})

test('the last code block is the one to apply', (t) => {
  const block = lastCodeBlock('```js\nfirst\n```\n```js\nlast\n```')
  t.is(block.code, 'last\n')
})

test('the script blocks are the javascript ones', (t) => {
  const blocks = scriptBlocks('```json\n{"a":1}\n```\n```js\nconst a = 1\n```')
  t.is(blocks.length, 1)
  t.is(blocks[0].language, 'js')
})

test('a block without a language is a script when it exports', (t) => {
  const blocks = scriptBlocks('```\nmodule.exports = { main }\n```')
  t.is(blocks.length, 1)
})

test('a block without a language is not a script', (t) => {
  const blocks = scriptBlocks('```\nhello\n```')
  t.is(blocks.length, 0)
})

test('the last closed block is extracted as before', (t) => {
  const block = extractLastCode('text\n```js\nconst a = 1\n```')
  t.is(block.code, 'const a = 1\n')
})

test('an unclosed block (a cut answer) is salvaged to the end', (t) => {
  const block = extractLastCode('here:\n```js\nconst car = 42\nmodule.exports = car')
  t.is(block.language, 'js')
  t.is(block.code, 'const car = 42\nmodule.exports = car')
})

test('a script without any fence is extracted from its first line', (t) => {
  const block = extractLastCode('Sure!\nconst car = 42\nmodule.exports = car')
  t.is(block.code, 'const car = 42\nmodule.exports = car')
})

test('a text without code has nothing to extract', (t) => {
  t.is(extractLastCode('just an explanation'), undefined)
  t.is(extractLastCode(''), undefined)
})

test('a multi-file answer is split by its // file: markers', (t) => {
  const files = extractCodeFiles('```js\n// file: index.js\nconst main = () => []\nmodule.exports = { main }\n```\n```js\n// file: parts/wheel.js\nmodule.exports = () => 1\n```')
  t.deepEqual(files.map((file) => file.path), ['index.js', 'parts/wheel.js'])
  t.is(files[0].code.indexOf('// file:'), -1)
  t.true(files[1].code.indexOf('module.exports') > -1)
})

test('unmarked blocks are guessed : the main export becomes index.js', (t) => {
  const files = extractCodeFiles('```js\nconst wheel = () => 1\nmodule.exports = wheel\n```\n```js\nconst main = () => []\nmodule.exports = { main }\n```')
  t.is(files.length, 2)
  t.is(files[1].path, 'index.js')
  t.is(files[0].path, 'part1.js')
})

test('a single unmarked block is the classic one-file answer', (t) => {
  const files = extractCodeFiles('```js\nconst a = 1\nmodule.exports = a\n```')
  t.deepEqual(files.map((file) => file.path), ['index.js'])
})

test('a cut multi-file answer keeps its unclosed last file', (t) => {
  const files = extractCodeFiles('```js\n// file: index.js\nconst main = () => []\nmodule.exports = { main }\n```\n```js\n// file: parts/wheel.js\nmodule.exports = () =>')
  t.deepEqual(files.map((file) => file.path), ['index.js', 'parts/wheel.js'])
})

test('a text without code has no files', (t) => {
  t.deepEqual(extractCodeFiles('just an explanation'), [])
  t.deepEqual(extractCodeFiles(''), [])
})
