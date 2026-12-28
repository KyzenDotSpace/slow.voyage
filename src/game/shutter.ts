import * as THREE from 'three'
import type { Suspension } from './suspension'

export const shutterLook = {
  angle: 0.5,
  spacing: 2,
  fewest: 4,
  most: 24,
  bodyTaps: 5,
  bodyReach: 0.15,
  bodyLongest: 0.08,
  bodyStill: 0.3,
  nearer: 0.8,
  farther: 1.75,
  slack: 0.5,
  beside: 2,
  ceiling: 1000,
  ground: 0.11,
  margin: { side: 0.35, end: 0.42 },
  rim: [0.18, 0.58],
  centre: 0.3,
  boost: 0.42,
  fast: [16, 58],
} as const

export function speedSmear(speed: number, rush: number) {
  if (rush <= 0) return 0
  const [from, to] = shutterLook.fast
  const amount = Math.min(1, Math.max(0, (Math.abs(speed) - from) / (to - from)))
  return amount * amount * (3 - 2 * amount)
}

export function smearGain(rim: number, edge: number) {
  const keep = 1 + (shutterLook.centre - 1) * edge
  const reach = 1 + shutterLook.boost * edge
  return keep + (reach - keep) * rim
}

export function bodySmear(edge: number) {
  return Math.min(1, Math.max(0, 1 - edge / shutterLook.bodyStill))
}

export function shutterTaps(pixels: number) {
  const { spacing, fewest, most } = shutterLook
  return Math.min(most, Math.max(fewest, Math.ceil(pixels / spacing)))
}

export class Shutter {
  private previous = new THREE.Matrix4()
  private eye = new THREE.Vector3()
  private live = false
  previousClip = new THREE.Matrix4()
  subjectFrame = new THREE.Matrix4()
  subjectClip = new THREE.Matrix4()
  bounds = new THREE.Vector3()
  wheelFrame = new THREE.Matrix4()
  hubData = new THREE.Matrix4()
  spin = new THREE.Vector4()
  private subject = new THREE.Matrix4()
  private body = new THREE.Matrix4()
  private lastBody = new THREE.Matrix4()
  private carry = new THREE.Matrix4()
  private size = new THREE.Vector3(1, 1, 1)
  private centre = new THREE.Vector3()

  track(
    car: THREE.Group,
    offset: number,
    width: number,
    front: number,
    rear: number,
    height: number,
    suspension: Suspension,
  ) {
    this.centre.copy(car.position)
    this.centre.z += offset
    this.body.compose(this.centre, car.quaternion, this.size)
    this.subject.copy(this.body).invert()
    const { side, end } = shutterLook.margin
    this.bounds.set(width + side, height, Math.max(front, rear) + end)
    this.spin.setScalar(0)
    const wheels = suspension.wheels
    for (let index = 0; index < wheels.length; index++) {
      const wheel = wheels[index] as Suspension['wheels'][number]
      const r = suspension.dimensions(wheel.front)?.radius ?? suspension.metrics.wheelRadius
      const data = this.hubData.elements
      data[index * 4] = wheel.localX
      data[index * 4 + 1] = r + wheel.offset
      data[index * 4 + 2] = -wheel.localS
      data[index * 4 + 3] = r
      if (!wheel.locked)
        this.spin.setComponent(
          index,
          THREE.MathUtils.clamp(((wheel.rollingSpeed + wheel.spin) * 0.009) / r, -0.85, 0.85),
        )
    }
  }

  rebase(shift: number) {
    this.eye.z += shift
    this.lastBody.elements[14] += shift
    this.previous.multiply(this.carry.makeTranslation(0, 0, -shift))
  }

  sample(camera: THREE.PerspectiveCamera, strength: number) {
    const exposed = this.live && camera.position.distanceToSquared(this.eye) < 36
    this.previousClip.multiplyMatrices(this.previous, camera.matrixWorld)
    this.subjectFrame.multiplyMatrices(this.subject, camera.matrixWorld)
    this.wheelFrame.copy(this.subjectFrame).invert().premultiply(camera.projectionMatrix)
    this.subjectClip.multiplyMatrices(this.previous, this.lastBody).multiply(this.subjectFrame)
    this.lastBody.copy(this.body)
    this.previous.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.eye.copy(camera.position)
    this.live = strength > 0
    return exposed ? Math.min(strength, shutterLook.angle) : 0
  }
}

export const shutterUniforms = `
uniform mat4 previousClip;
uniform mat4 subjectFrame;
uniform mat4 subjectClip;
uniform mat4 wheelFrame;
uniform mat4 hubData;
uniform vec4 spin;
uniform vec3 subjectBounds;
uniform float rushEdge;`

