import { gunzipSync } from 'three/addons/libs/fflate.module.js'

export function isPacked(bytes: Uint8Array) {
  return bytes[0] === 0x1f && bytes[1] === 0x8b
}

export function unpack(packed: ArrayBuffer) {
  return gunzipSync(new Uint8Array(packed)).buffer as ArrayBuffer
}
