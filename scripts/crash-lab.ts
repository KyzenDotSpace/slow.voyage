import type { Page } from 'playwright-core'

export interface Lab {
  voyage: {
    easeQuality: () => void
    paused: boolean
    started: boolean
    settings: { vehicle: string }
    world: {
      road(s: number): { x: number; yaw: number }
      guardrail(s: number, side: number): boolean
      roadway: { railOffset: number; lane: number }
    }
    physics: {
      x: number
      s: number
      y: number
      yaw: number
      speed: number
      lateralSpeed: number
      steering: number
      wall: number
      hits: number
      hitMaterial: string
      hitSpeed: number
      fault: { pull: number; power: number; drag: number }
      reset(s: number, offset?: number): void
      suspension: { reset(body: unknown): void; wheels: { grip?: number }[] }
      trunks(
        s: number,
        x: number,
      ): Iterable<{ x: number; s: number; radius: number; material: string }>
    }
    traffic: object | null
    audio: { bus: { context: BaseAudioContext; output: AudioNode } | null }
    steering: number
    view: { center(): void; snap(): void; yaw: number; pitch: number; zoom: number }
    crash: {
      damage: {
        dents: unknown[]
        scuffs: unknown[]
        lamps: Record<string, number>
        tyres: Record<string, { pressure: number; burst: boolean; shred: number; bend: number }>
        screen: { amount: number }
        engine: number
        hazards: boolean
      }
    }
  }
}

export async function damageSummary(page: Page) {
  return page.evaluate(() => {
    const { physics, crash } = (window as unknown as Lab).voyage
    const damage = crash.damage
    return {
      hits: physics.hits,
      material: physics.hitMaterial,
      approach: Number(physics.hitSpeed.toFixed(2)),
      speed: Number((physics.speed * 3.6).toFixed(1)),
      dents: damage.dents.length,
      scuffs: damage.scuffs.length,
      lamps: Object.fromEntries(
        Object.entries(damage.lamps).map(([name, value]) => [name, Number(value.toFixed(2))]),
      ),
      tyres: Object.fromEntries(
        Object.entries(damage.tyres).map(([name, tyre]) => [
          name,
          `${tyre.pressure.toFixed(2)}${tyre.burst ? ' burst' : ''}${tyre.shred >= 1 ? ' rim' : ''} bend ${tyre.bend.toFixed(3)}`,
        ]),
      ),
      screen: Number(damage.screen.amount.toFixed(2)),
      engine: Number(damage.engine.toFixed(2)),
      hazards: damage.hazards,
      pull: Number(physics.fault.pull.toFixed(4)),
      power: Number(physics.fault.power.toFixed(2)),
      drag: Number(physics.fault.drag.toFixed(2)),
    }
  })
}

export async function findTree(page: Page, ahead: number) {
  return page.evaluate((ahead) => {
    const { physics, world } = (window as unknown as Lab).voyage
    for (let s = physics.s + ahead; s < physics.s + ahead + 3000; s += 8) {
      const road = world.road(s)
      for (const side of [-1, 1]) {
        if (world.guardrail(s, side)) continue
        for (const trunk of physics.trunks(s, road.x + side * 7)) {
          if (trunk.material !== 'tree' || trunk.radius < 0.14) continue
          const along = world.road(trunk.s)
          const away = (trunk.x - along.x) * side
          if (away < 4.8 || away > 8.5 || world.guardrail(trunk.s, side)) continue
          let clear = true
          for (let back = 2; back <= 20 && clear; back += 4)
            for (const other of physics.trunks(trunk.s - back, trunk.x)) {
              if (other === trunk) continue
              const behind = trunk.s - other.s
              if (behind > 0.3 && behind < 20 && Math.abs(other.x - trunk.x) < 1.6) clear = false
            }
          if (clear) return { x: trunk.x, s: trunk.s, radius: trunk.radius }
        }
      }
    }
    return null
  }, ahead)
}

export async function runUp(
  page: Page,
  target: { x: number; s: number },
  turn: number,
  distance: number,
  kmh: number,
  lateral = 0,
) {
  await page.evaluate(
    ({ target, turn, distance, kmh, lateral }) => {
      const { physics, world, view } = (window as unknown as Lab).voyage
      const yaw = world.road(target.s).yaw + turn
      const aheadX = -Math.sin(yaw)
      const aheadS = Math.cos(yaw)
      const startS = target.s - aheadS * distance - Math.sin(yaw) * lateral
      physics.reset(startS)
      physics.x = target.x - aheadX * distance - Math.cos(yaw) * lateral
      physics.s = startS
      physics.yaw = yaw
      physics.suspension.reset(physics)
      physics.speed = kmh / 3.6
      view.center()
      view.snap()
    },
    { target, turn, distance, kmh, lateral },
  )
}

export async function assist(page: Page, mode: 'off' | 'steer') {
  await page.evaluate((mode) => {
    const voyage = (window as unknown as Lab).voyage as unknown as {
      setAssistance(mode: string): void
    }
    voyage.setAssistance(mode)
  }, mode)
}