export function expose(texture: string, uv: string, depth: string, seat?: string) {
  const {
    spacing,
    fewest,
    most,
    bodyTaps,
    bodyReach,
    bodyLongest,
    bodyStill,
    nearer,
    farther,
    slack,
    beside,
    ceiling,
    ground,
    rim,
    centre,
    boost,
  } = shutterLook
  const depthAt = (spot: string) =>
    texture === 'source' ? `texture2D(depth, ${spot}).x` : `readDepth(${spot})`
  const clear = (name: string, spot: string, height: string) => `probe = ${depthAt(spot)} - 1.0;
            ${name} = probe >= gate && probe <= brim && probe * fall + ${height} <= 0.0;`
  const point = seat
    ? `vec4 point = vec4(${seat}, 1.0);`
    : `vec4 point = unprojection * vec4(${uv} * 2.0 - 1.0, ${depth} * 2.0 - 1.0, 1.0);
    point /= point.w;`
  return `
  if (rush > 0.002 && ${depth} < 1.0) {
    ${point}
    vec3 local = mat3(subjectFrame) * point.xyz + subjectFrame[3].xyz;
    vec3 beyond = abs(local) - subjectBounds;
    float aside = max(max(beyond.x,beyond.y),beyond.z);
    float outside = smoothstep(-0.12,0.08,aside);
    float pavement = 1.0 - smoothstep(0.018,${ground.toFixed(2)},local.y);
    float moving = max(pavement,outside);
    vec3 last = mat3(previousClip[0].xyw, previousClip[1].xyw, previousClip[2].xyw) * point.xyz + previousClip[3].xyw;
    if (last.z > 0.0 && moving > 0.01) {
      vec2 flow = (last.xy/last.z * 0.5 + 0.5 - ${uv}) * rush;
      float travel = length(flow);
      if (travel > 0.00055) {
        float rim = smoothstep(${rim[0].toFixed(2)}, ${rim[1].toFixed(2)}, length((${uv} - 0.5) * vec2(aspect, 1.0)));
        float gain = mix(mix(1.0, ${centre.toFixed(2)}, rushEdge), 1.0 + ${boost.toFixed(2)} * rushEdge, rim);
        vec2 smear = flow * (min(gain, rushReach * max(gain, 1.0) / travel) * moving);
        float pixels = length(smear * vec2(textureSize(${texture}, 0)));
        int count = int(clamp(ceil(pixels / ${spacing.toFixed(1)}), ${fewest.toFixed(1)}, ${most.toFixed(1)}));
        vec2 stride = smear / float(count);
        float base = grain(gl_FragCoord.xy) - float(count) * 0.5;
        vec2 slope = vec2(unprojection[2].w, unprojection[3].w);
        float brink = slope.x + slope.y;
        vec2 edge = vec2(-brink, 1.0) * (0.5 / slope.x);
        float reach = -point.z * ${nearer.toFixed(2)} - ${slack.toFixed(2)};
        float gate = reach > 0.0 ? edge.y / reach + edge.x : -1.0;
        float brim = edge.y / (${slack.toFixed(2)} - point.z * ${farther.toFixed(2)}) + edge.x;
        float overhead = aside < ${beside.toFixed(1)} ? local.y + ${ground.toFixed(2)} : ${ceiling.toFixed(1)};
        vec3 rise = vec3(subjectFrame[0].y, subjectFrame[1].y, subjectFrame[2].y);
        vec2 across = 2.0 * rise.xy * vec2(unprojection[0].x, unprojection[1].y);
        float level = dot(rise.xy, unprojection[3].xy) - rise.z - 0.5 * (across.x + across.y);
        float under = subjectFrame[3].y - overhead;
        float fall = under * (2.0 * slope.x);
        float climb = dot(across, stride);
        vec2 spot = ${uv} + stride * base;
        float lift = dot(across, spot) + (level + under * brink);
        vec2 leap = stride * 2.0;
        float hop = climb * 2.0;
        vec3 gathered = vec3(0.0);
        float weight = 0.0;
        float probe;
        bool ahead;
        ${clear('ahead', 'spot', 'lift')}
        for (int left = count; left > 0; left -= 2) {
          bool keep = ahead;
          if (keep) {
            gathered += texture2D(${texture}, spot).rgb;
            weight += 1.0;
          }
          if (left > 1) {
            vec2 middle = spot + stride;
            float between = lift + climb;
            spot += leap;
            lift += hop;
            if (left > 2) {
              ${clear('ahead', 'spot', 'lift')}
            }
            if (left == 2 || keep != ahead) {
              ${clear('keep', 'middle', 'between')}
            }
            if (keep) {
              gathered += texture2D(${texture}, middle).rgb;
              weight += 1.0;
            }
          }
        }
        if (weight > 0.5) color = mix(color, gathered / weight, min(1.0, weight / max(1.0, float(count) * 0.25)));
      }
    } else {
      bool spun = false;
      if (local.y>0.03 && local.y<1.0) {
        for(int wheel=0;wheel<4;wheel++) {
          if(abs(spin[wheel])<0.035) continue;
          vec4 hub=hubData[wheel];
          vec3 delta=local-hub.xyz;
          float radius=length(delta.yz);
          if(abs(delta.x)>0.2 || radius>hub.w*0.98) continue;
          float exposure=spin[wheel]*0.69*(1.0-smoothstep(0.78,0.98,radius/hub.w));
          for (int sampleIndex=0;sampleIndex<11;sampleIndex++) {
            float turn=exposure*((float(sampleIndex)+0.5)/11.0-0.5);
            vec2 turned=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*delta.yz;
            vec4 clip=wheelFrame*vec4(local.x,hub.yz+turned,1.0);
            color+=texture2D(${texture},clip.xy/clip.w*0.5+0.5).rgb;
          }
          color/=12.0;
          spun = true;
          break;
        }
      }
      vec4 drift = subjectClip * point;
      float loose = clamp(1.0 - rushEdge / ${bodyStill.toFixed(2)}, 0.0, 1.0);
      if (!spun && loose > 0.0 && drift.w > 0.0) {
        vec2 flow = (drift.xy/drift.w * 0.5 + 0.5 - ${uv}) * rush * loose;
        float travel = length(flow);
        if (travel > 0.0004 && travel < ${bodyLongest.toFixed(2)}) {
          vec2 stride = flow * min(1.0, rushReach * ${bodyReach.toFixed(2)} / travel) / ${bodyTaps.toFixed(1)};
          float jitter = grain(gl_FragCoord.xy);
          for(int i=0;i<${bodyTaps};i++) color += texture2D(${texture},${uv}+stride*(float(i)+jitter-${(bodyTaps / 2).toFixed(1)})).rgb;
          color *= ${(1 / (bodyTaps + 1)).toFixed(4)};
        }
      }
    }
  }`
}
