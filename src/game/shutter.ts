import * as THREE from 'three'
import type { Suspension } from './suspension'

export class Shutter {
  private previous = new THREE.Matrix4()
  private eye = new THREE.Vector3()
  private live = false
  previousClip = new THREE.Matrix4()
  subjectFrame = new THREE.Matrix4()
  bounds = new THREE.Vector3()
  wheelFrame = new THREE.Matrix4()
  hubData = new THREE.Matrix4()
  spin = new THREE.Vector4()
  private subject = new THREE.Matrix4()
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
    this.subject.compose(this.centre, car.quaternion, this.size).invert()
    this.bounds.set(width + 0.1, height, Math.max(front, rear) + 0.1)
    this.spin.setScalar(0)
    for (const [index, wheel] of suspension.wheels.entries()) {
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
  sample(camera: THREE.PerspectiveCamera, strength: number) {
    const exposed = this.live && camera.position.distanceToSquared(this.eye) < 36
    this.previousClip.multiplyMatrices(this.previous, camera.matrixWorld)
    this.subjectFrame.multiplyMatrices(this.subject, camera.matrixWorld)
    this.wheelFrame.copy(this.subjectFrame).invert().premultiply(camera.projectionMatrix)
    this.previous.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.eye.copy(camera.position)
    this.live = strength > 0
    return exposed ? strength : 0
  }
}

export const shutterUniforms = `
uniform mat4 previousClip;
uniform mat4 subjectFrame;
uniform mat4 wheelFrame;
uniform mat4 hubData;
uniform vec4 spin;
uniform vec3 subjectBounds;`

export function expose(texture: string, uv: string, depth: string) {
  return `
  if (rush > 0.002 && ${depth} < 1.0) {
    vec4 point = unprojection * vec4(${uv} * 2.0 - 1.0, ${depth}*2.0 - 1.0, 1.0);
    point /= point.w;
    vec3 local = (subjectFrame * point).xyz;
    vec4 last = previousClip * point;
    vec3 beyond = abs(local) - subjectBounds;
    float outside = smoothstep(-0.12,0.08,max(max(beyond.x,beyond.y),beyond.z));
    float pavement = 1.0 - smoothstep(0.018,0.11,local.y);
    float moving = max(pavement,outside);
    if (last.w > 0.0 && moving > 0.01) {
      vec2 flow = (last.xy/last.w * 0.5 + 0.5 - ${uv}) * rush;
      float travel = length(flow);
      if (travel > 0.00055 && travel < 0.16) {
        vec2 stride = flow * min(1.0,rushReach/travel) * moving / 7.0;
        float jitter = grain(gl_FragCoord.xy);
        for(int i=0;i<7;i++) color += texture2D(${texture},${uv}+stride*(float(i)+jitter-3.5)).rgb;
        color *= 0.125;
      }
    } else if (local.y>0.03 && local.y<1.0) {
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
        break;
      }
    }
  }`
}
