/*
 * The code snippets: common JSCAD building blocks.
 * Pure data, so that they can be tested and extended easily.
 */

const SNIPPETS = [
  {
    id: 'roundedBox',
    title: 'Rounded box',
    code: `const { primitives } = require('@jscad/modeling')

const makeRoundedBox = (p) => {
  const size = p.size || [40, 40, 20]
  const radius = p.radius === undefined ? 4 : p.radius
  return primitives.roundedCuboid({ size, radius, segments: 32 })
}
`
  },
  {
    id: 'extrudeProfile',
    title: 'Extrude a profile',
    code: `const { extrudeFromSlices, primitives } = require('@jscad/modeling')

const makeProfile = (p) => {
  const height = p.height || 20
  const radius = p.radius || 10
  const profile = primitives.circle({ radius, segments: 32 })
  return extrudeFromSlices({ height }, profile)
}
`
  },
  {
    id: 'mirror',
    title: 'Mirror a part',
    code: `const { transforms, colors } = require('@jscad/modeling')

const makeMirrored = (p, part) => {
  const gap = p.gap || 2
  const left = part
  const right = transforms.mirrorX(transforms.translate([gap, 0, 0], part))
  return colors.colorize([0.2, 0.5, 0.9], [left, right])
}
`
  },
  {
    id: 'array',
    title: 'Array of parts',
    code: `const { transforms } = require('@jscad/modeling')

const makeArray = (p, part) => {
  const count = p.count || 4
  const spacing = p.spacing || 30
  const parts = []
  for (let index = 0; index < count; index++) {
    parts.push(transforms.translate([index * spacing, 0, 0], part))
  }
  return parts
}
`
  },
  {
    id: 'airfoil',
    title: 'Airfoil polygon',
    code: `const { extrudeFromSlices, polygons } = require('@jscad/modeling')

// a simple NACA like profile, in the XZ plane
const makeAirfoil = (p) => {
  const chord = p.chord || 100
  const thickness = p.thickness || 12
  const points = []
  const steps = 24
  for (let index = 0; index <= steps; index++) {
    const t = index / steps
    const x = t * chord
    const y = (thickness / 0.2) * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1036 * t * t * t * t)
    points.push([x, 0, y])
  }
  for (let index = steps - 1; index > 0; index--) {
    const t = index / steps
    const x = t * chord
    const y = -(thickness / 0.2) * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1036 * t * t * t * t)
    points.push([x, 0, y])
  }
  const polygon = polygons.polyhedron({ points, faces: [], orientation: 'counterClockwise' })
  return extrudeFromSlices({ height: p.span || 120 }, polygon)
}
`
  }
]

const getSnippet = (id) => SNIPPETS.find((snippet) => snippet.id === id)

module.exports = { SNIPPETS, getSnippet }
