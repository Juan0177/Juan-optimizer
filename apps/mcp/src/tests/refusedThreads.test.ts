import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import type { EnginePool } from '@genshin-optimizer/gi/agent/threads'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNodePool } from '../threads'

const node = vi.hoisted(() => ({ code: 'ERR_ACCESS_DENIED' }))
vi.mock('node:worker_threads', async (own) => ({
  ...(await own<object>()),
  Worker: class {
    constructor() {
      throw Object.assign(new Error('Restricted'), { code: node.code })
    }
  },
}))

const script = pathToFileURL(resolve(__dirname, 'echoEngine.mjs'))
const { log, info, debug } = console
let pool: EnginePool
beforeEach(() => {
  node.code = 'ERR_ACCESS_DENIED'
  pool = createNodePool({ script, maxThreads: 2 })
})
afterEach(async () => {
  await pool.close()
  Object.assign(console, { log, info, debug })
})
const dataOf = async (answer: ReturnType<EnginePool['run']>) =>
  (await answer).data

describe('where Node may start no threads, the engine', () => {
  it('answers on the program’s own, and says how far it is', async () => {
    const heard: unknown[] = []
    const answer = await pool.run(
      'simulate_team',
      {},
      { onProgress: (progress) => heard.push(progress) }
    )
    expect(answer.text).toBe('simulate_team')
    expect(heard).toEqual([{ progress: 0.5, message: 'Half' }])
  })

  it('takes one call after the other, each with its answer', async () => {
    const over: unknown[] = []
    const ask = async (name: string, says: string, ms: number) => {
      const data = await dataOf(pool.run(name, { says, ms }))
      over.push(data['says'])
    }
    await Promise.all([
      ask('simulate_team', 'long', 60),
      ask('simulate_team', 'short', 0),
      ask('search_rotations', 'search', 20),
    ])
    expect(over).toEqual(['long', 'short', 'search'])
  })

  it('knows what was loaded', async () => {
    const [, team] = await Promise.all([
      pool.run('load_inventory', { chars: 'Raiden' }),
      dataOf(pool.run('simulate_team', {})),
    ])
    expect(team['inventory']).toEqual({ chars: 'Raiden' })
  })

  it('says nothing more of a call that was stopped', async () => {
    const running = new AbortController()
    const waiting = new AbortController()
    const calls = [
      pool.run(
        'simulate_team',
        { says: 'stopped', ms: 80 },
        { signal: running.signal }
      ),
      pool.run('simulate_team', { says: 'waited' }, { signal: waiting.signal }),
    ]
    const settled = Promise.allSettled(calls)
    await pause(30)
    running.abort(new Error('too slow'))
    waiting.abort(new Error('not wanted'))
    const next = dataOf(pool.run('simulate_team', { says: 'next' }))
    expect(await settled).toMatchObject([
      { reason: { message: 'too slow' } },
      { reason: { message: 'not wanted' } },
    ])
    expect((await next)['says']).toBe('next')
  })

  it('leaves the program’s output to the answers', async () => {
    const written = vi.spyOn(process.stdout, 'write')
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    await pool.run('simulate_team', {})
    expect(logged).toHaveBeenCalledWith('on its way')
    expect(written).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('is not used for any other error', async () => {
    node.code = 'ERR_WORKER_INIT_FAILED'
    await expect(pool.run('simulate_team', {})).rejects.toThrow('Restricted')
  })
})
