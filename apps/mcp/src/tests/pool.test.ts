import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { AgentError } from '@genshin-optimizer/gi/agent/catalog'
import type {
  EnginePool,
  EnginePoolOptions,
} from '@genshin-optimizer/gi/agent/threads'
import { afterEach, describe, expect, it } from 'vitest'
import { createNodePool } from '../threads'

const script = pathToFileURL(resolve(__dirname, 'echoEngine.mjs'))

let pool: EnginePool
const start = (options: Partial<EnginePoolOptions> = {}) => {
  pool = createNodePool({ script, maxThreads: 2, ...options })
  return pool
}
afterEach(() => pool.close())

const threadOf = async (answer: ReturnType<EnginePool['run']>) =>
  (await answer).data['threadId']
const inventoryOf = async (answer: ReturnType<EnginePool['run']>) =>
  (await answer).data['inventory']

describe('the engine threads', () => {
  it('answer, and say how far they are', async () => {
    const heard: unknown[] = []
    const answer = await start().run(
      'simulate_team',
      {},
      { onProgress: (progress) => heard.push(progress) }
    )
    expect(answer.text).toBe('simulate_team')
    expect(heard).toEqual([{ progress: 0.5, message: 'Half' }])
  })

  it('work side by side, as many as there may be, and are used again', async () => {
    const { run } = start()
    const used = await Promise.all(
      Array.from({ length: 6 }, () =>
        threadOf(run('simulate_team', { ms: 20 }))
      )
    )
    expect(new Set(used).size).toBe(2)
    expect(used).toContain(await threadOf(run('simulate_team', {})))
  })

  it('end when nothing was asked for a while', async () => {
    const { run } = start({ idleMs: 20 })
    const first = await threadOf(run('simulate_team', {}))
    await pause(120)
    expect(await threadOf(run('simulate_team', {}))).not.toBe(first)
  })

  it('stop at once when a call is cancelled, and the next one is answered', async () => {
    const { run } = start({ maxThreads: 1 })
    const running = new AbortController()
    const waiting = new AbortController()
    const calls = [
      run('simulate_team', { forever: true }, { signal: running.signal }),
      run('simulate_team', {}, { signal: waiting.signal }),
      run('simulate_team', {}),
    ]
    const settled = Promise.allSettled(calls)
    await pause(100)
    waiting.abort(new Error('not wanted'))
    running.abort(new Error('too slow'))
    const [first, second, third] = await settled
    expect(first).toMatchObject({ reason: { message: 'too slow' } })
    expect(second).toMatchObject({ reason: { message: 'not wanted' } })
    expect(third).toMatchObject({ value: { text: 'simulate_team' } })
  })

  it('search one after the other, beside the rest, and end right after', async () => {
    const { run } = start({ maxThreads: 1 })
    const over: string[] = []
    const timed = async (label: string, name: string, ms: number) => {
      const thread = await threadOf(run(name, { ms }))
      over.push(label)
      return thread
    }
    const [first, second] = await Promise.all([
      timed('long search', 'search_rotations', 150),
      timed('short search', 'search_rotations', 0),
      timed('calculation', 'simulate_team', 0),
    ])
    expect(over).toEqual(['calculation', 'long search', 'short search'])
    // (the one that waits takes over from the first)
    expect(second).toBe(first)
    await pause(50)
    expect(await timed('later', 'search_rotations', 0)).not.toBe(first)
  })

  it('tell the caller’s mistakes from their own', async () => {
    const { run } = start()
    const mistake = run('simulate_team', {
      throws: 'No such name',
      isCallersFault: true,
    })
    await expect(mistake).rejects.toThrow(AgentError)
    const fault = run('simulate_team', { throws: 'x is undefined' })
    await expect(fault).rejects.not.toThrow(AgentError)
  })

  it('are replaced when they break down', async () => {
    const { run } = start({ maxThreads: 1 })
    await expect(run('simulate_team', { crash: true })).rejects.toThrow(
      'The engine stopped.'
    )
    expect((await run('simulate_team', {})).text).toBe('simulate_team')
  })

  it('all know what was loaded, also when asked in the same breath', async () => {
    const { run } = start()
    // (both threads are up before anything is loaded)
    await Promise.all([
      run('simulate_team', { ms: 20 }),
      run('simulate_team', { ms: 20 }),
    ])
    const [, ...after] = await Promise.all([
      run('load_inventory', { chars: 'Raiden' }),
      inventoryOf(run('simulate_team', { ms: 20 })),
      inventoryOf(run('simulate_team', { ms: 20 })),
    ])
    expect(after).toEqual([{ chars: 'Raiden' }, { chars: 'Raiden' }])
    await run('load_inventory', { arts: 'many' })
    const both = await Promise.all([
      inventoryOf(run('simulate_team', { ms: 20 })),
      inventoryOf(run('simulate_team', { ms: 20 })),
    ])
    const loaded = { chars: 'Raiden', arts: 'many' }
    expect(both).toEqual([loaded, loaded])
  })
})
