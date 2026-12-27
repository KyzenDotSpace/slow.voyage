import * as THREE from 'three'
import { type AtmosphereProfile, sunDirection } from './atmosphere'
import { undevelop } from './film'

export const skyLook = {
  sunDisc: 48,
  sunReach: 0.9999,
  moonReach: 0.9997,
  moonSize: 0.0245,
  moonLevel: 1.9,
  wideGlow: { sun: 0.2, moon: 0.07 },
  antisolar: 0.7,
  cloudLift: 1,
  cloudShade: 0.5,
}

export const overcastSky = {
  from: 0.85,
  thin: 0.38,
  thick: 0.8,
  bright: 0.92,
  dark: 0.12,
  glow: 0.5,
  close: 0.12,
} as const

export const fairSky = {
  from: 0.06,
  until: 0.65,
} as const

export const skyBreakShare = { overcast: 1, rain: 0.06, storm: 0 } as const

export function heapSize({ airFalloff }: Pick<AtmosphereProfile, 'airFalloff'>) {
  return Math.min(1, Math.max(0, (1 / airFalloff - 260) / 640))
}

export const skyUniforms = {
  skyTop: new THREE.Uniform(new THREE.Color()),
  skyHorizon: new THREE.Uniform(new THREE.Color()),
  skyClouds: new THREE.Uniform(0),
  skyCloudColor: new THREE.Uniform(new THREE.Color()),
  skyHaze: new THREE.Uniform(0),
  skyTime: new THREE.Uniform(0),
  skySun: new THREE.Uniform(new THREE.Vector3(0, 1, 0)),
  skySunColor: new THREE.Uniform(new THREE.Color()),
  skySunGlow: new THREE.Uniform(0),
  skyStars: new THREE.Uniform(0),
  skyMoon: new THREE.Uniform(0),
  skyVeil: new THREE.Uniform(0),
  skyShroud: new THREE.Uniform(0),
  skyBreaks: new THREE.Uniform(1),
}

