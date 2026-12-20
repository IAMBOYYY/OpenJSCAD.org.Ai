const { primitives, transforms, colors } = require('@jscad/modeling')

/*
 * A parametric quadcopter drone.
 * All dimensions are in millimetres, the long axis is X, the nose points to +X and Z is up.
 */

const toRgb = (value) => {
  try {
    if (Array.isArray(value)) return value
    if (typeof value === 'string') {
      const rgb = value.indexOf('#') === 0 ? colors.hexToRgb(value) : colors.colorNameToRgb(value)
      if (Array.isArray(rgb)) return rgb
    }
  } catch (e) {
    // fall through to the default color
  }
  // missing or invalid color : dark grey
  return [0.2, 0.2, 0.2]
}

/*
 * A safe round radius for roundedCuboid : strictly smaller than half of the
 * smallest dimension, whatever the parameters.
 */
const safeRound = (radius, ...dimensions) => Math.min(radius, Math.min(...dimensions) / 2.001)

const makeBody = (p, seg) => {
  const body = primitives.roundedCuboid({
    size: [p.length, p.width, p.height],
    roundRadius: safeRound(Math.min(p.height / 4, 10), p.length, p.width, p.height),
    segments: seg
  })
  return colors.colorize(toRgb(p.bodyColor), body)
}

const makeCameraPod = (p, seg) => {
  const pod = primitives.roundedCuboid({
    size: [p.cameraLength, p.cameraWidth, p.cameraHeight],
    roundRadius: safeRound(4, p.cameraLength, p.cameraWidth, p.cameraHeight),
    segments: seg
  })
  const lens = primitives.cylinder({
    radius: p.lensRadius,
    height: p.lensDepth,
    segments: seg
  })
  const rotatedLens = transforms.rotate([0, 90, 0], lens)
  const podAt = transforms.translate([p.length / 2 + p.cameraLength / 2 - 4, 0, -p.height / 6], pod)
  const lensAt = transforms.translate([p.length / 2 + p.cameraLength - 4, 0, -p.height / 6], rotatedLens)
  return [
    colors.colorize(toRgb(p.bodyColor), podAt),
    colors.colorize([0.1, 0.1, 0.12], lensAt)
  ]
}

const makeArm = (p, seg) => {
  const arm = primitives.roundedCuboid({
    size: [p.armLength, p.armWidth, p.armThickness],
    roundRadius: safeRound(p.armWidth / 3, p.armLength, p.armWidth, p.armThickness),
    segments: seg
  })
  const placed = transforms.translate([p.armLength / 2 - p.width / 4, 0, 0], arm)
  return colors.colorize(toRgb(p.armColor), placed)
}

const makeMotor = (p, seg) => {
  const motor = primitives.cylinder({
    radius: p.motorRadius,
    height: p.motorHeight,
    segments: seg
  })
  return colors.colorize(toRgb(p.motorColor), motor)
}

const makePropeller = (p, seg) => {
  const blade = primitives.roundedCuboid({
    size: [p.propLength, p.propWidth, p.propThickness],
    roundRadius: safeRound(p.propWidth / 4, p.propLength, p.propWidth, p.propThickness),
    segments: seg
  })
  const hub = primitives.cylinder({
    radius: p.propHubRadius,
    height: p.propHubHeight,
    segments: seg
  })
  const parts = []
  for (let index = 0; index < 2; index++) {
    const angle = index * 90
    const rotated = transforms.rotate([0, 0, angle], blade)
    const moved = transforms.translate([p.propLength / 2 - p.propHubRadius, 0, 0], rotated)
    parts.push(colors.colorize(toRgb(p.propColor), moved))
  }
  parts.push(colors.colorize(toRgb(p.motorColor), hub))
  return parts
}

const main = (params) => {
  // merge the defaults of the parameters, so that missing values (old saved
  // projects, direct calls, etc) never break the design
  const defaults = {}
  for (const def of getParameterDefinitions()) {
    if (def.name && def.type !== 'group' && def.initial !== undefined) defaults[def.name] = def.initial
  }
  const p = Object.assign(defaults, params || {})
  const quality = p._quality === undefined ? 1 : p._quality
  const seg = Math.max(8, Math.round(32 * quality))

  let parts = []
  parts.push(makeBody(p, seg))
  parts = parts.concat(makeCameraPod(p, seg))

  const motorDistance = p.armLength
  const angles = [45, 135, 225, 315]
  angles.forEach((angle) => {
    const radians = angle * Math.PI / 180
    const x = motorDistance * Math.cos(radians)
    const y = motorDistance * Math.sin(radians)

    const arm = transforms.rotate([0, 0, -angle], makeArm(p, seg))
    const mirrored = transforms.mirror([0, 1, 0], arm)
    parts.push(angle < 180 ? arm : mirrored)

    const motor = transforms.translate([x, y, p.height / 2 + p.motorHeight / 2], makeMotor(p, seg))
    parts.push(motor)

    const propellers = makePropeller(p, seg)
    propellers.forEach((propeller) => {
      parts.push(transforms.translate([x, y, p.height / 2 + p.motorHeight + p.propThickness], propeller))
    })
  })

  return parts
}

