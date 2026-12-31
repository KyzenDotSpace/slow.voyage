import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { gzipSync } from 'node:zlib'
import { backoff, fetchRetry, modelLoader, retrying, worthRetrying } from './steady-load'

const httpError = (status: number) =>
  Object.assign(new Error(`responded with ${status}`), { response: new Response(null, { status }) })

describe('asset fetches retry with backoff', () => {
  const delay = fetchRetry.delay
  beforeEach(() => {
    fetchRetry.delay = 0
  })
  afterEach(() => {
    fetchRetry.delay = delay
  })
  test('a server error, a network error or a failed image is worth retrying, a missing file is not', () => {
    expect(worthRetrying(httpError(503))).toBe(true)
    expect(worthRetrying(httpError(429))).toBe(true)
    expect(worthRetrying(new TypeError('Failed to fetch'))).toBe(true)
    expect(worthRetrying(new Event('error'))).toBe(true)
    expect(worthRetrying(httpError(404))).toBe(false)
    expect(worthRetrying(new SyntaxError('bad glb'))).toBe(false)
  })
  test('backoff grows threefold from the base delay', () => {
    fetchRetry.delay = 400
    expect([1, 2].map(backoff)).toEqual([400, 1200])
  })
  test('a transient failure is fetched again until it loads', async () => {
    let calls = 0
    const loaded = await retrying(async () => {
      calls++
      if (calls < fetchRetry.attempts) throw httpError(503)
      return 'model'
    })
    expect(loaded).toBe('model')
    expect(calls).toBe(fetchRetry.attempts)
  })
  test('gives up after the last attempt and passes the error on', async () => {
    let calls = 0
    const failure = retrying(async () => {
      calls++
      throw httpError(503)
    })
    await expect(failure).rejects.toThrow('responded with 503')
    expect(calls).toBe(fetchRetry.attempts)
  })
  test('a missing file fails at once', async () => {
    let calls = 0
    const failure = retrying(async () => {
      calls++
      throw httpError(404)
    })
    await expect(failure).rejects.toThrow('responded with 404')
    expect(calls).toBe(1)
  })
})

describe('a model comes packed or plain', () => {
  const model = () => {
    const text = JSON.stringify({
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: 'post', translation: [1, 2, 3] }],
    })
    const json = new TextEncoder().encode(text.padEnd(Math.ceil(text.length / 4) * 4))
    const file = new Uint8Array(20 + json.length)
    const view = new DataView(file.buffer)
    for (const [at, value] of [0x46546c67, 2, file.length, json.length, 0x4e4f534a].entries())
      view.setUint32(at * 4, value, true)
    file.set(json, 20)
    return file
  }
  const names = async (bytes: Uint8Array) => {
    const { scene } = await modelLoader().parseAsync(new Uint8Array(bytes).buffer, '')
    return scene.children.map(({ name, position }) => [name, ...position.toArray()])
  }
  test('both give the same model', async () => {
    expect(await names(model())).toEqual([['post', 1, 2, 3]])
    expect(await names(gzipSync(model()))).toEqual([['post', 1, 2, 3]])
  })
  test('a damaged packed file is reported as an error', async () => {
    const damaged = new Uint8Array(gzipSync(model()))
    damaged.fill(0, 12, 60)
    await expect(names(damaged)).rejects.toThrow()
  })
})
