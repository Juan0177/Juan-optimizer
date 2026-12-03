import { afterAll, describe, expect, it, vi } from 'vitest'
import type { KqmWorkerCommand, KqmWorkerReply } from './pool.js'

const replies: KqmWorkerReply[] = []
const scope = globalThis as unknown as {
  self: { onmessage?: (e: { data: KqmWorkerCommand }) => void }
  postMessage: (reply: KqmWorkerReply) => void
}
scope.self = globalThis as never
scope.postMessage = (reply) => replies.push(reply)
afterAll(() => vi.unstubAllGlobals())

describe('a KQM search worker', () => {
  it('answers a problem that does not compile with an error, and goes on working', async () => {
    await import('./worker.js')
    const send = (data: KqmWorkerCommand) => scope.self.onmessage!({ data })
    send({ type: 'init', mainValues: {} as never })
    expect(() =>
      send({
        type: 'set',
        id: 1,
        problem: { id: 'broken', source: 'return )(' } as never,
        sets: {} as never,
        mains: [],
      } as never)
    ).not.toThrow()
    expect(replies).toEqual([expect.objectContaining({ type: 'error', id: 1 })])
    send({ type: 'set', id: 2, problem: { id: 'unknown' } } as never)
    expect(replies.at(-1)).toEqual({ type: 'missing', id: 2 })
  })
})
