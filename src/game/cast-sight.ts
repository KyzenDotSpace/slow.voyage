import * as THREE from 'three'

const slack = 1
const unit = new THREE.Vector3(1, 1, 1)

export class CastSight {
  private faces = new Float64Array(16)
  private clip = new THREE.Matrix4()
  private centre = new THREE.Vector3()
  private toward = new THREE.Vector3()
  private span = 0

  aim(camera: THREE.PerspectiveCamera, sun: THREE.DirectionalLight) {
    const clip = this.clip.compose(camera.position, camera.quaternion, unit).invert()
    clip.premultiply(camera.projectionMatrix)
    const from = clip.elements
    for (let face = 0; face < 4; face++) {
      const row = face >> 1
      const sign = face % 2 ? -1 : 1
      const x = (from[3] as number) + sign * (from[row] as number)
      const y = (from[7] as number) + sign * (from[4 + row] as number)
      const z = (from[11] as number) + sign * (from[8 + row] as number)
      const w = (from[15] as number) + sign * (from[12 + row] as number)
      const length = Math.sqrt(x * x + y * y + z * z)
      this.faces[face * 4] = x / length
      this.faces[face * 4 + 1] = y / length
      this.faces[face * 4 + 2] = z / length
      this.faces[face * 4 + 3] = w / length
    }
    this.centre.copy(sun.target.position)
    this.toward.copy(sun.position).sub(sun.target.position).normalize()
    this.span = sun.shadow.camera.right * Math.SQRT2
  }

  sees(at: THREE.Vector3, reach: number) {
    const { faces } = this
    for (let face = 0; face < 16; face += 4) {
      const apart =
        (faces[face] as number) * at.x +
        (faces[face + 1] as number) * at.y +
        (faces[face + 2] as number) * at.z +
        (faces[face + 3] as number)
      if (apart < -reach - slack) return false
    }
    return true
  }

  shades(at: THREE.Vector3, reach: number) {
    const { centre, toward } = this
    const x = at.x - centre.x
    const y = at.y - centre.y
    const z = at.z - centre.z
    const along = x * toward.x + y * toward.y + z * toward.z
    const wide = this.span + reach + slack
    return x * x + y * y + z * z - along * along < wide * wide
  }
}
