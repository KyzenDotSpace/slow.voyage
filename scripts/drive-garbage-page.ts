export interface GarbageDrive {
  arrays: number
  stacks: Record<string, number>
  metres: number
}

interface Lab {
  pump(): Promise<void>
  seed: number
}

interface Tally {
  on: boolean
  bytes: number
  stacks: Map<string, number>
}

type Scope = {
  frameLab: Lab
  arrayTally: Tally
  voyage: {
    setAssistance(mode: string): void
    physics: { s: number; speed: number; update(...values: unknown[]): unknown }
  }
}

export function tallyArrays(wanted: boolean) {
  const tally: Tally = { on: false, bytes: 0, stacks: new Map() }
  Reflect.set(window, 'arrayTally', tally)
  if (!wanted) return
  Error.stackTraceLimit = 12
  const kinds = [
    'ArrayBuffer',
    'Float32Array',
    'Float64Array',
    'Uint8Array',
    'Uint8ClampedArray',
    'Uint16Array',
    'Uint32Array',
    'Int8Array',
    'Int16Array',
    'Int32Array',
  ]
  const note = (made: { byteLength: number }) => {
    if (!tally.on) return
    tally.bytes += made.byteLength
    const lines = (new Error().stack ?? '').split('\n').slice(3, 6)
    const stack = lines
      .map((line) =>
        line
          .trim()
          .replace(/^at /, '')
          .replace(/ \(.*\/(.*)\)$/, ' $1'),
      )
      .join(' < ')
    tally.stacks.set(stack, (tally.stacks.get(stack) ?? 0) + made.byteLength)
  }
  for (const kind of kinds) {
    const native = Reflect.get(window, kind) as object
    const counted: object = new Proxy(native as new () => { byteLength: number }, {
      construct(target, values, from): object {
        const made: { byteLength: number } = Reflect.construct(
          target,
          values,
          from === counted ? target : from,
        )
        if (!(values[0] instanceof ArrayBuffer)) note(made)
        return made
      },
    })
    Reflect.set(window, kind, counted)
    Reflect.set(Reflect.get(native, 'prototype'), 'constructor', counted)
  }
}

export async function openGarbage(speed: number) {
  const { frameLab, voyage } = window as unknown as Scope
  frameLab.seed = 20240607
  document.querySelector<HTMLButtonElement>('.intro .primary-button')?.click()
  await frameLab.pump()
  voyage.setAssistance('full')
  const { physics } = voyage
  const native = physics.update
  physics.update = function (this: typeof physics, a, b, c, d, e, f) {
    const result = native.call(this, a, b, c, d, e, f)
    if (this.speed > speed) this.speed = speed
    return result
  }
}

export async function runGarbage(frames: number): Promise<GarbageDrive> {
  const { frameLab, voyage, arrayTally } = window as unknown as Scope
  const from = voyage.physics.s
  arrayTally.on = true
  arrayTally.bytes = 0
  arrayTally.stacks.clear()
  performance.mark('drive')
  for (let frame = 0; frame < frames; frame++) await frameLab.pump()
  performance.mark('drive')
  arrayTally.on = false
  return {
    arrays: arrayTally.bytes,
    stacks: Object.fromEntries(arrayTally.stacks),
    metres: voyage.physics.s - from,
  }
}
