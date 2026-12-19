const pending = new Set<Promise<unknown>>()

export function expectArrival<T>(promise: Promise<T>) {
  pending.add(promise)
  const settle = () => pending.delete(promise)
  promise.then(settle, settle)
  return promise
}

export async function allArrived() {
  while (pending.size) await Promise.allSettled([...pending])
}
