const test = require('ava')
const path = require('path')
const fs = require('fs')

/*
 * The starter project must render with the default parameters, and with any
 * combination of parameters : a failing design shows an error at the first
 * load of the application.
 */
const modeling = require('@jscad/modeling')

const code = fs.readFileSync(path.join(__dirname, '..', 'starter', 'drone.js'), 'utf8')
const moduleObject = { exports: {} }
// eslint-disable-next-line no-new-func
const factory = new Function('module', 'exports', 'require', code)
factory(moduleObject, moduleObject.exports, (name) => {
  if (name === '@jscad/modeling') return modeling
  return require(name)
})
const drone = moduleObject.exports

const getParameters = (overrides) => {
  const values = {}
  for (const definition of drone.getParameterDefinitions()) {
    if (definition.name && definition.type !== 'group') {
      // the same resolution rules as @jscad/core
      if ('default' in definition) values[definition.name] = definition.default
      else if ('initial' in definition) values[definition.name] = definition.initial
      else if ('checked' in definition) values[definition.name] = definition.checked
    }
  }
  return Object.assign(values, overrides)
}

test('the starter renders with the default parameters', (t) => {
  const result = drone.main(getParameters({}))
  t.true(Array.isArray(result))
  t.true(result.length > 0)
})

test('the starter renders without any parameter', (t) => {
  const result = drone.main({})
  t.true(Array.isArray(result))
  t.true(result.length > 0)
})

test('the starter renders at the bounds of every parameter', (t) => {
  const definitions = drone.getParameterDefinitions().filter((definition) => definition.type !== 'group')
  for (const definition of definitions) {
    const bounds = []
    if (typeof definition.min === 'number') bounds.push(definition.min)
    if (typeof definition.max === 'number') bounds.push(definition.max)
    for (const value of bounds) {
      const result = drone.main(getParameters({ [definition.name]: value }))
      t.true(Array.isArray(result), `${definition.name}=${value}`)
    }
  }
})

test('the starter renders with invalid colors and extreme sizes', (t) => {
  const result = drone.main(getParameters({
    bodyColor: '#zzz',
    armColor: 'not-a-color',
    motorColor: null,
    propColor: 42,
    cameraLength: 10,
    cameraWidth: 10,
    cameraHeight: 8,
    propThickness: 0.5,
    propWidth: 40,
    armThickness: 2,
    armWidth: 4
  }))
  t.true(Array.isArray(result))
})

test('the starter renders at low quality', (t) => {
  const result = drone.main(getParameters({ _quality: 0.1 }))
  t.true(Array.isArray(result))
})
