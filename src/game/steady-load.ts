import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { isPacked, unpack } from './unpack'

export const fetchRetry = { attempts: 3, delay: 400 }

export function backoff(failures: number) {
  return fetchRetry.delay * 3 ** (failures - 1)
}

export function worthRetrying(error: unknown) {
  if (error instanceof TypeError) return true
  if (typeof Event !== 'undefined' && error instanceof Event) return true
  const response = (error as { response?: unknown } | null)?.response
  if (typeof Response === 'undefined' || !(response instanceof Response)) return false
  return response.status >= 500 || response.status === 408 || response.status === 429
}

export function retrying<T>(attempt: () => Promise<T>, failures = 0): Promise<T> {
  return attempt().catch((error: unknown) => {
    if (failures + 1 >= fetchRetry.attempts || !worthRetrying(error)) throw error
    return new Promise<void>((resolve) => setTimeout(resolve, backoff(failures + 1))).then(() =>
      retrying(attempt, failures + 1),
    )
  })
}

class SteadyGLTFLoader extends GLTFLoader {
  override load(
    url: string,
    onLoad: (gltf: GLTF) => void,
    onProgress?: (event: ProgressEvent) => void,
    onError?: (error: unknown) => void,
  ) {
    retrying(
      () => new Promise<GLTF>((resolve, reject) => super.load(url, resolve, onProgress, reject)),
    ).then(onLoad, (error: unknown) => {
      if (onError) onError(error)
      else console.error(error)
    })
  }
  override parse(
    data: string | ArrayBuffer,
    path: string,
    onLoad: (gltf: GLTF) => void,
    onError?: (error: ErrorEvent) => void,
  ) {
    const packed = typeof data !== 'string' && isPacked(new Uint8Array(data, 0, 2))
    super.parse(packed ? unpack(data) : data, path, onLoad, onError)
  }
}

let shared: GLTFLoader | null = null

export function modelLoader() {
  shared ??= new SteadyGLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  return shared
}

export function loadImage(url: string) {
  return retrying(() => new THREE.ImageLoader().loadAsync(url))
}
