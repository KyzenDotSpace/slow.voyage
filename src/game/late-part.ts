export const latePause = { first: 1000, most: 30000 }

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function latePart<T>(fetch: () => Promise<T>): () => Promise<T> {
  let coming: Promise<T> | null = null
  const keepAsking = async () => {
    for (let pause = latePause.first; ; pause = Math.min(pause * 2, latePause.most)) {
      try {
        return await fetch()
      } catch {
        await wait(pause)
      }
    }
  }
  return () => {
    coming ??= keepAsking()
    return coming
  }
}
