const test = require('ava')

const { primitives, geometries } = require('@jscad/modeling')

const wrapDesignApi = require('./wrapDesignApi')
const makeWebRequire = require('./webRequire')

const wrapped = wrapDesignApi(require('@jscad/modeling'))

test('a valid roundRadius is untouched', (t) => {
  const options = { size: [10, 20, 8], roundRadius: 2, segments: 16 }
  const strict = primitives.roundedCuboid(options)
  const tolerant = wrapped.primitives.roundedCuboid(options)
  t.is(geometries.geom3.toPoints(tolerant).length, geometries.geom3.toPoints(strict).length)
  t.deepEqual(geometries.geom3.toPoints(tolerant), geometries.geom3.toPoints(strict))
})

test('a roundRadius larger than the dimensions does not throw', (t) => {
  // the failing call of the old starter drone ('makeArm')
  const options = { size: [85, 12, 8], roundRadius: 12 / 3, segments: 16 }
  t.throws(() => primitives.roundedCuboid(options), { message: /roundRadius/ })
  const tolerant = wrapped.primitives.roundedCuboid(options) // must not throw
  t.true(geometries.geom3.toPoints(tolerant).length > 0)
})

test('a NaN roundRadius renders a plain shape', (t) => {
  const options = { size: [10, 10, 10], roundRadius: NaN }
  t.throws(() => primitives.roundedCuboid(options), { message: /roundRadius/ })
  const tolerant = wrapped.primitives.roundedCuboid(options) // must not throw
  t.true(geometries.geom3.toPoints(tolerant).length > 0)
})

test('a negative roundRadius renders a plain shape', (t) => {
  const options = { size: [10, 10, 10], roundRadius: -3 }
  t.throws(() => primitives.roundedCuboid(options), { message: /roundRadius/ })
  const tolerant = wrapped.primitives.roundedCuboid(options) // must not throw
  t.true(geometries.geom3.toPoints(tolerant).length > 0)
})

test('roundedRectangle and roundedCylinder are tolerant too', (t) => {
  t.throws(() => primitives.roundedRectangle({ size: [10, 4], roundRadius: 5 }), { message: /roundRadius/ })
  t.truthy(wrapped.primitives.roundedRectangle({ size: [10, 4], roundRadius: 5 })) // must not throw

  t.throws(() => primitives.roundedCylinder({ radius: 3, height: 10, roundRadius: 4 }), { message: /roundRadius/ })
  t.truthy(wrapped.primitives.roundedCylinder({ radius: 3, height: 10, roundRadius: 4 })) // must not throw
})

test('the other errors are kept', (t) => {
  t.throws(() => wrapped.primitives.roundedCuboid({ size: 'bad', roundRadius: 1 }), { message: /size/ })
})

test('the rest of the api is shared, not cloned deeply', (t) => {
  t.is(wrapped.booleans, require('@jscad/modeling').booleans)
  t.is(wrapped.maths, require('@jscad/modeling').maths)
  t.not(wrapped.primitives, require('@jscad/modeling').primitives)
  // the library itself is untouched
  t.is(require('@jscad/modeling').primitives.roundedCuboid, primitives.roundedCuboid)
})

test('a design with the old starter drone call renders through the design loader', (t) => {
  const design = [{
    ext: 'js',
    fullPath: '/drone.js',
    name: 'drone.js',
    source: `
      const { roundedCuboid, cube } = require('@jscad/modeling').primitives
      const makeArm = (p, seg) => roundedCuboid({
        size: [p.armLength, p.armWidth, p.armThickness],
        roundRadius: p.armWidth / 3,
        segments: seg
      })
      const main = () => [makeArm({ armLength: 85, armWidth: 12, armThickness: 8 }, 16), cube({ size: 2 })]
      module.exports = { main }
    `
  }]
  const requireFn = makeWebRequire(design, { apiMainPath: '@jscad/modeling' })
  const rootModule = requireFn('/drone.js')
  const solids = rootModule.main({}) // must not throw
  t.is(solids.length, 2)
  t.true(geometries.geom3.toPoints(solids[0]).length > 0)
})
