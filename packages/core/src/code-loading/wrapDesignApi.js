/*
 * The design code is untrusted : the modeling API it receives is made tolerant.
 *
 * Some primitives reject a roundRadius which is out of range (larger than the
 * dimensions allow, NaN, negative) by throwing. A design which triggers those
 * errors does not render at all, which is never what the user wants : the
 * radius is clamped to the largest valid value instead, and the design
 * renders. Every other error (bad dimensions, etc) is kept.
 */

const EPS = 1e-5 // same constant as @jscad/modeling

const numeric = (value, fallback) => {
  const result = Number(value)
  return isFinite(result) ? result : fallback
}

/* a valid radius : zero or positive, and not larger than the limit */
const safeRadius = (value, limit) => {
  const radius = numeric(value, 0)
  if (radius <= 0) return 0
  return Math.max(0, Math.min(radius, limit))
}

const safeCuboidOptions = (options) => {
  const opts = options || {}
  const size = Array.isArray(opts.size) ? opts.size : [2, 2, 2]
  const smallest = Math.min(numeric(size[0], 2), numeric(size[1], 2), numeric(size[2], 2))
  return Object.assign({}, opts, {
    roundRadius: safeRadius(opts.roundRadius, Math.max(0, smallest / 2 - EPS))
  })
}

const safeRectangleOptions = (options) => {
  const opts = options || {}
  const size = Array.isArray(opts.size) ? opts.size : [2, 2]
  const smallest = Math.min(numeric(size[0], 2), numeric(size[1], 2))
  return Object.assign({}, opts, {
    roundRadius: safeRadius(opts.roundRadius, Math.max(0, smallest / 2 - EPS))
  })
}

const safeCylinderOptions = (options) => {
  const opts = options || {}
  const radius = Math.max(0, numeric(opts.radius, 1))
  return Object.assign({}, opts, {
    roundRadius: safeRadius(opts.roundRadius, radius)
  })
}

/*
 * Run the primitive ; when (and only when) it rejects the roundRadius, run it
 * again with a safe roundRadius.
 */
const makeTolerant = (primitive, safeOptions) => function (options) {
  try {
    return primitive(options)
  } catch (error) {
    const message = (error && error.message) || ''
    if (message.indexOf('roundRadius') === -1) throw error
    return primitive(safeOptions(options))
  }
}

/*
 * The modeling api to expose to the design code : the same api, with the
 * roundRadius errors of the primitives made tolerant. The library itself is
 * left untouched (the internals keep the strict validation).
 */
const wrapDesignApi = (api) => {
  if (!api || !api.primitives || typeof api.primitives !== 'object') return api
  const primitives = Object.assign({}, api.primitives)
  if (typeof primitives.roundedCuboid === 'function') {
    primitives.roundedCuboid = makeTolerant(primitives.roundedCuboid, safeCuboidOptions)
  }
  if (typeof primitives.roundedRectangle === 'function') {
    primitives.roundedRectangle = makeTolerant(primitives.roundedRectangle, safeRectangleOptions)
  }
  if (typeof primitives.roundedCylinder === 'function') {
    primitives.roundedCylinder = makeTolerant(primitives.roundedCylinder, safeCylinderOptions)
  }
  return Object.assign({}, api, { primitives })
}

module.exports = wrapDesignApi