const getParameterDefinitions = () => [
  {
    name: 'body',
    type: 'group',
    caption: 'Body'
  },
  {
    name: 'length',
    type: 'float',
    initial: 180,
    min: 80,
    max: 400,
    step: 5,
    caption: 'Length (mm)'
  },
  {
    name: 'width',
    type: 'float',
    initial: 70,
    min: 30,
    max: 200,
    step: 5,
    caption: 'Width (mm)'
  },
  {
    name: 'height',
    type: 'float',
    initial: 28,
    min: 10,
    max: 100,
    step: 2,
    caption: 'Height (mm)'
  },
  {
    name: 'bodyColor',
    type: 'color',
    initial: '#2b2f38',
    caption: 'Body color'
  },
  {
    name: 'arms',
    type: 'group',
    caption: 'Arms and motors'
  },
  {
    name: 'armLength',
    type: 'float',
    initial: 85,
    min: 30,
    max: 250,
    step: 5,
    caption: 'Arm length (mm)'
  },
  {
    name: 'armWidth',
    type: 'float',
    initial: 12,
    min: 4,
    max: 40,
    step: 1,
    caption: 'Arm width (mm)'
  },
  {
    name: 'armThickness',
    type: 'float',
    initial: 8,
    min: 2,
    max: 30,
    step: 1,
    caption: 'Arm thickness (mm)'
  },
  {
    name: 'armColor',
    type: 'color',
    initial: '#15171c',
    caption: 'Arm color'
  },
  {
    name: 'motorRadius',
    type: 'float',
    initial: 11,
    min: 4,
    max: 40,
    step: 1,
    caption: 'Motor radius (mm)'
  },
  {
    name: 'motorHeight',
    type: 'float',
    initial: 16,
    min: 4,
    max: 60,
    step: 1,
    caption: 'Motor height (mm)'
  },
  {
    name: 'motorColor',
    type: 'color',
    initial: '#9aa3ad',
    caption: 'Motor color'
  },
  {
    name: 'propellers',
    type: 'group',
    caption: 'Propellers'
  },
  {
    name: 'propLength',
    type: 'float',
    initial: 120,
    min: 20,
    max: 400,
    step: 5,
    caption: 'Propeller diameter (mm)'
  },
  {
    name: 'propWidth',
    type: 'float',
    initial: 10,
    min: 2,
    max: 40,
    step: 1,
    caption: 'Propeller width (mm)'
  },
  {
    name: 'propThickness',
    type: 'float',
    initial: 2,
    min: 0.5,
    max: 10,
    step: 0.5,
    caption: 'Propeller thickness (mm)'
  },
  {
    name: 'propHubRadius',
    type: 'float',
    initial: 6,
    min: 2,
    max: 30,
    step: 1,
    caption: 'Hub radius (mm)'
  },
  {
    name: 'propHubHeight',
    type: 'float',
    initial: 4,
    min: 1,
    max: 20,
    step: 1,
    caption: 'Hub height (mm)'
  },
  {
    name: 'propColor',
    type: 'color',
    initial: '#e5533d',
    caption: 'Propeller color'
  },
  {
    name: 'camera',
    type: 'group',
    caption: 'Camera'
  },
  {
    name: 'cameraLength',
    type: 'float',
    initial: 34,
    min: 10,
    max: 120,
    step: 2,
    caption: 'Camera length (mm)'
  },
  {
    name: 'cameraWidth',
    type: 'float',
    initial: 32,
    min: 10,
    max: 120,
    step: 2,
    caption: 'Camera width (mm)'
  },
  {
    name: 'cameraHeight',
    type: 'float',
    initial: 22,
    min: 8,
    max: 80,
    step: 2,
    caption: 'Camera height (mm)'
  },
  {
    name: 'lensRadius',
    type: 'float',
    initial: 7,
    min: 2,
    max: 30,
    step: 1,
    caption: 'Lens radius (mm)'
  },
  {
    name: 'lensDepth',
    type: 'float',
    initial: 5,
    min: 1,
    max: 20,
    step: 1,
    caption: 'Lens depth (mm)'
  }
]

module.exports = { main, getParameterDefinitions }
