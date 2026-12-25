import * as THREE from 'three'
import { wiperLayout } from './grime'

export const paneLook = {
  beads: [
    { scale: 42, fill: 0.75, size: [0.12, 0.3], bend: 0.05 },
    { scale: 17, fill: 0.42, size: [0.1, 0.25], bend: 0.09 },
  ],
  rim: 0.4,
  glow: 0.16,
  behind: 1.03,
} as const

const fixed = (value: number, digits = 3) => value.toFixed(digits)

export class RainPane {
  glass = new THREE.Uniform(new THREE.Matrix3())
  size = new THREE.Uniform(new THREE.Vector4())
  wipe = new THREE.Uniform(new THREE.Vector4(0, 1, wiperLayout.settled, 1))
  private view = new THREE.Matrix4()
  private base = new THREE.Vector3()
  private up = new THREE.Vector3()
  private normal = new THREE.Vector3()
  private eye = new THREE.Vector3()
  private rays = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const
  private right = new THREE.Vector3()
  private rise = new THREE.Vector3()
  private back = new THREE.Vector3()

  clear() {
    this.size.value.z = 0
  }

  fit(
    camera: THREE.PerspectiveCamera,
    car: THREE.Matrix4,
    screen: THREE.Vector4,
    half: number,
    wipe: THREE.Vector4,
    rain: number,
  ) {
    if (half <= 0.05 || rain <= 0.01) return this.clear()
    const { view, base, up, normal, eye, right, rise, back } = this
    view.copy(car).invert().multiply(camera.matrixWorld)
    view.extractBasis(right, rise, back)
    eye.setFromMatrixPosition(view)
    base.set(0, screen.x, screen.y)
    up.set(0, screen.z - screen.x, screen.w - screen.y)
    const tall = Math.max(0.05, up.length())
    up.divideScalar(tall)
    normal.set(0, up.z, -up.y)
    const lens = camera.projectionMatrixInverse.elements
    const wide = lens[0] ?? 1
    const high = lens[5] ?? 1
    const [across, along, corner] = this.rays
    across.copy(right).multiplyScalar(2 * wide)
    along.copy(rise).multiplyScalar(2 * high)
    corner
      .copy(right)
      .multiplyScalar((lens[12] ?? 0) - wide)
      .addScaledVector(rise, (lens[13] ?? 0) - high)
      .sub(back)
    const reach = normal.dot(base) - normal.dot(eye)
    const side = reach < 0 ? -1 : 1
    const lift = up.dot(eye) - up.dot(base)
    const cells = this.glass.value.elements
    for (const [index, ray] of this.rays.entries()) {
      const facing = normal.dot(ray)
      cells[index * 3] = side * (eye.x * facing + reach * ray.x)
      cells[index * 3 + 1] = side * (lift * facing + reach * up.dot(ray))
      cells[index * 3 + 2] = side * facing
    }
    this.size.value.set(half, tall, rain, Math.abs(reach))
    this.wipe.value.copy(wipe)
  }
}

const beads = paneLook.beads
  .map(
    ({ scale, fill, size: [least, most], bend }, layer) => `{
    vec2 grid = at * ${fixed(scale, 1)} + ${fixed(layer * 19.7, 1)};
    vec2 id = floor(grid);
    vec3 seed = fract(sin(vec3(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(419.2, 371.9)))) * 43758.5453);
    if (seed.y < ${fixed(fill)} * paneSize.z * fresh) {
      float radius = mix(${fixed(least)}, ${fixed(most)}, seed.z * seed.z);
      vec2 away = (fract(grid) - 0.5 - (seed.zx - 0.5) * 0.46) / radius;
      away.y *= 0.86 + 0.1 * sin(away.x * 2.0 + seed.x * 6.28);
      float reach = length(away);
      float drop = 1.0 - smoothstep(0.82, 1.0, reach);
      bend.xy -= away * drop * ${fixed(bend)} * (0.5 + seed.z * 0.5);
      bend.z += drop * (${fixed(paneLook.glow)} * smoothstep(0.1, -0.8, away.y) - ${fixed(paneLook.rim)} * smoothstep(0.45, 1.0, reach));
    }
  }`,
  )
  .join('\n  ')

