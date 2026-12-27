export function tickingClock(step: number) {
  let time = 0
  return () => {
    time += step
    return time
  }
}
