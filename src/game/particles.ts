import * as THREE from 'three'
import { fieldNoiseLayout } from './field-noise'
import { liveSpans } from './live-spans'
import { pinToWorld } from './origin'

export const particleKind = {
  smoke: 0,
  dust: 1,
  mist: 2,
  drop: 3,
  spark: 4,
  vapour: 5,
  stone: 6,
} as const

export const sprayNear = [1.5, 4.5] as const
export type ParticleKind = (typeof particleKind)[keyof typeof particleKind]
export type EffectsLevel = 'ultra' | 'high' | 'off'

export const particleBudget: Record<EffectsLevel, { capacity: number; rate: number }> = {
  ultra: { capacity: 4096, rate: 1 },
  high: { capacity: 1536, rate: 0.45 },
  off: { capacity: 0, rate: 0 },
}

export const particleSoftness = 1

export const dustLook = {
  shade: 0.4,
  rim: 0.9,
  focus: 3.2,
  dome: 1.35,
  hollow: 1.6,
  settle: 0.5,
  skirt: [0.15, 1.2],
  roll: 6.2832,
  crowd: [0.8, 5, 1.5],
  faint: 0.02,
} as const

const stride = 16
const vertexShader = `
#include <fog_pars_vertex>
attribute vec4 start;
attribute vec4 motion;
attribute vec4 tone;
attribute vec4 shape;
uniform float time;
uniform vec3 wind;
uniform vec3 sunDirection;
uniform vec3 lampOrigin;
uniform vec3 lampAim;
uniform float lampLevel;
uniform vec3 tailOrigin;
uniform vec3 tailAcross;
uniform float tailLevel;
uniform vec3 drift;
uniform float pixel;
uniform float dustSettle;
uniform vec3 dustCrowd;
uniform float dustFaint;
varying vec4 puffTone;
varying vec4 puffShape;
varying vec3 puffLamp;
varying vec3 puffSun;
varying vec3 puffView;
varying vec3 puffWorld;
varying vec2 puffRest;
varying float puffSmear;
varying vec3 puffDepth;
float dustRoom(float reach, float turn) {
  float gate = dustCrowd.x + turn * (dustCrowd.y - dustCrowd.x) * 0.75;
  float open = smoothstep(gate, gate + (dustCrowd.y - dustCrowd.x) * 0.25, reach);
  return open * mix(dustCrowd.z, 1.0, smoothstep(dustCrowd.x, dustCrowd.y, reach));
}
float dustSeen(float strength) {
  return strength * smoothstep(dustFaint, dustFaint * 3.0, strength);
}
void main() {
  float age = time - start.w;
  float spent = age / motion.w;
  if (age < 0.0 || spent >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float kind = floor(shape.z);
  bool vapour = kind == ${particleKind.vapour.toFixed(1)};
  if (vapour) kind = ${particleKind.mist.toFixed(1)};
  bool stone = kind == ${particleKind.stone.toFixed(1)};
  if (stone) kind = ${particleKind.drop.toFixed(1)};
  float seed = fract(shape.z);
  bool streak = kind > 2.5;
  float drag = kind < 0.5 ? 1.4 : kind < 1.5 ? 1.3 : kind < 2.5 ? 4.5 : kind < 3.5 ? 0.9 : 0.35;
  if (vapour) drag = 1.85;
  vec3 settle = streak ? vec3(0.0) : wind;
  float carried = (1.0 - exp(-drag * age)) / drag;
  vec3 place = start.xyz + settle * age + (motion.xyz - settle) * carried;
  vec3 velocity = settle + (motion.xyz - settle) * exp(-drag * age);
  float ground = start.y - shape.w;
  float fade = 1.0;
  if (streak) {
    float rise = motion.y;
    float drop = shape.w;
    float landing = (rise + sqrt(rise * rise + 19.62 * drop)) / 9.81;
    if (age < landing) {
      place.y = start.y + rise * age - 4.905 * age * age;
      velocity.y = rise - 9.81 * age;
    } else if (kind > 3.5 || stone) {
      float bounce = (9.81 * landing - rise) * 0.32;
      float after = age - landing;
      place.y = ground + max(0.0, bounce * after - 4.905 * after * after);
      velocity.y = bounce - 9.81 * after;
      velocity.xz *= 0.55;
      float hop = max(0.02, bounce / 4.905);
      fade = 1.0 - smoothstep(hop * 0.5, hop, after);
    } else {
      place.y = ground;
      fade = 0.0;
    }
  } else {
    float lift = vapour ? 0.16 : kind < 0.5 ? 0.7 : kind < 1.5 ? dustSettle * (1.0 - 1.25 * spent) : 0.35;
    place.y += lift * age;
  }
  vec4 centre = modelViewMatrix * vec4(place, 1.0);
  vec2 corner = position.xy;
  vec2 offset;
  float radius;
  float fine = 1.0;
  puffSmear = 0.0;
  vec2 aim = vec2(0.0, 1.0);
  float pace = 0.0;
  bool wisp = kind > 0.5 && kind < 1.5 && shape.w < 0.16;
  if (kind > 1.5 && kind < 3.5) {
    vec3 sight = normalize(centre.xyz);
    vec3 swept = (viewMatrix * vec4(velocity - drift, 0.0)).xyz;
    swept -= sight * dot(swept, sight);
    pace = length(swept.xy);
    aim = swept.xy / max(pace, 0.0001);
  }
  if (kind > 3.5) {
    vec2 flow = (viewMatrix * vec4(velocity - drift, 0.0)).xy;
    pace = length(flow);
    aim = flow / max(pace, 0.0001);
    float girth = max(shape.x, -centre.z * pixel * 0.9);
    float reach = clamp(pace / 60.0, girth * 3.0, 0.7);
    fine = shape.x / girth;
    offset = aim * (corner.y * reach) + vec2(aim.y, -aim.x) * (corner.x * girth);
    radius = reach;
  } else if (streak) {
    float girth = max(shape.x, -centre.z * pixel * 0.75);
    float reach = stone ? clamp(pace * 0.003, girth, girth * 2.2) : clamp(pace * 0.011, girth, 0.2);
    fine = shape.x / girth;
    offset = aim * (corner.y * reach) + vec2(aim.y, -aim.x) * (corner.x * girth);
    radius = reach;
  } else {
    float swell = kind < 0.5 ? sqrt(spent) : kind < 1.5 ? 1.0 - exp(-age * 1.6) + age * 0.16 : 1.0 - exp(-age * 2.2);
    radius = shape.x * (0.45 + shape.y * swell);
    if (vapour) {
      float turn = seed * 6.2832 + age * (seed - 0.5) * 2.2;
      float c = cos(turn);
      float s = sin(turn);
      offset = mat2(c, s, -s, c) * corner * radius;
      fine = 1.0 / (1.0 + age * 1.6);
    } else if (kind > 1.5) {
      float smear = min(pace * 0.03 * exp(-age * 4.0), radius * 6.0);
      offset = aim * (corner.y * (radius + smear)) + vec2(aim.y, -aim.x) * (corner.x * radius);
      puffSmear = smear / (radius + smear);
      fine = pow(1.0 - puffSmear, 0.35) * pow(shape.x * 0.45 / radius, 1.1);
    } else {
      puffSmear = spent;
      float turn = seed * 6.2832 + age * (seed - 0.5) * 1.4;
      float c = cos(turn);
      float s = sin(turn);
      offset = mat2(c, s, -s, c) * corner * radius;
    }
  }
  vec4 mvPosition = centre;
  mvPosition.xy += offset;
  gl_Position = projectionMatrix * mvPosition;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  puffWorld = place + right * offset.x + up * offset.y;
  puffRest = vec2(ground, max(0.7, radius));
  if (wisp) {
    vec2 run = motion.xz / max(length(motion.xz), 0.0001);
    vec3 along = vec3(run.x, 0.0, run.y);
    vec3 across = vec3(-run.y, 0.0, run.x);
    puffWorld = vec3(place.x, ground + 0.1, place.z) + along * (corner.y * radius * 3.0) + across * (corner.x * radius * 0.8);
    centre = modelViewMatrix * vec4(puffWorld, 1.0);
    gl_Position = projectionMatrix * centre;
    puffRest = vec2(ground - 10.0, 0.12);
    puffSmear = 0.0;
  }
  puffDepth = vec3(wisp ? -centre.z : -mvPosition.z, projectionMatrix[3][2], projectionMatrix[2][2]);
  float bloom = kind < 1.5
    ? (kind < 0.5 ? smoothstep(0.0, 0.05, spent) : smoothstep(0.0, 0.07, age)) * pow(1.0 - spent, 1.5)
    : kind < 2.5
      ? smoothstep(0.0, 0.03, spent) * pow(1.0 - spent, 1.2)
      : stone ? 1.0 - smoothstep(0.7, 1.0, spent)
      : kind < 3.5 ? (1.0 - spent) * (1.0 - spent) : (1.0 - spent);
  float near = stone ? smoothstep(1.6, 3.6, -centre.z) : streak ? 1.0 : kind > 1.5 ? smoothstep(0.6, 3.2, -centre.z) : smoothstep(0.4, 3.0, -centre.z - radius * 0.3);
  if (vapour) near = smoothstep(0.22, 1.1, -centre.z - radius);
  if (kind > 0.5 && kind < 1.5 && !wisp) near *= dustRoom(-centre.z / radius, fract(seed * 13.17));
  float mottle = kind > 0.5 && kind < 1.5 ? 0.88 + 0.22 * fract(seed * 7.31) : 1.0;
  puffTone = vec4(tone.rgb * mottle, tone.a * bloom * fade * near * fine);
  if (kind > 0.5 && kind < 1.5 && !wisp) puffTone.a = dustSeen(puffTone.a);
  if (puffTone.a < 0.003) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  puffShape = vec4(corner, vapour ? ${particleKind.vapour.toFixed(1)} : stone ? ${particleKind.stone.toFixed(1)} : kind, seed + age * 0.05);
  vec3 fromLamp = place - lampOrigin;
  float lampReach = length(fromLamp);
  float beam = smoothstep(0.8, 0.96, dot(fromLamp / max(lampReach, 0.001), lampAim));
  vec3 fromTail = place - tailOrigin;
  fromTail -= tailAcross * clamp(dot(fromTail, tailAcross) / max(dot(tailAcross, tailAcross), 0.0001), -1.0, 1.0);
  float tailReach = dot(fromTail, fromTail);
  float tailShine = kind > 1.5 && kind < 3.5 ? 0.55 / (1.0 + tailReach * 1.2) : 0.3 / (1.0 + tailReach * tailReach * 4.0);
  puffLamp = vec3(1.0, 0.92, 0.8) * lampLevel * beam / (1.0 + lampReach * lampReach * 0.012)
    + vec3(1.0, 0.07, 0.03) * tailLevel * tailShine;
  puffSun = normalize((viewMatrix * vec4(sunDirection, 0.0)).xyz);
  puffView = normalize(centre.xyz);
  #include <fog_vertex>
}`

