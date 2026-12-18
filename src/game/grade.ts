import * as THREE from 'three'

export const gradeLook = {
  size: 32,
  greenHue: 112,
  greenReach: 48,
  greenTurn: 5,
  cyanHue: 170,
  cyanReach: 50,
  calm: 0.22,
  warmFrom: 0.62,
  warm: [0.035, 0.012, -0.018],
  coolBelow: 0.24,
  cool: [-0.012, 0, 0.04],
  lift: 0.008,
  toe: 0.24,
  toePower: 1.14,
  liftTint: [0.96, 1, 1.05],
} as const

type Triple = [red: number, green: number, blue: number]

function smooth(from: number, to: number, value: number) {
  const amount = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return amount * amount * (3 - 2 * amount)
}

function bell(hue: number, centre: number, reach: number) {
  const gap = Math.abs(((((hue - centre) % 360) + 540) % 360) - 180)
  const share = Math.max(0, 1 - gap / reach)
  return share * share * (3 - 2 * share)
}

function toHsv([red, green, blue]: Triple): Triple {
  const most = Math.max(red, green, blue)
  const least = Math.min(red, green, blue)
  const span = most - least
  let hue = 0
  if (span > 1e-6) {
    if (most === red) hue = 60 * (((green - blue) / span) % 6)
    else if (most === green) hue = 60 * ((blue - red) / span + 2)
    else hue = 60 * ((red - green) / span + 4)
  }
  return [(hue + 360) % 360, most > 0 ? span / most : 0, most]
}

function fromHsv([hue, saturation, value]: Triple): Triple {
  const chroma = value * saturation
  const sector = (((hue % 360) + 360) % 360) / 60
  const second = chroma * (1 - Math.abs((sector % 2) - 1))
  const base = value - chroma
  const [red, green, blue]: Triple =
    sector < 1
      ? [chroma, second, 0]
      : sector < 2
        ? [second, chroma, 0]
        : sector < 3
          ? [0, chroma, second]
          : sector < 4
            ? [0, second, chroma]
            : sector < 5
              ? [second, 0, chroma]
              : [chroma, 0, second]
  return [red + base, green + base, blue + base]
}

export function gradeColor(color: Triple): Triple {
  const look = gradeLook
  const [hue, saturation, value] = toHsv(color)
  const green = bell(hue, look.greenHue, look.greenReach)
  const cyan = bell(hue, look.cyanHue, look.cyanReach)
  const turned = hue - look.greenTurn * green * smooth(0.05, 0.3, saturation)
  const calmed = saturation * (1 - look.calm * Math.max(green, cyan))
  const shifted = fromHsv([turned, calmed, value])
  const level = 0.2126 * shifted[0] + 0.7152 * shifted[1] + 0.0722 * shifted[2]
  const warm = smooth(look.warmFrom, 1, level)
  const cool = 1 - smooth(0, look.coolBelow, level)
  return shifted.map((channel, index) => {
    const tinted =
      channel +
      (look.warm[index] ?? 0) * warm +
      (look.cool[index] ?? 0) * cool * smooth(0, 0.05, level)
    const toed =
      tinted < look.toe ? look.toe * (Math.max(tinted, 0) / look.toe) ** look.toePower : tinted
    const lifted = look.lift * (look.liftTint[index] ?? 1) + toed * (1 - look.lift)
    return Math.min(1, Math.max(0, lifted))
  }) as Triple
}

export function gradeLutPixels(size: number = gradeLook.size) {
  const pixels = new Uint8Array(size * size * size * 4)
  for (let blue = 0; blue < size; blue++)
    for (let green = 0; green < size; green++)
      for (let red = 0; red < size; red++) {
        const graded = gradeColor([red / (size - 1), green / (size - 1), blue / (size - 1)])
        const index = ((blue * size + green) * size + red) * 4
        pixels[index] = Math.round(graded[0] * 255)
        pixels[index + 1] = Math.round(graded[1] * 255)
        pixels[index + 2] = Math.round(graded[2] * 255)
        pixels[index + 3] = 255
      }
  return pixels
}

export function gradeLut() {
  const size = gradeLook.size
  const texture = new THREE.Data3DTexture(gradeLutPixels(size), size, size, size)
  texture.format = THREE.RGBAFormat
  texture.type = THREE.UnsignedByteType
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.wrapR = texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping
  texture.unpackAlignment = 1
  texture.needsUpdate = true
  return texture
}

const scale = ((gradeLook.size - 1) / gradeLook.size).toFixed(6)
const offset = (0.5 / gradeLook.size).toFixed(6)

export const gradeChunk = `
uniform highp sampler3D gradeLut;
vec3 graded(vec3 display) {
  return texture(gradeLut, clamp(display, 0.0, 1.0) * ${scale} + ${offset}).rgb;
}
`