export const paneChunk = `
uniform mat3 paneGlass;
uniform vec4 paneSize;
uniform vec4 paneWipe;
vec3 paneDrops(vec2 uv, out float reachPane) {
  vec3 bend = vec3(0.0);
  vec3 through = paneGlass * vec3(uv, 1.0);
  reachPane = 0.0;
  if (through.z <= 0.0) return bend;
  vec2 at = through.xy / through.z;
  reachPane = paneSize.w / through.z * ${fixed(paneLook.behind)};
  if (abs(at.x) > paneSize.x || at.y < 0.0 || at.y > paneSize.y) return bend;
  float blade = min(paneSize.y * 0.8, paneSize.x * 0.78);
  float fresh = 1.0;
  for (int arm = 0; arm < 2; arm++) {
    vec2 hand = vec2(at.x - (arm == 0 ? -0.84 : -0.06) * paneSize.x, at.y + 0.04);
    float outward = length(hand) / blade;
    float swing = atan(hand.y, hand.x);
    if (outward < 0.1 || outward > 1.0 || swing < ${fixed(wiperLayout.rest)} || swing > ${fixed(wiperLayout.reach)}) continue;
    float track = (swing - ${fixed(wiperLayout.rest)}) / ${fixed(wiperLayout.reach - wiperLayout.rest)};
    float place = acos(1.0 - 2.0 * track) / 3.1415927;
    bool rising = paneWipe.y > 0.5;
    bool passed = rising ? place <= paneWipe.x : place >= paneWipe.x;
    float since = passed
      ? abs(paneWipe.x - place) / paneWipe.w
      : (rising ? place : 1.0 - place) / paneWipe.w + paneWipe.z;
    fresh = min(fresh, clamp(since / ${fixed(wiperLayout.period * wiperLayout.refill)}, 0.0, 1.0));
  }
  ${beads}
  return bend;
}
`

export const lensRainChunk = `
uniform float lensRain;
uniform float lensTime;
${paneChunk}
vec3 lensDrops(vec2 place) {
  vec3 bend = vec3(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float scale = layer == 0 ? 7.0 : 13.0;
    vec2 grid = place * vec2(aspect, 1.0) * scale + float(layer) * 19.7;
    vec2 id = floor(grid);
    vec3 seed = fract(sin(vec3(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(419.2, 371.9)))) * 43758.5453);
    float life = fract(lensTime * (0.05 + seed.z * 0.09) + seed.x * 13.0);
    float present = step(seed.y, 0.22 * lensRain);
    vec2 centre = (seed.xy - 0.5) * 0.5;
    centre.y -= life * life * life * 0.35;
    float radius = (0.045 + seed.z * 0.075) * smoothstep(0.0, 0.03, life) * (1.0 - smoothstep(0.7, 1.0, life));
    vec2 delta = fract(grid) - 0.5 - centre;
    delta.y *= 0.82;
    float drop = (1.0 - smoothstep(radius * 0.2, radius, length(delta))) * present;
    bend.xy -= delta / scale * drop * 1.5 / vec2(aspect, 1.0);
    bend.z += drop * 0.06;
  }
  return bend;
}
`

export function lensBendAt(uv: string, depth: (spot: string) => string) {
  return `vec3(0.0);
  if (paneSize.z > 0.0) {
    float reachPane;
    vec3 bent = paneDrops(${uv}, reachPane);
    if (bent.z != 0.0 && -viewDepth(${depth(uv)}) > reachPane)
      lensBend = -viewDepth(${depth(`(${uv} + bent.xy)`)}) > reachPane ? bent : vec3(0.0, 0.0, bent.z);
  } else if (lensRain > 0.0) lensBend = lensDrops(${uv})`
}