const fragmentShader = `
#include <fog_pars_fragment>
uniform sampler2D noiseMap;
uniform vec3 sunColor;
uniform vec3 skyColor;
uniform vec3 groundColor;
uniform vec3 hazeColor;
uniform vec3 carOrigin;
uniform vec3 carAxis;
uniform vec2 carSize;
uniform sampler2D softDepth;
uniform vec2 softSize;
uniform float softRange;
uniform vec4 dustLight;
uniform float dustHollow;
varying vec4 puffTone;
varying vec4 puffShape;
varying vec3 puffLamp;
varying vec3 puffSun;
varying vec3 puffView;
varying vec3 puffWorld;
varying vec2 puffRest;
varying float puffSmear;
varying vec3 puffDepth;
float dustSun(float facing, float toward, float thin, float hollow) {
  float side = smoothstep(-0.65, 0.85, facing - hollow);
  float body = mix(dustLight.x, 1.0, side);
  float rim = pow(max(toward, 0.0), dustLight.z) * dustLight.y * (0.12 + thin * thin);
  return mix(body, 1.0, thin * 0.35) + rim;
}
vec2 dustEase(vec2 uv) {
  vec2 cell = uv * ${fieldNoiseLayout.size.toFixed(1)} - 0.5;
  vec2 part = fract(cell);
  return (floor(cell) + part * part * (3.0 - 2.0 * part) + 0.5) / ${fieldNoiseLayout.size.toFixed(1)};
}
void main() {
  vec2 corner = puffShape.xy;
  float kind = puffShape.z;
  bool vapour = kind == ${particleKind.vapour.toFixed(1)};
  if (vapour) kind = ${particleKind.mist.toFixed(1)};
  bool stone = kind == ${particleKind.stone.toFixed(1)};
  if (stone) kind = ${particleKind.drop.toFixed(1)};
  vec3 color;
  float alpha;
  float glow = 0.0;
  if (kind > 2.5) {
    float across = exp(-corner.x * corner.x * 3.5);
    float along = 1.0 - smoothstep(0.35, 1.0, abs(corner.y));
    alpha = puffTone.a * across * along;
    if (kind > 3.5) {
      float head = smoothstep(-1.0, 0.8, corner.y);
      alpha = puffTone.a * across * head * (1.0 - smoothstep(0.75, 1.0, corner.y));
      color = puffTone.rgb * mix(vec3(0.7, 0.32, 0.12), vec3(1.0, 0.9, 0.75), head * head);
      glow = 1.0;
    } else if (stone) {
      float round = 1.0 - smoothstep(0.55, 1.0, dot(corner, corner));
      vec3 face = normalize(vec3(corner, 0.8));
      alpha = puffTone.a * round;
      color = puffTone.rgb * (sunColor * max(0.12, dot(face, puffSun)) + mix(groundColor, skyColor, face.y * 0.5 + 0.5) + puffLamp * 0.6);
    } else {
      color = puffTone.rgb * (hazeColor * 1.7 + puffLamp * 0.6);
      alpha *= 0.85;
    }
  } else {
    float spread = dot(corner, corner);
    if (spread > 1.0) discard;
    bool dusty = kind > 0.5 && kind < 1.5;
    mat2 roll = mat2(1.0);
    if (dusty) {
      float turn = puffShape.w * ${dustLook.roll.toFixed(2)};
      roll = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
    }
    vec2 swirl = roll * corner * 0.025 + vec2(puffShape.w * 1.7, puffShape.w * 0.9);
    float grain = texture2D(noiseMap, kind > 1.5 && !vapour ? vec2(corner.x * 0.11, corner.y * 0.012) + swirl.yx * 3.0 : swirl * 2.7 + 0.31).r;
    float cloud = texture2D(noiseMap, dusty ? dustEase(swirl) : swirl).r;
    float billow = cloud * 0.62 + grain * 0.38;
    float body = (1.0 - spread) * (0.2 + billow * 1.6);
    float dense = kind > 1.5
      ? (1.0 - spread) * (1.0 - spread) * mix(0.5 + billow, 0.35 + grain * grain * 1.9, puffSmear)
      : smoothstep(0.12 + 0.2 * puffSmear * step(0.5, kind), 0.85 + 0.3 * puffSmear * step(0.5, kind), body);
    if (vapour) dense *= smoothstep(0.13, 0.68, billow);
    float rest = puffWorld.y - puffRest.x;
    float settled = softRange > 0.0
      ? smoothstep(-0.1, dusty ? 0.1 + puffRest.y * mix(${dustLook.skirt[1].toFixed(2)}, ${dustLook.skirt[0].toFixed(2)}, cloud) : 0.3, rest)
      : smoothstep(0.15 + 0.3 * fract(puffShape.w * 7.31), puffRest.y * (0.9 + 0.6 * fract(puffShape.w * 3.17)), rest);
    alpha = puffTone.a * dense * settled;
    if (kind > 1.5 && !vapour) alpha *= smoothstep(${sprayNear[0].toFixed(1)}, ${sprayNear[1].toFixed(1)}, length(puffWorld - cameraPosition));
    if (kind < 1.5 && puffWorld.y - puffRest.x < 5.0) {
      vec3 fromCar = puffWorld - carOrigin;
      float beside = length(fromCar - carAxis * clamp(dot(fromCar, carAxis), -carSize.x, carSize.x));
      alpha *= smoothstep(carSize.y * 0.75, carSize.y * 0.75 + 0.6, beside);
      if (kind > 0.5) {
        vec3 fromEye = puffWorld - cameraPosition;
        float gap = length(fromEye);
        vec3 ray = fromEye / max(gap, 0.0001);
        float depth = dot(carOrigin - cameraPosition, ray);
        vec3 behind = cameraPosition + ray * depth - carOrigin;
        float hidden = length(behind - carAxis * clamp(dot(behind, carAxis), -carSize.x, carSize.x));
        float front = smoothstep(0.3, 1.2, depth - gap);
        alpha *= 1.0 - 0.85 * front * (1.0 - smoothstep(carSize.y * 0.45, carSize.y * 1.45, hidden));
      }
    }
    if (alpha < 0.003) discard;
    vec3 normal = normalize(vec3(corner + (billow - 0.5) * 0.7, sqrt(1.0 - spread) + 0.15));
    float facing = dot(normal, puffSun);
    float sunlit = clamp(facing * 0.6 + 0.4, 0.0, 1.0) * (0.55 + 0.45 * billow);
    float shaded = 0.6 + 0.4 * sunlit;
    float scatter = pow(max(0.0, dot(puffView, puffSun)), 5.0) * (kind < 0.5 ? 0.9 : 0.5);
    vec3 dome = mix(groundColor, skyColor, normal.y * 0.5 + 0.5);
    vec3 lit = kind > 1.5
      ? hazeColor * (0.85 + 0.4 * sunlit) + sunColor * scatter
      : sunColor * (shaded + scatter) + dome * 1.8;
    if (dusty) {
      float beyond = texture2D(noiseMap, dustEase(swirl + roll * puffSun.xy * 0.006)).r;
      float hollow = clamp((beyond - cloud) * dustHollow, -0.35, 0.6);
      float thin = clamp(1.0 - dense * puffTone.a * 1.6, 0.0, 1.0) * smoothstep(0.05, 0.95, billow);
      dome = mix(dome, vec3(dot(dome, vec3(0.333))), 0.6) * dustLight.w * (0.8 + 0.35 * normal.y);
      float buried = mix(0.74, 1.0, smoothstep(0.0, 1.8, rest));
      lit = (sunColor * dustSun(facing, dot(puffView, puffSun), thin, hollow) + dome) * buried;
    }
    color = puffTone.rgb * (lit + puffLamp * (0.6 + 0.4 * billow));
  }
  if (softRange > 0.0 && kind < 3.5 && puffWorld.y - puffRest.x < 5.0) {
    float sceneDepth = texture2D(softDepth, gl_FragCoord.xy / softSize).x * 2.0 - 1.0;
    float sceneReach = puffDepth.y / (sceneDepth + puffDepth.z);
    float softness = softRange * (kind > 2.5 ? 0.12 : kind > 1.5 ? 0.35 : kind > 0.5 ? 0.6 * clamp(puffRest.y, 1.0, 1.8) : 0.6);
    alpha *= clamp((sceneReach - puffDepth.x) / softness, 0.0, 1.0);
  }
  if (alpha < 0.003) discard;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float haze = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float haze = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    color = mix(color, fogColor * (1.0 - glow), haze);
  #endif
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha * (1.0 - glow));
}`

