export const spanGap = 24

export function liveSpans(count: number, alive: (slot: number) => boolean) {
  const spans: [number, number][] = []
  let end = Number.NEGATIVE_INFINITY
  for (let slot = 0; slot < count; slot++) {
    if (!alive(slot)) continue
    const last = spans[spans.length - 1]
    if (last && slot - end <= spanGap) last[1] = slot - last[0] + 1
    else spans.push([slot, 1])
    end = slot
  }
  return spans
}
