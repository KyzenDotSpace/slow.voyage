import { buffersOf, type ScoutRequest, scoutShapes } from './ground-scout'

interface WorkerScope {
  onmessage: ((event: MessageEvent<ScoutRequest>) => void) | null
  postMessage(message: unknown, transfer: Transferable[]): void
  close(): void
}

export const scoutAddress = import.meta.url

if (typeof document === 'undefined' && typeof self !== 'undefined') {
  const scope = self as unknown as WorkerScope
  scope.onmessage = ({ data }) => {
    for (const shape of scoutShapes(data)) scope.postMessage(shape, buffersOf(shape))
    scope.close()
  }
}
