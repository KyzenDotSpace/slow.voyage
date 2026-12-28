import type { World } from './world'

export const deckLook = {
  density: 0.06,
  edge: 2.5,
  spread: 0.005,
  near: 25,
  full: 90,
  fray: [0.4, 0.6],
  most: 0.985,
  billow: 1 / 340,
  curl: 1 / 96,
  curlShare: 0.36,
  thin: 0.3,
  drift: 0.006,
  shift: 55,
  relief: 4.4,
  shade: 0.54,
  bright: 1,
  sunFloor: 0.07,
  sunTop: 0.9,
  level: [0.45, 0.65],
  pale: 0.4,
  haze: 0.0007,
  water: { cover: 0.3, rise: [0.1, 0.55] },
  flat: [0.05, 0.25],
  wisp: 0.82,
  wispFrom: [250, 800],
  wispAside: [70, 200],
  wispRise: 22,
  wispTop: 180,
  golden: { rise: [0.1, 0.18, 0.3, 0.42], fold: 0.36, crest: 0.66, blue: 0.4 },
} as const

export const deckRoad = {
  spacing: 200,
  behind: 2,
  samples: 10,
  clear: 3,
  settle: { ahead: [1700, 2400], behind: [200, 400] },
  rise: [4, 12],
} as const

const number = (value: number) => {
  const text = String(value)
  return /[.e]/.test(text) ? text : `${text}.0`
}

export const deckChunk = `
uniform vec4 valleyDeck;
uniform mat4 valleyCourse;
uniform mat4 valleyLine;
float deckPlace(float along) {
  return clamp(-along / ${number(deckRoad.spacing)} - valleyDeck.x, 0.0, 14.999);
}
float deckAt(mat4 stations, float place) {
  int from = int(place);
  int to = from + 1;
  return mix(stations[from / 4][from % 4], stations[to / 4][to % 4], fract(place));
}
float deckBillow(vec2 at) {
  float broad = airNoise(at * ${number(Number(deckLook.billow.toFixed(6)))} + vec2(valleyDeck.w, valleyDeck.w * 0.4));
  float curl = airNoise(vec2(at.x * 0.8 + at.y * 0.6, at.y * 0.8 - at.x * 0.6) * ${number(Number(deckLook.curl.toFixed(6)))} + vec2(valleyDeck.w * 2.1, valleyDeck.w));
  return mix(broad, curl, ${number(deckLook.curlShare)});
}
float deckCover(float eyeRise, float worldRise, float level, float reach, float billow) {
  float depth = max(level - valleyDeck.z * (1.0 - billow) - worldRise, 0.0);
  float fall = max(eyeRise - worldRise, 0.001);
  float meet = reach * clamp((eyeRise - level) / fall, 0.0, 1.0);
  float through = reach * depth / fall * depth / (depth + ${number(deckLook.edge)} + reach * ${number(deckLook.spread)});
  float patches = mix(${number(deckLook.thin)}, 1.0, smoothstep(0.25, 0.6, billow));
  float shown = valleyDeck.y * smoothstep(${number(deckLook.near)}, ${number(deckLook.full)}, meet * (${number(deckLook.fray[0])} + ${number(deckLook.fray[1])} * billow));
  return (1.0 - exp(-${number(deckLook.density)} * through * patches * shown)) * min(shown * 1.25, 1.0) * ${number(deckLook.most)};
}
float deckWisp(float rise, float reach, float aside, float billow) {
  float shown = smoothstep(${number(deckLook.wispFrom[0])}, ${number(deckLook.wispFrom[1])}, reach) * smoothstep(${number(deckLook.wispAside[0])}, ${number(deckLook.wispAside[1])}, aside);
  return valleyDeck.y * ${number(deckLook.wisp)} * shown * exp(-max(rise, 0.0) / (${number(deckLook.wispRise)} * (0.3 + 1.2 * billow)));
}
float deckGolden() {
  float rise = smoothstep(${number(deckLook.golden.rise[0])}, ${number(deckLook.golden.rise[1])}, skySun.y) * (1.0 - smoothstep(${number(deckLook.golden.rise[2])}, ${number(deckLook.golden.rise[3])}, skySun.y));
  return rise * (1.0 - skyMoon) * (1.0 - skyVeil);
}
vec3 deckLight(vec2 at, float billow, float steep) {
  float golden = deckGolden();
  vec2 toward = normalize(sunDirection.xz + vec2(1e-5)) * ${number(deckLook.shift)};
  float lit = clamp(0.5 + (billow - deckBillow(at + toward)) * ${number(deckLook.relief)} * steep, 0.0, 1.0) * (0.55 + 0.45 * mix(0.5, billow, steep));
  vec3 sunlit = mix(sunColor, vec3(dot(sunColor, vec3(0.2126, 0.7152, 0.0722))), ${number(deckLook.pale)} * (1.0 - golden));
  vec3 glow = hazeColor * mix(${number(deckLook.shade)}, ${number(deckLook.bright)}, lit) + sunlit * mix(${number(deckLook.sunFloor)}, ${number(deckLook.sunTop)}, lit);
  glow /= ${number(deckLook.level[0])} + ${number(deckLook.level[1])} * max(glow.r, max(glow.g, glow.b));
  vec3 folded = glow * mix(${number(deckLook.golden.fold)}, ${number(deckLook.golden.crest)}, lit) + skyTop * ${number(deckLook.golden.blue)} * (1.0 - lit);
  return mix(glow, folded, golden);
}
vec3 deckOver(vec3 color, vec3 world, vec3 eye, float reach, vec3 airColor, float amount) {
  if (valleyDeck.y <= 0.0 || reach <= ${number(deckLook.near)}) return color;
  float place = deckPlace(world.z);
  float level = min(deckAt(valleyCourse, place), eye.y - 2.0);
  float rise = world.y - level;
  if (rise >= (reach > ${number(deckLook.wispFrom[0])} ? ${number(deckLook.wispTop)} : 0.0)) return color;
  float share = rise < 0.0 ? (eye.y - level) / (eye.y - world.y) : 1.0;
  vec2 at = mix(eye.xz, world.xz, share);
  float billow = deckBillow(at);
  float steep = smoothstep(${number(deckLook.flat[0])}, ${number(deckLook.flat[1])}, (eye.y - level) / (reach * share));
  float even = mix(0.5, billow, steep);
  float cover = rise < 0.0 ? deckCover(eye.y, world.y, level, reach, even) : 0.0;
  cover = 1.0 - (1.0 - cover) * (1.0 - deckWisp(rise, reach, abs(world.x - deckAt(valleyLine, place)), rise < 0.0 ? even : billow));
  cover *= mix(${number(deckLook.water.cover)}, 1.0, smoothstep(${number(deckLook.water.rise[0])}, ${number(deckLook.water.rise[1])}, world.y / max(level, 1.0))) * amount;
  if (cover <= 0.0) return color;
  float away = 1.0 - exp(-reach * share * ${number(deckLook.haze)});
  return mix(color, mix(deckLight(at, billow, steep), airColor, away), cover);
}`

