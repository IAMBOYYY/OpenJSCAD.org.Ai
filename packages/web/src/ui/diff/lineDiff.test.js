const test = require('ava')

const { diffLines, summarize, splitLines } = require('./lineDiff')

test('the lines are split', (t) => {
  t.deepEqual(splitLines('a\nb'), ['a', 'b'])
  t.deepEqual(splitLines('a\r\nb'), ['a', 'b'])
  t.deepEqual(splitLines(''), [])
})

test('the same texts have no change', (t) => {
  const rows = diffLines('a\nb', 'a\nb')
  t.is(rows.length, 2)
  rows.forEach((row) => t.is(row.type, 'same'))
})

test('an added line is an addition', (t) => {
  const rows = diffLines('a\nb', 'a\nb\nc')
  const added = rows.filter((row) => row.type === 'add')
  t.is(added.length, 1)
  t.is(added[0].text, 'c')
  t.is(added[0].newNumber, 3)
})

test('a removed line is a removal', (t) => {
  const rows = diffLines('a\nb\nc', 'a\nc')
  const removed = rows.filter((row) => row.type === 'remove')
  t.is(removed.length, 1)
  t.is(removed[0].text, 'b')
  t.is(removed[0].oldNumber, 2)
})

test('a changed line is a removal and an addition', (t) => {
  const rows = diffLines('a\nb', 'a\nB')
  t.is(rows.filter((row) => row.type === 'remove').length, 1)
  t.is(rows.filter((row) => row.type === 'add').length, 1)
})

test('the summary counts the changes', (t) => {
  const summary = summarize(diffLines('a\nb', 'a\nb\nc'))
  t.is(summary.added, 1)
  t.is(summary.removed, 0)
  t.is(summary.changed, 1)
})

test('two empty texts have no row', (t) => {
  t.is(diffLines('', '').length, 0)
})
