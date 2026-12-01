const test = require('ava')

const { findFunction, spliceFunction, extractFunctionNames, findNamedFunction } = require('./splice')

const source = `const { primitives } = require('@jscad/modeling')

const makeWing = (p) => {
  const span = p.span || 100
  return primitives.cuboid({ size: [span, 10, 2] })
}

const makeBody = (p) => {
  return primitives.sphere({ radius: 20 })
}

module.exports = { main, getParameterDefinitions }
`

test('a function is found', (t) => {
  const found = findFunction(source, 'makeWing')
  t.truthy(found)
  t.true(found.declaration.indexOf('makeWing') > -1)
  t.true(found.declaration.indexOf('makeBody') === -1)
})

test('an unknown function is not found', (t) => {
  t.falsy(findFunction(source, 'makeTail'))
})

test('the names of the functions are extracted', (t) => {
  const names = extractFunctionNames(source)
  t.true(names.indexOf('makeWing') > -1)
  t.true(names.indexOf('makeBody') > -1)
})

test('a function is replaced', (t) => {
  const replacement = 'const makeWing = (p) => {\n  return primitives.cuboid({ size: [1, 1, 1] })\n}'
  const result = spliceFunction(source, 'makeWing', replacement)
  t.true(result.indexOf('size: [1, 1, 1]') > -1)
  t.false(result.indexOf('size: [span, 10, 2]') > -1)
  // the other parts of the file are untouched
  t.true(result.indexOf('makeBody') > -1)
  t.true(result.indexOf('module.exports') > -1)
})

test('an unknown function leaves the file untouched', (t) => {
  t.is(spliceFunction(source, 'makeTail', 'nothing'), source)
})

test('the function named in the message is found', (t) => {
  t.is(findNamedFunction('rewrite makeWing: thinner and more swept', source), 'makeWing')
})

test('no function is named in the message', (t) => {
  t.is(findNamedFunction('make it faster', source), undefined)
})

test('a brace of a string does not stop the search', (t) => {
  const tricky = `const a = (p) => {
  const text = '}'
  return text
}
const b = 1
`
  const found = findFunction(tricky, 'a')
  t.truthy(found)
  t.false(found.declaration.indexOf('const b = 1') > -1)
})