export const skyChunk = `
uniform vec3 skyTop;
uniform vec3 skyHorizon;
uniform vec3 skyCloudColor;
uniform float skyClouds;
uniform float skyHaze;
uniform float skyTime;
uniform vec3 skySun;
uniform vec3 skySunColor;
uniform float skySunGlow;
uniform float skyStars;
uniform float skyMoon;
uniform float skyVeil;
uniform float skyShroud;
uniform float skyBreaks;
float skyHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float skyHash3(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}
float skyStarLayer(vec3 ray, float scale, float cut, float size) {
  vec3 grid = ray * scale;
  vec3 cell = floor(grid);
  float seed = skyHash3(cell);
  vec3 shift = vec3(skyHash3(cell + 11.0), skyHash3(cell + 23.0), skyHash3(cell + 37.0)) - 0.5;
  float core = smoothstep(size, 0.0, length(fract(grid) - 0.5 - shift * 0.5));
  float twinkle = 0.75 + 0.25 * sin(skyTime * (1.2 + seed * 2.0) + seed * 60.0);
  float bright = fract(seed * 977.0);
  return step(cut, seed) * core * twinkle * (0.18 + bright * bright * bright * 1.5);
}
float skyNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 fraction = fract(p);
  fraction = fraction * fraction * (3.0 - 2.0 * fraction);
  return mix(
    mix(skyHash(cell), skyHash(cell + vec2(1.0, 0.0)), fraction.x),
    mix(skyHash(cell + vec2(0.0, 1.0)), skyHash(cell + vec2(1.0, 1.0)), fraction.x),
    fraction.y
  );
}
const mat2 skyTurn = mat2(0.8, 0.6, -0.6, 0.8);
float skyBillow(vec2 p) {
  float total = skyNoise(p) * 0.5;
  p = skyTurn * p * 2.03;
  total += skyNoise(p) * 0.25;
  p = skyTurn * p * 2.01;
  total += skyNoise(p) * 0.125;
  p = skyTurn * p * 2.02;
  total += skyNoise(p) * 0.0625;
  return total / 0.9375;
}
float skyWisp(vec2 p) {
  float total = skyNoise(p) * 0.6;
  p = skyTurn * p * 2.4;
  total += skyNoise(p) * 0.4;
  return total;
}
float skyCloudShape(vec2 p, vec2 wind) {
  float mass = skyBillow(p * 0.6 + wind);
  #ifdef LEAN_SKY
    return mass * 0.74 + 0.13;
  #else
    vec2 fold = p * 3.4 + wind * 2.3 + mass * 1.8;
    float detail = skyBillow(fold);
    float fringe = skyWisp(skyTurn * fold * 6.3 + detail * 3.1 + wind);
    return mass * 0.64 + detail * 0.26 + fringe * 0.10;
  #endif
}
vec4 skyDeck(vec3 ray, float height, float close, float low, vec3 halo) {
  vec2 wind = vec2(skyTime * 0.0016, skyTime * 0.0006);
  vec2 plane = ray.xz / (height + 0.075) * 1.65;
  float closing = smoothstep(${overcastSky.from.toFixed(2)}, 1.0, skyClouds) * (1.0 - skyBreaks);
  float cut = mix(0.79, 0.28, skyClouds) - closing * ${overcastSky.close.toFixed(2)};
  float soft = mix(0.035, 0.17, skyClouds);
  float shape = skyCloudShape(plane, wind);
  float cover = max(smoothstep(cut, cut + soft, shape), closing) * smoothstep(0.015, 0.16, height);
  if (cover > 0.001) {
    vec2 toward = normalize(skySun.xz + vec2(1e-5)) * (0.5 - skySun.y * 0.3);
    #ifdef LEAN_SKY
      float behind = 0.5;
    #else
      float behind = smoothstep(cut, cut + soft, skyBillow((plane + toward * 0.68) * 0.6 + wind));
    #endif
    float core = smoothstep(cut + soft * 0.4, cut + soft * 2.4, shape);
    float lit = (1.0 - core * ${skyLook.cloudShade.toFixed(2)}) * (1.0 - behind * 0.3) * mix(1.0, 0.62 + shape * 0.55, skyClouds * skyClouds);
    vec3 shade = mix(skyTop, skyCloudColor, 0.45) * 0.46;
    lit = clamp(lit + (shape - behind * 0.1 - 0.54) * 0.7,0.0,1.0);
    float sheet = smoothstep(${overcastSky.from.toFixed(2)}, 1.0, skyClouds);
    if (sheet > 0.0) {
      float depth = smoothstep(${overcastSky.thin.toFixed(2)}, ${overcastSky.thick.toFixed(2)}, shape * 0.7 + behind * 0.3);
      float sheetLit = mix(${overcastSky.bright.toFixed(2)}, ${overcastSky.dark.toFixed(2)}, depth) + (1.0 - depth) * close * ${overcastSky.glow.toFixed(2)};
      lit = mix(lit, clamp(sheetLit, 0.0, 1.0), sheet);
    }
    vec3 body = mix(shade, skyCloudColor * ${skyLook.cloudLift.toFixed(2)}, lit);
    body += halo * (0.35 + (1.0 - core) * 1.4);
    body = mix(body, skyHorizon, low * 0.85);
    return vec4(body, cover);
  }
  return vec4(0.0);
}
vec4 skyHeaps(vec3 ray, float height, float low, vec3 halo) {
  float size = clamp(skyBreaks - 1.0, 0.0, 1.0);
  vec2 toward = normalize(skySun.xz + vec2(1e-5));
  float spread = 1.65 / (height + 0.075);
  float scale = mix(1.3, 0.92, size);
  float beneath = smoothstep(0.34, 0.6, height);
  vec2 foot = ray.xz * spread;
  vec2 place = size * vec2(37.0, 91.0);
  vec2 at = foot * scale + skyTime * vec2(0.0016, 0.0006) + place;
  vec2 sway = sin(at.yx * vec2(2.1, 2.9));
  at += sway * 0.09;
  vec2 lean = foot * min(0.42, 1.25 / length(foot)) * scale;
  float present = smoothstep(0.05, 0.4, skyClouds);
  float cut = 1.4 - 0.7 * present + 0.07 * sin(at.x * 0.53 + 1.0) * sin(at.y * 0.47) + 0.05 * sway.x * sway.y;
  #ifdef LEAN_SKY
    vec4 mass = vec4(skyNoise(at), skyNoise(at + lean * 0.667), 0.0, 0.0);
    mass = vec4(mass.x, (mass.x + mass.y) * 0.5, mass.y, mass.y);
  #else
    vec4 mass = vec4(skyNoise(at), skyNoise(at + lean * 0.333), skyNoise(at + lean * 0.667), skyNoise(at + lean));
  #endif
  vec4 rises = vec4(0.0, 0.04, 0.13, 0.30);
  #ifndef LEAN_SKY
    rises *= 1.1 + sway.x * 0.45;
  #endif
  vec4 over = mass - cut - rises;
  float peak = max(max(over.x, over.y), max(over.z, over.w));
  float fade = min(height * 6.9 - 0.1, 1.0);
  vec4 cloud = vec4(0.0);
  if (peak > -0.08) {
    vec4 share = max(over + 0.2, 0.0);
    share *= share;
    float total = 1.0 / (share.x + share.y + share.z + share.w);
    float up = (share.y * 0.333 + share.z * 0.667 + share.w) * total;
    vec2 core = at + lean * up;
    vec2 grain = at + lean * up * (0.5 - 0.6 * height * height);
    #ifndef LEAN_SKY
      grain -= place;
    #endif
    float lump = skyNoise(grain * 2.1);
    vec2 finer = skyTurn * grain * 4.8;
    float knot = skyNoise(finer);
    float dome = smoothstep(0.1, 0.5, up);
    #ifdef LEAN_SKY
      float reach = min(peak + 0.45, 0.5);
      float fray = 0.09 + knot * 0.12;
      float puffed = dome;
    #else
      float curl = skyNoise(skyTurn * finer * 2.4);
      vec2 thread = skyTurn * finer * 5.7 + curl * 0.2;
      float wisp = skyNoise(thread);
      wisp += (skyNoise(skyTurn * thread * 2.3) - 0.5) * 0.6 * beneath;
      float fray = curl * 0.18 + wisp * 0.12;
      float puffed = max(dome, beneath * 0.65);
      float reach = min(peak + 0.45, 0.5) * mix(0.25, 1.0, max(dome, beneath));
    #endif
    float bulge = mix(lump, abs(lump * 2.0 - 1.0), puffed) * 0.44 + mix(knot, abs(knot * 2.0 - 1.0), puffed) * 0.28 + fray;
    float swell = bulge - 0.5;
    float body = peak * (1.0 + beneath * 0.6) + swell * reach;
    float alpha = smoothstep(0.0, mix(0.16 - dome * 0.115, 0.24, beneath), body);
    if (alpha > 0.0) {
      float roll = swell * 1.5;
      #ifndef LEAN_SKY
        float slope = dot(share, mass) * total - skyNoise(core + toward * 0.45);
        float side = skyNoise((grain + toward * 0.12) * 2.1);
        roll += (slope + lump - side) * 0.8;
      #endif
      float under = clamp(over.x * 4.5 + swell * 2.0, 0.0, 1.0) * (1.0 - up);
      float lit = clamp(0.595 + up * 0.36 + roll - under * 0.6, 0.0, 1.0);
      float deep = smoothstep(0.0, 0.4, body);
      lit = mix(lit, min(1.0 - deep * min(0.8 - roll * 0.5, 0.98), 1.0), beneath);
      lit *= 0.55 + 0.45 * lit;
      vec3 shade = vec3(dot(skyCloudColor, vec3(0.21, 0.72, 0.07)) * 0.21) + skyTop * clamp(0.325 - skySun.y * 0.425, 0.07, 0.24);
      vec3 tone = mix(shade, skyCloudColor * 0.74, lit);
      tone += halo * (1.4 - deep * 1.4);
      cloud = vec4(tone, alpha);
    }
  }
  #ifndef LEAN_SKY
    float patches = 0.1 + sin(foot.x * 0.93 + size * 9.0) * sin(foot.y * 0.81 + 2.0);
    if (patches > 0.0 && cloud.a < 0.9) {
      vec2 combed = skyTurn * (foot + 0.3 * sin(foot.yx * vec2(1.7, 1.3))) * vec2(1.0, 3.2) + skyTime * vec2(0.0004, 0.0008) + size * 53.0;
      float strand = skyNoise(combed);
      strand = strand * 0.6 + skyNoise(combed * vec2(2.3, 4.3) + strand * 2.6) * 0.4;
      float veil = smoothstep(0.44, 0.98, strand) * patches * 0.32 * present * max(1.0 - halo.r * 2.0, 0.0);
      float whole = cloud.a + veil * (1.0 - cloud.a);
      cloud.rgb = mix(skyCloudColor + halo * 0.5, cloud.rgb, cloud.a / max(whole, 1e-4));
      cloud.a = whole;
    }
  #endif
  cloud.rgb = mix(cloud.rgb, skyHorizon, low * 0.85);
  cloud.a *= fade;
  return cloud;
}
vec3 skySample(vec3 ray, float decor) {
  float height = max(ray.y, 0.0);
  float facing = max(dot(ray, skySun), 0.0);
  float rise = 1.0 - height;
  float low = rise * rise * rise * rise * rise;
  float sunLow = 1.0 - clamp(skySun.y * 2.4, 0.0, 1.0);
  float along = dot(normalize(ray.xz + vec2(1e-5)), normalize(skySun.xz + vec2(1e-5)));
  float away = (0.5 - 0.5 * along) * sunLow * (1.0 - skyMoon) * mix(${skyLook.antisolar.toFixed(2)}, 1.0, smoothstep(0.02, 0.2, height));
  along = max(along, 0.0);
  float narrow = sunLow * (1.0 - skyMoon) * (1.0 - skyVeil);
  low *= mix(1.0, rise * rise * rise, narrow);
  vec3 rim = mix(skyHorizon, skyTop, away * 0.6 * (1.0 + narrow));
  vec3 color = mix(skyTop, rim, low);
  color = mix(color, mix(skyTop, rim, 0.5), rise * rise * 0.3 * (1.0 - narrow));
  float band = along * along * along * exp(-height * 7.0) * sunLow;
  float close = facing * facing;
  close *= close;
  float near = pow(facing, 48.0);
  float shown = max(1.0 - smoothstep(0.0, 0.3, skyMoon), smoothstep(0.7, 1.0, skyMoon));
  vec3 halo = skySunColor * skySunGlow * (close * facing * mix(${skyLook.wideGlow.sun.toFixed(2)}, ${skyLook.wideGlow.moon.toFixed(2)}, skyMoon) + (near * 0.55 + pow(facing, 420.0) * 2.4) * shown * (1.0 - skyVeil) + band * 0.75);
  color += halo * (1.0 - skyMoon * 0.6);
  if (skyStars > 0.0) {
    float field = skyStarLayer(ray, 150.0, 0.985, 0.3) + skyStarLayer(ray, 70.0, 0.992, 0.2) * 1.6;
    vec3 tint = mix(vec3(1.0, 0.86, 0.72), vec3(0.78, 0.88, 1.0), skyHash3(floor(ray * 150.0) + 5.0));
    color += tint * field * skyStars * decor * smoothstep(0.02, 0.28, height) * (1.0 - near);
  }
  float cover = 0.0;
  if (decor > 0.0 && height > 0.015 && skyClouds > ${fairSky.from.toFixed(2)}) {
    vec4 cloud = skyClouds < ${fairSky.until.toFixed(2)} ? skyHeaps(ray, height, low, halo) : skyDeck(ray, height, close, low, halo);
    cover = cloud.a * decor;
    if (cover > 0.001) color = mix(color, cloud.rgb, cover * 0.94);
  }
  float reach = mix(${skyLook.sunReach.toFixed(5)}, ${skyLook.moonReach.toFixed(5)}, skyMoon);
  float disc = smoothstep(reach, reach + (1.0 - reach) * 0.45, facing) * step(0.0, ray.y) * (1.0 - cover * 0.92);
  disc *= 1.0 - skyVeil;
  if (disc > 0.0) {
    vec3 face = skySunColor * ${skyLook.sunDisc.toFixed(1)};
    if (skyMoon > 0.5) {
      vec3 across = normalize(cross(skySun, vec3(0.0, 1.0, 0.0)));
      vec3 upward = cross(across, skySun);
      vec2 spot = vec2(dot(ray, across), dot(ray, upward)) / ${skyLook.moonSize.toFixed(4)};
      float limb = sqrt(max(1.0 - dot(spot, spot), 0.0));
      float seas = skyNoise(spot * 2.1 + 7.3) * 0.6 + skyNoise(spot * 4.7 + 2.1) * 0.4;
      face = skySunColor * ${skyLook.moonLevel.toFixed(2)} * (0.5 + 0.5 * limb) * mix(1.0, 0.5, smoothstep(0.46, 0.66, seas));
    }
    color = mix(color, face, disc * shown);
  }
  color = mix(color, skyHorizon, skyHaze * mix(1.0 - smoothstep(0.25, 0.9, height), 1.0, skyShroud));
  return color;
}
vec3 skyColor(vec3 ray) {
  return skySample(ray, 1.0);
}`

