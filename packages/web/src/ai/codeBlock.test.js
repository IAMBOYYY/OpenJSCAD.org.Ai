const test = require('ava')

const { findCodeBlocks, lastCodeBlock, scriptBlocks } = require('./codeBlock')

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