export function readableDepth(
  renderer: THREE.WebGLRenderer,
  target: THREE.WebGLRenderTarget | null | undefined,
) {
  return target?.depthTexture &&
    target.samples > 0 &&
    !renderer.extensions.has('WEBGL_multisampled_render_to_texture')
    ? target.depthTexture
    : null
}

export class Particles {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  level: EffectsLevel = 'off'
  capacity = 0
  rate = 0
  private data: Float32Array
  private buffer: THREE.InstancedInterleavedBuffer
  private cursor = 0
  private first = -1
  private last = -1
  private wrapped = false
  private emitted = 0
  private cleared = true
  private uniforms: Record<string, THREE.IUniform>

  constructor(noise: THREE.IUniform) {
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3),
    )
    geometry.setIndex([0, 1, 2, 1, 3, 2])
    this.data = new Float32Array(particleBudget.ultra.capacity * stride)
    for (let slot = 0; slot < particleBudget.ultra.capacity; slot++)
      this.data[slot * stride + 3] = -1e5
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, stride, 1)
    this.buffer.setUsage(THREE.DynamicDrawUsage)
    this.buffer.onUpload(() => {
      this.cleared = false
    })
    for (const [index, name] of ['start', 'motion', 'tone', 'shape'].entries())
      geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, index * 4))
    geometry.instanceCount = 0
    this.uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog ?? {},
      {
        time: { value: 0 },
        wind: { value: new THREE.Vector3() },
        sunDirection: { value: new THREE.Vector3(0, 1, 0) },
        sunColor: { value: new THREE.Color() },
        skyColor: { value: new THREE.Color() },
        groundColor: { value: new THREE.Color() },
        hazeColor: { value: new THREE.Color() },
        lampOrigin: { value: new THREE.Vector3() },
        lampAim: { value: new THREE.Vector3(0, 0, -1) },
        lampLevel: { value: 0 },
        tailOrigin: { value: new THREE.Vector3() },
        tailAcross: { value: new THREE.Vector3() },
        tailLevel: { value: 0 },
        drift: { value: new THREE.Vector3() },
        pixel: { value: 0.001 },
        carOrigin: { value: new THREE.Vector3(0, -1000, 0) },
        carAxis: { value: new THREE.Vector3(0, 0, -1) },
        carSize: { value: new THREE.Vector2(2.2, 1.05) },
        softSize: { value: new THREE.Vector2(1, 1) },
        softRange: { value: 0 },
        dustLight: {
          value: new THREE.Vector4(dustLook.shade, dustLook.rim, dustLook.focus, dustLook.dome),
        },
        dustHollow: { value: dustLook.hollow },
        dustSettle: { value: dustLook.settle },
        dustCrowd: { value: new THREE.Vector3(...dustLook.crowd) },
        dustFaint: { value: dustLook.faint },
      },
    ])
    this.uniforms.noiseMap = noise
    this.uniforms.softDepth = { value: null }
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneMinusDstAlphaFactor,
      blendDstAlpha: THREE.OneFactor,
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
    })
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    this.mesh.visible = false
    pinToWorld(this.mesh)
  }

  rebase(shift: number) {
    const data = this.data
    for (let at = 2; at < data.length; at += stride) data[at] = (data[at] ?? 0) + shift
    this.buffer.clearUpdateRanges()
    const time = Number(this.uniforms.time?.value ?? 0)
    const pending = (slot: number) =>
      this.first >= 0 && (this.wrapped || (slot >= this.first && slot <= this.last))
    const alive = (slot: number) => {
      const at = slot * stride
      return (data[at + 3] as number) + (data[at + 7] as number) > time || pending(slot)
    }
    const spans = liveSpans(this.capacity, alive)
    if (!this.cleared)
      for (const [slot, count] of spans) this.buffer.addUpdateRange(slot * stride, count * stride)
    if (this.cleared || spans.length) this.buffer.needsUpdate = true
    this.emitted = 0
    this.first = this.last = -1
    this.wrapped = false
  }

  get light() {
    return this.uniforms as {
      wind: { value: THREE.Vector3 }
      sunDirection: { value: THREE.Vector3 }
      sunColor: { value: THREE.Color }
      skyColor: { value: THREE.Color }
      groundColor: { value: THREE.Color }
      hazeColor: { value: THREE.Color }
      lampOrigin: { value: THREE.Vector3 }
      lampAim: { value: THREE.Vector3 }
      lampLevel: { value: number }
      tailOrigin: { value: THREE.Vector3 }
      tailAcross: { value: THREE.Vector3 }
      tailLevel: { value: number }
      drift: { value: THREE.Vector3 }
      pixel: { value: number }
      carOrigin: { value: THREE.Vector3 }
      carAxis: { value: THREE.Vector3 }
      carSize: { value: THREE.Vector2 }
    }
  }

  soften(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null | undefined) {
    const depth = readableDepth(renderer, target)
    const { softDepth, softSize, softRange } = this.uniforms
    if (!softDepth || !softSize || !softRange) return
    softDepth.value = depth
    softRange.value = depth ? particleSoftness : 0
    if (depth) softSize.value.set(Math.max(1, target?.width ?? 1), Math.max(1, target?.height ?? 1))
  }

  setLevel(level: EffectsLevel) {
    if (level === this.level) return
    this.level = level
    const budget = particleBudget[level]
    this.capacity = budget.capacity
    this.rate = budget.rate
    this.mesh.geometry.instanceCount = budget.capacity
    this.mesh.visible = budget.capacity > 0
    this.clear()
  }

  emit(
    kind: ParticleKind,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    growth: number,
    floor: number,
    color: THREE.Color,
    opacity: number,
    time: number,
  ) {
    if (!this.capacity) return -1
    const slot = this.cursor
    this.cursor = (slot + 1) % this.capacity
    if (this.cursor === 0) this.wrapped = true
    const data = this.data
    const at = slot * stride
    data[at] = x
    data[at + 1] = y
    data[at + 2] = z
    data[at + 3] = time
    data[at + 4] = vx
    data[at + 5] = vy
    data[at + 6] = vz
    data[at + 7] = life
    data[at + 8] = color.r
    data[at + 9] = color.g
    data[at + 10] = color.b
    data[at + 11] = opacity
    data[at + 12] = size
    data[at + 13] = growth
    data[at + 14] = kind + Math.random() * 0.98
    data[at + 15] = floor
    if (this.first < 0) this.first = slot
    this.last = slot
    this.emitted++
    return slot
  }

  update(time: number) {
    const clock = this.uniforms.time
    if (clock) clock.value = time
    if (this.first < 0) return
    const buffer = this.buffer
    buffer.clearUpdateRanges()
    if (this.cleared) buffer.clearUpdateRanges()
    else if (this.emitted >= this.capacity) buffer.addUpdateRange(0, this.capacity * stride)
    else if (this.last < this.first) {
      buffer.addUpdateRange(this.first * stride, (this.capacity - this.first) * stride)
      buffer.addUpdateRange(0, (this.last + 1) * stride)
    } else buffer.addUpdateRange(this.first * stride, (this.last - this.first + 1) * stride)
    buffer.needsUpdate = true
    this.first = this.last = -1
    this.wrapped = false
    this.emitted = 0
  }

  clear() {
    for (let slot = 0; slot < particleBudget.ultra.capacity; slot++)
      this.data[slot * stride + 3] = -1e5
    this.cursor = 0
    this.first = -1
    this.wrapped = false
    this.emitted = 0
    this.cleared = true
    this.buffer.clearUpdateRanges()
    this.buffer.needsUpdate = true
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
