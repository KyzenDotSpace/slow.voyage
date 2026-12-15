import type { BikeId } from './motorcycles'

type ContactGeometry = readonly [
  wheelbase: number,
  frontWidth: number,
  rearWidth: number,
  frontRadius: number,
  rearRadius: number,
]

const geometry: Record<BikeId, ContactGeometry> = {
  bear650: [1.46, 0.104, 0.143, 0.338, 0.335],
  bullet350: [1.39, 0.102, 0.122, 0.335, 0.327],
  bullet350ci: [1.37, 0.083, 0.083, 0.32, 0.322],
  bullet500: [1.38, 0.09, 0.12, 0.298, 0.301],
  cb350: [1.44, 0.1, 0.13, 0.331, 0.32],
  classic350: [1.39, 0.1, 0.12, 0.331, 0.325],
  classic650: [1.476, 0.1, 0.14, 0.331, 0.327],
  continental650: [1.398, 0.1, 0.13, 0.319, 0.32],
  duke390: [1.356, 0.11, 0.15, 0.293, 0.306],
  fatboy114: [1.664, 0.16, 0.24, 0.325, 0.325],
  goan350: [1.4, 0.125, 0.144, 0.331, 0.32],
  guerrilla450: [1.44, 0.12, 0.16, 0.302, 0.314],
  himalayan450: [1.51, 0.09, 0.14, 0.353, 0.334],
  hunter350: [1.37, 0.11, 0.14, 0.293, 0.3],
  interceptor650: [1.398, 0.1, 0.13, 0.319, 0.32],
  meteor350: [1.4, 0.1, 0.14, 0.331, 0.314],
  ninjazx10r: [1.45, 0.12, 0.19, 0.3, 0.32],
  panigalev4: [1.468, 0.12, 0.2, 0.3, 0.336],
  r1300gs: [1.518, 0.12, 0.17, 0.325, 0.318],
  rx100: [1.24, 0.063, 0.07, 0.286, 0.294],
  scram440: [1.46, 0.103, 0.124, 0.334, 0.327],
  shotgun650: [1.466, 0.1, 0.15, 0.319, 0.321],
  streettriple765: [1.4, 0.12, 0.18, 0.3, 0.315],
  supermeteor650: [1.5, 0.1, 0.15, 0.331, 0.323],
}

export function bikeGeometry(id: BikeId) {
  const [wheelbase, frontWidth, rearWidth, frontRadius, rearRadius] = geometry[id]
  return {
    wheelbase,
    front: { width: frontWidth, radius: frontRadius },
    rear: { width: rearWidth, radius: rearRadius },
  }
}
