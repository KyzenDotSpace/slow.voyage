export function reachOf(a: number, b: number) {
  const across = Math.abs(a)
  const along = Math.abs(b)
  const most = Math.max(across, along)
  if (most === 0) return 0
  const first = across / most
  const second = along / most
  const sum = first * first
  const extra = second * second
  return Math.sqrt(sum + extra) * most
}