export async function sideStep(page: Page, s: number, offset: number, turn: number, kmh: number) {
  await page.evaluate(
    ({ s, offset, turn, kmh }) => {
      const { physics, world, view } = (window as unknown as Lab).voyage
      const road = world.road(s)
      physics.reset(s)
      physics.x = road.x + offset
      physics.yaw = road.yaw + turn
      physics.suspension.reset(physics)
      physics.speed = kmh / 3.6
      view.center()
      view.snap()
    },
    { s, offset, turn, kmh },
  )
}

export async function findRail(page: Page, ahead: number) {
  return page.evaluate((ahead) => {
    const { physics, world } = (window as unknown as Lab).voyage
    for (let s = physics.s + ahead; s < physics.s + ahead + 3000; s += 10)
      for (const side of [1, -1]) {
        let steady = true
        for (let step = -40; step <= 40 && steady; step += 5)
          steady = world.guardrail(s + step, side)
        if (steady) return { s, side }
      }
    return null
  }, ahead)
}

export async function findParked(page: Page, ahead: number) {
  return page.evaluate((ahead) => {
    const { physics, traffic } = (window as unknown as Lab).voyage
    const parked = (traffic as unknown as { parked?: { x: number; s: number; yaw: number }[] })
      ?.parked
    const near = (parked ?? [])
      .filter((car) => car.s > physics.s + ahead)
      .sort((a, b) => a.s - b.s)[0]
    return near ? { x: near.x, s: near.s, yaw: near.yaw } : null
  }, ahead)
}

export async function ram(
  page: Page,
  target: { x: number; s: number; yaw: number },
  distance: number,
  kmh: number,
) {
  await page.evaluate(
    ({ target, distance, kmh }) => {
      const { physics, view } = (window as unknown as Lab).voyage
      const startS = target.s - Math.cos(target.yaw) * distance
      physics.reset(startS)
      physics.x = target.x + Math.sin(target.yaw) * distance
      physics.s = startS
      physics.yaw = target.yaw
      physics.suspension.reset(physics)
      physics.speed = kmh / 3.6
      view.center()
      view.snap()
    },
    { target, distance, kmh },
  )
}

export async function unpause(page: Page) {
  if (await page.evaluate(() => (window as unknown as Lab).voyage.paused)) {
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !(window as unknown as Lab).voyage.paused, null, {
      timeout: 10000,
    })
  }
}

export async function listen(page: Page) {
  await page.evaluate(() => {
    const stage = window as unknown as Lab & { analysers?: AnalyserNode[] }
    const bus = stage.voyage.audio.bus
    if (!bus) return
    const whole = bus.context.createAnalyser()
    const high = bus.context.createAnalyser()
    const filter = bus.context.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.value = 1500
    whole.fftSize = high.fftSize = 2048
    bus.output.connect(whole)
    bus.output.connect(filter).connect(high)
    stage.analysers = [whole, high]
  })
}

export async function loudness(page: Page, seconds: number) {
  return page.evaluate(async (seconds) => {
    const stage = window as unknown as { analysers?: AnalyserNode[] }
    const analysers = stage.analysers
    if (!analysers) return null
    const sums = [0, 0]
    const peaks = [0, 0]
    let frames = 0
    const data = new Float32Array(2048)
    const end = performance.now() + seconds * 1000
    while (performance.now() < end) {
      for (const [index, analyser] of analysers.entries()) {
        analyser.getFloatTimeDomainData(data)
        let sum = 0
        for (const value of data) sum += value * value
        const rms = Math.sqrt(sum / data.length)
        sums[index] = (sums[index] ?? 0) + rms
        peaks[index] = Math.max(peaks[index] ?? 0, rms)
      }
      frames++
      await new Promise((done) => setTimeout(done, 50))
    }
    const decibels = (value: number) => Number((20 * Math.log10(Math.max(value, 1e-6))).toFixed(1))
    return {
      meanDb: decibels((sums[0] ?? 0) / frames),
      highDb: decibels((sums[1] ?? 0) / frames),
      peakDb: decibels(peaks[0] ?? 0),
    }
  }, seconds)
}

export async function hold(
  page: Page,
  keys: [key: string, from: number, to: number][],
  seconds: number,
  each?: (time: number) => Promise<void>,
) {
  const began = Date.now()
  const held = new Set<string>()
  while (Date.now() - began < seconds * 1000) {
    const time = (Date.now() - began) / 1000
    for (const [key, from, to] of keys) {
      const wanted = time >= from && time < to
      if (wanted && !held.has(key)) {
        held.add(key)
        await page.keyboard.down(key)
      } else if (!wanted && held.has(key)) {
        held.delete(key)
        await page.keyboard.up(key)
      }
    }
    if (each) await each(time)
    if (await page.evaluate(() => (window as unknown as Lab).voyage.paused)) {
      for (const key of held) await page.keyboard.up(key)
      held.clear()
      await unpause(page)
    }
    await page.waitForTimeout(40)
  }
  for (const key of held) await page.keyboard.up(key)
}

export async function orbit(page: Page, yaw: number, pitch: number, zoom: number) {
  await page.evaluate(
    ({ yaw, pitch, zoom }) => {
      const { view } = (window as unknown as Lab).voyage
      view.yaw = yaw
      view.pitch = pitch
      view.zoom = zoom
    },
    { yaw, pitch, zoom },
  )
}
