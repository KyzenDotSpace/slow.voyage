import { existsSync, mkdirSync } from 'node:fs'
import { openGame, out, type Place, paint, type Side } from './game'

const [wanted = 'canyon,forest,desert,road', quality = 'high', roundsText = '8'] =
  process.argv.slice(2)
const rounds = Number(roundsText)
const frames = 700
const ways: Record<string, Place> = {
  canyon: { land: 'canyon', at: 4220, offset: -9 },
  forest: { land: 'forest', at: 4020, offset: -7 },
  desert: { land: 'desert', at: 1160, offset: 26 },
  road: { land: 'canyon', at: 4220, offset: 0 },
}
mkdirSync(`${out}/cost`, { recursive: true })

interface Block {
  side: Side
  round: number
  tyres: number
  frame: number
  marks: number
}

async function holdLoop() {
  const shared = window as any
  const { voyage } = shared
  cancelAnimationFrame(voyage.frame)
  const turn = voyage.render
  voyage.render = () => {}
  await new Promise((done) => setTimeout(done, 50))
  cancelAnimationFrame(voyage.frame)
  let time = voyage.lastTime
  let spent = 0
  const trail = voyage.trailTyres.bind(voyage)
  voyage.trailTyres = (...all: unknown[]) => {
    const began = performance.now()
    trail(...all)
    spent += performance.now() - began
  }
  const drive = async (frames: number) => {
    spent = 0
    let whole = 0
    for (let frame = 0; frame < frames; frame++) {
      const began = performance.now()
      turn((time += 1000 / 60))
      whole += performance.now() - began
      if (frame % 5 === 4) await new Promise((done) => setTimeout(done, 0))
    }
    return { tyres: spent / frames, frame: whole / frames }
  }
  shared.block = async (at: number, offset: number, frames: number) => {
    shared.start(at, { offset, speed: 15 })
    await drive(120)
    const { earth, tarmac } = shared.marks
    const cost = await drive(frames)
    shared.marks.heights.length = 0
    return { ...cost, marks: shared.marks.earth + shared.marks.tarmac - earth - tarmac }
  }
  shared.rest = async () => {
    while (shared.pending()) await drive(5)
  }
}

const middle = (list: number[]) => {
  const sorted = [...list].sort((a, b) => a - b)
  const half = sorted.length / 2
  return (sorted[Math.floor(half)]! + sorted[Math.ceil(half) - 1]!) / 2
}

for (const name of wanted.split(',')) {
  const place = ways[name]!
  const file = `${out}/cost/${name}-${quality}.json`
  const kept: Block[] = existsSync(file) ? await Bun.file(file).json() : []
  const done = kept.length / 4
  if (done < rounds) {
    const games = {
      before: await openGame('before', place, { quality, clock: false, width: 640, height: 360 }),
      after: await openGame('after', place, { quality, clock: false, width: 640, height: 360 }),
    }
    const block = ({ page }: (typeof games)[Side]) =>
      page.evaluate(([at, offset, frames]) => (window as any).block(at, offset, frames), [
        place.at,
        place.offset,
        frames,
      ] as const)
    for (const game of Object.values(games)) {
      await paint(game.page, 'nothing')
      await game.page.evaluate(holdLoop)
      await block(game)
      await game.page.evaluate(() => (window as any).rest())
      await block(game)
    }
    for (let round = done; round < rounds; round++) {
      const order: Side[] =
        round % 2 ? ['after', 'before', 'before', 'after'] : ['before', 'after', 'after', 'before']
      for (const side of order) kept.push({ side, round, ...(await block(games[side])) })
      await Bun.write(file, JSON.stringify(kept))
    }
    for (const game of Object.values(games)) await game.close()
  }
  for (const part of ['tyres', 'frame'] as const) {
    const of = (side: Side) => kept.filter((one) => one.side === side).map((one) => one[part])
    const differences = Array.from({ length: kept.length / 4 }, (_, round) => {
      const mean = (side: Side) =>
        kept
          .filter((one) => one.round === round && one.side === side)
          .reduce((sum, one) => sum + one[part] / 2, 0)
      return mean('after') - mean('before')
    })
    const change = middle(differences)
    const verdict = part === 'tyres' ? (change <= 0.1 ? 'PASS' : 'FAIL') : 'INFO'
    console.log(
      `${verdict} ${name} ${quality} ${part}: before ${middle(of('before')).toFixed(3)} ms, after ${middle(of('after')).toFixed(3)} ms, difference ${change.toFixed(3)} ms (${Math.min(...differences).toFixed(3)} to ${Math.max(...differences).toFixed(3)})`,
    )
  }
  const laid = (side: Side) =>
    middle(kept.filter((one) => one.side === side).map(({ marks }) => marks))
  console.log(
    `     ${name} track pieces per drive: before ${laid('before')}, after ${laid('after')}`,
  )
}
process.exit(0)
