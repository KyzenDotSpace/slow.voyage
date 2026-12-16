interface Hardware {
  deviceMemory?: number
  hardwareConcurrency?: number
}

export function limitedHardware(device: Hardware = globalThis.navigator ?? {}) {
  const { deviceMemory = 0, hardwareConcurrency = 0 } = device
  return (
    (deviceMemory > 0 && deviceMemory <= 4) || (hardwareConcurrency > 0 && hardwareConcurrency <= 4)
  )
}

export function canvasRatio(
  ratio: number,
  width: number,
  height: number,
  limited: boolean,
  maxSize: number,
) {
  const area = limited ? 960 * 600 : 3840 * 2160
  const w = Math.max(1, width)
  const h = Math.max(1, height)
  return Math.min(ratio, Math.sqrt(area / (w * h)), maxSize / Math.max(w, h))
}
