import * as THREE from 'three'

export const gradeLook = {
  size: 32,
  saturation: 0.8,
  greenHue: 108,
  greenReach: 56,
  greenTurn: 9,
  cyanHue: 175,
  cyanReach: 50,
  calm: 0.32,
  blueHue: 212,
  blueReach: 42,
  skyCalm: 0.38,
  shadowBelow: 0.32,
  shadowCalm: 0.25,
  warmFrom: 0.5,
  warm: [0.04, 0.016, -0.034],
  mid: [1, 0.99, 0.95],
  lift: 0.033,
  toe: 0.32,
  toePower: 1.1,
  liftTint: [1.03, 1.01, 0.92],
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
  const blue = bell(hue, look.blueHue, look.blueReach)
  const turned = hue - look.greenTurn * green * smooth(0.05, 0.3, saturation)
  const shadow = 1 - smooth(0, look.shadowBelow, value)
  const calmed =
    saturation *
    look.saturation *
    (1 - look.calm * Math.max(green, cyan)) *
    (1 - look.skyCalm * blue) *
    (1 - look.shadowCalm * shadow)
  const shifted = fromHsv([turned, calmed, value])
  const level = 0.2126 * shifted[0] + 0.7152 * shifted[1] + 0.0722 * shifted[2]
  const warm = smooth(look.warmFrom, 1, level)
  const middle = smooth(0.04, 0.3, level) * (1 - smooth(0.6, 0.95, level))
  return shifted.map((channel, index) => {
    const tinted =
      channel * (1 + ((look.mid[index] ?? 1) - 1) * middle) + (look.warm[index] ?? 0) * warm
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

export const dayLook = {
  contrast: 0.14,
  color: 0.52,
  gray: [0.05, 0.24],
  toe: 0.42,
  toeFloor: [0.03, 0.12],
  toeReach: 0.32,
  lowSunToe: 0.45,
  coverToe: 0.8,
} as const

export const nightLook = {
  from: 0.6,
  cool: [0.84, 1, 1.26],
  shadow: 0.46,
  light: 0.14,
  reach: [0.12, 0.7],
  lamp: [1.25, 2.6],
  lampPure: 0.3,
  crush: [0.01, 0.045],
} as const

export function nightWeight(dim: number) {
  return smooth(nightLook.from, 1, dim)
}

export const nightChunk = `
vec3 nightTone(vec3 shown, float night) {
  float level = 0.2126 * shown.r + 0.7152 * shown.g + 0.0722 * shown.b;
  float most = max(shown.g, shown.b);
  float red = smoothstep(${nightLook.lamp[0].toFixed(3)}, ${nightLook.lamp[1].toFixed(3)}, shown.r / (most + 0.01));
  float calm = night * (1.0 - red) * mix(${nightLook.shadow.toFixed(3)}, ${nightLook.light.toFixed(3)}, smoothstep(${nightLook.reach[0].toFixed(3)}, ${nightLook.reach[1].toFixed(3)}, level));
  float deep = 1.0 + night * ((level + ${nightLook.crush[0].toFixed(3)}) / (level + ${nightLook.crush[1].toFixed(3)}) - 1.0);
  float pure = deep * (1.0 - night * red * ${nightLook.lampPure.toFixed(3)});
  return vec3(mix(shown.r, level * ${nightLook.cool[0].toFixed(3)}, calm) * deep, mix(shown.g, level * ${nightLook.cool[1].toFixed(3)}, calm) * pure, mix(shown.b, level * ${nightLook.cool[2].toFixed(3)}, calm) * pure);
}`

export const rainLook = {
  contrast: 0.7,
  saturation: 0.94,
  noon: 0.4,
  toe: 0.35,
  day: 0.3,
} as const

export function rainShare(look: keyof typeof rainLook, gloom: number) {
  return look === 'saturation' ? 1 - (1 - rainLook.saturation) * gloom : 1 - rainLook[look] * gloom
}
export const goldenLook = {
  rise: [0.04, 0.12, 0.3, 0.42],
  warm: [0.03, 0.01, -0.026],
  cool: [-0.014, 0.002, 0.03],
  high: [0.35, 0.95],
  low: [0.04, 0.38],
  calm: 0.04,
  sky: [-0.02, 0.08],
  skyColor: 0.8,
  roll: [0.7, 1],
  rollShare: 0.55,
  rollTint: [1, 0.975, 0.91],
} as const

export function goldenAmount(sunRise: number, veil: number, day: number) {
  const [dawn, full, fading, gone] = goldenLook.rise
  const amount = smooth(dawn, full, sunRise) * (1 - smooth(fading, gone, sunRise))
  return amount * Math.min(1, Math.max(0, 1 - veil)) * Math.min(1, Math.max(0, day))
}

const triple = (values: readonly number[]) => values.map((value) => value.toFixed(3)).join(', ')

export const goldenChunk = `
vec3 goldenTone(vec3 shown, float golden) {
  if (golden <= 0.0) return shown;
  float level = dot(shown, vec3(0.2126, 0.7152, 0.0722));
  shown = mix(vec3(level), shown, 1.0 - golden * ${goldenLook.calm.toFixed(3)});
  float blue = smoothstep(${goldenLook.sky[0].toFixed(3)}, ${goldenLook.sky[1].toFixed(3)}, shown.b - shown.r) * smoothstep(${goldenLook.low[1].toFixed(3)}, ${goldenLook.high[1].toFixed(3)}, level + 0.2);
  shown = max(mix(vec3(level), shown, 1.0 + golden * blue * ${goldenLook.skyColor.toFixed(3)}), 0.0);
  float high = smoothstep(${goldenLook.high[0].toFixed(3)}, ${goldenLook.high[1].toFixed(3)}, level) * (1.0 - blue);
  float low = 1.0 - smoothstep(${goldenLook.low[0].toFixed(3)}, ${goldenLook.low[1].toFixed(3)}, level);
  shown = max(shown + golden * (high * vec3(${triple(goldenLook.warm)}) + low * vec3(${triple(goldenLook.cool)})), 0.0);
  float roll = golden * ${goldenLook.rollShare.toFixed(3)} * smoothstep(${goldenLook.roll[0].toFixed(3)}, ${goldenLook.roll[1].toFixed(3)}, level);
  return mix(shown, max(shown.r, max(shown.g, shown.b)) * vec3(${triple(goldenLook.rollTint)}), roll);
}`

export const dayChunk = `
vec3 dayPunch(vec3 shown, float day, float toe) {
  float bend = day * ${dayLook.contrast.toFixed(3)};
  float red = shown.r + (shown.r * shown.r * (3.0 - 2.0 * shown.r) - shown.r) * bend;
  float green = shown.g + (shown.g * shown.g * (3.0 - 2.0 * shown.g) - shown.g) * bend;
  float blue = shown.b + (shown.b * shown.b * (3.0 - 2.0 * shown.b) - shown.b) * bend;
  float most = max(red, max(green, blue));
  float rich = (most - min(red, min(green, blue))) / max(most, 0.001);
  float level = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  float gain = 1.0 + day * smoothstep(${dayLook.gray[0].toFixed(3)}, ${dayLook.gray[1].toFixed(3)}, rich) * (1.0 - rich) * ${dayLook.color.toFixed(3)};
  float deep = 1.0 - toe * smoothstep(${dayLook.toeFloor[0].toFixed(3)}, ${dayLook.toeFloor[1].toFixed(3)}, level) * (1.0 - smoothstep(0.0, ${dayLook.toeReach.toFixed(3)}, level));
  return vec3(max(0.0, level + (red - level) * gain) * deep, max(0.0, level + (green - level) * gain) * deep, max(0.0, level + (blue - level) * gain) * deep);
}`

export const gradeChunk = `
uniform highp sampler3D gradeLut;
vec3 graded(vec3 display, float white) {
  const vec3 weights = vec3(0.2126, 0.7152, 0.0722);
  vec3 seen = clamp(display, 0.0, 1.0);
  vec3 shown = texture(gradeLut, seen * ${scale} + ${offset}).rgb;
  if (white <= 0.0) return shown;
  vec3 tint = texture(gradeLut, vec3(dot(seen, weights)) * ${scale} + ${offset}).rgb;
  return shown + (dot(tint, weights) - tint) * white;
}
`
