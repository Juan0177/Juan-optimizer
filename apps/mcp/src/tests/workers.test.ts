import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Machine } from '../workers'
import { giveWorkers, thisMachine } from '../workers'

const runner = pathToFileURL(resolve(__dirname, 'echoWorker.mjs'))
const machine: Machine = { hardwareConcurrency: 6, deviceMemory: 16 }

type Browser = { EngineWorker?: typeof Worker; navigator?: Navigator }
const browser = globalThis as Browser
const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator')

let worker: Worker
beforeEach(() => {
  giveWorkers(machine, runner)
  worker = new browser.EngineWorker!('file:///engine/some.worker.mjs', {
    type: 'module',
  })
})
afterEach(() => {
  worker.terminate()
  delete browser.EngineWorker
  if (own) Object.defineProperty(globalThis, 'navigator', own)
  else delete browser.navigator
})

const heard = () =>
  new Promise<MessageEvent>((resolve) => {
    worker.onmessage = resolve
  })

describe('a worker as the engine starts one', () => {
  it('is told its script and the computer, and answers', async () => {
    const answer = heard()
    worker.postMessage({ job: 1 })
    expect((await answer).data).toEqual({
      heard: { job: 1 },
      startedWith: { script: 'file:///engine/some.worker.mjs', machine },
    })
    expect(navigator).toEqual(machine)
  })

  it('is handed what it is sent, not a copy', async () => {
    const answer = heard()
    const { buffer } = new Float64Array([1, 2, 3])
    worker.postMessage({ buffer }, { transfer: [buffer] })
    expect(buffer.byteLength).toBe(0)
    expect(new Float64Array((await answer).data.heard.buffer)).toEqual(
      new Float64Array([1, 2, 3])
    )
  })

  it('says when it broke down', async () => {
    const failed = new Promise<ErrorEvent>((resolve) => {
      worker.onerror = resolve
    })
    worker.postMessage({ fails: 'out of memory' })
    const error = await failed
    expect(error.message).toBe('out of memory')
    expect(() => error.preventDefault()).not.toThrow()
  })
})

it('leaves some of the computer to whatever else runs', () => {
  const { hardwareConcurrency, deviceMemory } = thisMachine()
  expect(hardwareConcurrency).toBeGreaterThanOrEqual(1)
  expect(deviceMemory).toBeGreaterThanOrEqual(1)
})
