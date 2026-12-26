import type { DriveResult } from './frame-cpu-page'

export type Drive = Pick<DriveResult, 'opening' | 'path' | 'pictures' | 'errors'>

export interface Comparison {
  faults: string[]
  pictures: number
  draws: number
  offScreen: number
}

const boned = /\*$/

function tally(labels: readonly string[]) {
  const counts = new Map<string, number>()
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1)
  return counts
}

export function compareDraws(before: readonly string[], after: readonly string[]) {
  const counts = tally(before)
  let added = 0
  for (const label of after) {
    const left = counts.get(label) ?? 0
    if (left) counts.set(label, left - 1)
    else added++
  }
  let missing = 0
  let offScreen = 0
  for (const [label, left] of counts) {
    if (boned.test(label)) offScreen += left
    else missing += left
  }
  return { added, missing, offScreen }
}

export function compareDrives(before: Drive, after: Drive, twins = false): Comparison {
  const faults: string[] = []
  const { opening } = after
  if (opening.clock !== before.opening.clock || opening.seed !== before.opening.seed)
    faults.push(`opened at ${opening.clock} ms, not ${before.opening.clock} ms`)
  if (after.path !== before.path) faults.push(`path ${after.path}, not ${before.path}`)
  for (const error of new Set([...before.errors, ...after.errors])) faults.push(`error ${error}`)
  if (after.pictures.length !== before.pictures.length)
    faults.push(`${after.pictures.length} pictures, not ${before.pictures.length}`)
  if (!before.pictures.length) faults.push('no pictures')
  let draws = 0
  let offScreen = 0
  for (const [index, old] of before.pictures.entries()) {
    const next = after.pictures[index]
    if (!next) continue
    const found = compareDraws(old.labels, next.labels)
    draws += old.labels.length
    offScreen += found.offScreen
    if (next.frame !== old.frame) faults.push(`frame ${next.frame}, not ${old.frame}`)
    if (!old.labels.length) faults.push(`frame ${old.frame}: nothing drawn`)
    if (found.missing || found.added)
      faults.push(`frame ${old.frame}: ${found.missing} draws missing, ${found.added} new`)
    if (twins && found.offScreen)
      faults.push(`frame ${old.frame}: ${found.offScreen} people or animals missing`)
    if (next.wronged)
      faults.push(`frame ${old.frame}: ${next.wronged} people or animals left out in plain sight`)
    if (next.hud !== old.hud) faults.push(`frame ${old.frame}: page differs`)
  }
  return { faults, pictures: before.pictures.length, draws, offScreen }
}
