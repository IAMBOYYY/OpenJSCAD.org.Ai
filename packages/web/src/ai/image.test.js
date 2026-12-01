const test = require('ava')

const { targetSize, estimateTokens, MAX_SIZE } = require('./image')

test('a small image keeps its size', (t) => {
  t.deepEqual(targetSize(800, 600, MAX_SIZE), { width: 800, height: 600 })
})

test('a large image is reduced', (t) => {
  t.deepEqual(targetSize(4000, 2000, 1000), { width: 1000, height: 500 })
})

test('a portrait image is reduced', (t) => {
  t.deepEqual(targetSize(2000, 4000, 1000), { width: 500, height: 1000 })
})

test('the size is never zero', (t) => {
  const size = targetSize(10000, 10, 100)
  t.true(size.width >= 1)
  t.true(size.height >= 1)
})

test('an unknown size gives the limit', (t) => {
  t.deepEqual(targetSize(0, 0, 640), { width: 640, height: 640 })
})

test('the tokens are estimated with four characters', (t) => {
  t.is(estimateTokens(''), 0)
  t.is(estimateTokens('abcd'), 1)
  t.is(estimateTokens('abcde'), 2)
})