const eased = (from: number, to: number, value: number) => {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return share * share * (3 - 2 * share)
}

export function deckShown(road: number, top: number) {
  return eased(deckRoad.rise[0], deckRoad.rise[1], road - top)
}

export function deckAmount(deck: number, afterRain: number, wetness: number) {
  return Math.max(deck, afterRain * Math.min(1, Math.max(0, wetness)))
}

export const deckStations = 16

export class DeckCourse {
  first = 0
  private course: World['course'] | null = null
  private levels = new Float64Array(deckStations)
  private middles = new Float64Array(deckStations)
  private known = new Float64Array(deckStations).fill(Number.NaN)
  private pose: ReturnType<World['road']> | undefined
  private read(world: World, index: number) {
    const slot = ((index % deckStations) + deckStations) % deckStations
    if (this.known[slot] !== index) {
      const { samples, spacing } = deckRoad
      let least = Number.POSITIVE_INFINITY
      for (let step = -samples; step <= samples; step++) {
        this.pose = world.road((index + step / samples) * spacing, this.pose)
        if (this.pose.y < least) least = this.pose.y
      }
      this.levels[slot] = least
      this.pose = world.road(index * spacing, this.pose)
      this.middles[slot] = this.pose.x
      this.known[slot] = index
    }
    return slot
  }
  lay(world: World, s: number, top: number, floor: number, into: number[], line: number[]) {
    if (this.course !== world.course) {
      this.course = world.course
      this.known.fill(Number.NaN)
    }
    const { spacing, behind, clear, settle } = deckRoad
    this.first = Math.floor(s / spacing) - behind
    for (let slot = 0; slot < deckStations; slot++) {
      const index = this.first + slot
      const kept = this.read(world, index)
      const road = this.levels[kept] as number
      line[slot] = this.middles[kept] as number
      const away = index * spacing - s
      const [from, to] = away < 0 ? settle.behind : settle.ahead
      const far = eased(from, to, Math.abs(away))
      const level = Math.min(top, road - clear)
      into[slot] = level + (Math.min(level, floor) - level) * far
    }
  }
}