export class ScenicSky extends THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  constructor(lean = false) {
    super(
      new THREE.SphereGeometry(2800, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        defines: lean ? { LEAN_SKY: 1 } : {},
        uniforms: { ...skyUniforms, solid: { value: 1 } },
        vertexShader: `
varying vec3 direction;
void main() {
  direction = position;
  gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
}`,
        fragmentShader: `

varying vec3 direction;
uniform float solid;
${skyChunk}
void main() {
  gl_FragColor = vec4(min(skyColor(normalize(direction)), vec3(64.0)), solid);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      }),
    )
    this.frustumCulled = false
  }

  setAppearance(profile: AtmosphereProfile) {
    undevelop(skyUniforms.skyTop.value.set(profile.sky), profile.exposure)
    undevelop(skyUniforms.skyHorizon.value.set(profile.horizon), profile.exposure)
    undevelop(skyUniforms.skyCloudColor.value.set(profile.cloudColor), profile.exposure)
    skyUniforms.skyClouds.value = profile.clouds
    skyUniforms.skySun.value.copy(sunDirection(profile.sunHeight))
    skyUniforms.skySunColor.value.set(profile.sun)
    skyUniforms.skySunGlow.value = profile.sunGlow
    skyUniforms.skyStars.value = profile.stars
    skyUniforms.skyMoon.value = profile.moon
    skyUniforms.skyHaze.value = Math.max(0, Math.min(1, (profile.fog - 0.0032) / 0.0048))
    skyUniforms.skyVeil.value = profile.veil
    skyUniforms.skyShroud.value = profile.shroud
    skyUniforms.skyBreaks.value =
      profile.downpour > 0.5
        ? skyBreakShare.storm
        : profile.wet || profile.snow
          ? skyBreakShare.rain
          : profile.clouds < fairSky.until
            ? skyBreakShare.overcast + heapSize(profile)
            : skyBreakShare.overcast
  }
}
