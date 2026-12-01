const { measurements } = require('@jscad/modeling')

/*
 * Information about the rendered model: the number of polygons and the
 * size of the bounding box. The result is cached, as measuring is expensive.
 */

let lastSolids
let lastResult

const emptyResult = { polygons: 0, size: [0, 0, 0] }

const measureSolids = (solids) => {
  if (solids === lastSolids) return lastResult
  const list = solids || []
  let polygons = 0
  const geometries = []
  list.forEach((solid) => {
    if (!solid) return
    if (solid.polygons) polygons += solid.polygons.length
    geometries.push(solid)
  })

  let size = [0, 0, 0]
  try {
    if (geometries.length) {
      const bounds = measurements.measureBoundingBox(geometries)
      if (bounds && bounds.size) size = bounds.size
    }
  } catch (e) {
    size = [0, 0, 0]
  }

  lastSolids = solids
  lastResult = { polygons, size }
  return lastResult
}

const formatSize = (size) => {
  if (!size) return ''
  const round = (value) => Math.round(value * 10) / 10
  return `${round(size[0])} x ${round(size[1])} x ${round(size[2])} mm`
}

module.exports = { measureSolids, formatSize }
