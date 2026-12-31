import './node18'
import { parentPort, workerData } from 'node:worker_threads'
import type { Handed, WorkerStart } from './workers'
import { giveWorkers } from './workers'

/* Runs one of the engine's worker scripts on a thread of Node's, with what they use of a browser's */

const { script, machine } = workerData as WorkerStart

const scope = globalThis as unknown as {
  onmessage?: (event: { data: unknown }) => void
}
Object.assign(globalThis, {
  self: globalThis,
  postMessage: (message: unknown, { transfer }: Handed = {}) =>
    parentPort?.postMessage(message, transfer),
})
giveWorkers(machine)

void import(/* @vite-ignore */ script).then(() =>
  parentPort?.on('message', (data) => scope.onmessage?.({ data }))
)
