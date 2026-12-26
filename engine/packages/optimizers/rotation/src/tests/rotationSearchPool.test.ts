import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  RotationSearchCommand,
  RotationSearchPool,
  RotationSearchReply,
} from '../rotationSearchPool'
import { rotationSearchPool } from '../rotationSearchPool'
import type { RotationSearchSetup } from '../rotationSearchScore'

/** A worker whose plays end when the test says so */
class HeldWorker {
  static made: HeldWorker[] = []
  onmessage?: (event: { data: RotationSearchReply }) => void
  onerror?: (event: { preventDefault(): void }) => void
  plays: Extract<RotationSearchCommand, { type: 'play' }>[] = []
  terminated = false
  constructor() {
    HeldWorker.made.push(this)
  }
  postMessage(command: RotationSearchCommand) {
    if (command.type === 'play') this.plays.push(command)
  }
  terminate() {
    this.terminated = true
  }
  /** The play it is at ends */
  end() {
    const { id, plays } = this.plays.shift()!
    const scores = plays.map(({ text }) => ({
      dps: Number(text),
      time: 20,
      er: {},
      warnings: [],
    }))
    this.onmessage?.({ data: { type: 'played', id, scores } })
  }
}

const setup = { teamId: 'team' } as unknown as RotationSearchSetup
const alive = () => HeldWorker.made.filter((w) => !w.terminated)
const busy = () => alive().filter((w) => w.plays.length)
let pool: RotationSearchPool

beforeEach(() => {
  HeldWorker.made = []
  vi.stubGlobal('Worker', HeldWorker)
  pool = rotationSearchPool(new ArtCharDatabase(1, new SandboxStorage()), 3)
})
afterEach(() => {
  pool.release()
  vi.unstubAllGlobals()
})

/** Plays so many rotations; the DPS of those that ended, in that order */
function play(count: number) {
  const player = pool.player(setup)
  const ended: number[] = []
  for (let i = 1; i <= count; i++)
    void player
      .play({ text: String(i) })
      .then((score) => ended.push(score?.dps ?? 0))
  return ended
}

describe('the threads a rotation search plays with', () => {
  it('leaves some to other work while it is asked to, and takes them back', async () => {
    const ended = play(6)
    expect(busy()).toHaveLength(3)
    pool.limit(1)
    expect(pool.threads()).toBe(1)
    for (const worker of busy()) worker.end()
    await vi.waitFor(() => expect(ended).toHaveLength(3))
    expect(busy()).toHaveLength(1)
    pool.limit()
    expect(busy()).toHaveLength(3)
    expect(alive()).toHaveLength(3)
  })

  it('waits at none, its workers ended if they are to let go of their memory', async () => {
    const ended = play(5)
    pool.limit(0, true)
    // (what they are at is played to its end)
    expect(busy()).toHaveLength(3)
    for (const worker of busy()) worker.end()
    await vi.waitFor(() => expect(ended).toEqual([1, 2, 3]))
    expect(alive()).toHaveLength(0)
    pool.limit()
    expect(busy()).toHaveLength(2)
    for (const worker of busy()) worker.end()
    await vi.waitFor(() => expect(ended).toEqual([1, 2, 3, 4, 5]))
  })

  it('goes on with the others when a worker fails, and here when all of them did', async () => {
    const ended = play(3)
    const fail = () => busy()[0].onerror?.({ preventDefault: () => undefined })
    fail()
    expect(HeldWorker.made).toHaveLength(4)
    expect(busy()).toHaveLength(3)
    // (each has one replacement; the rotations can't be played here: this team is made up)
    for (let i = 0; i < 5; i++) fail()
    expect(alive()).toHaveLength(0)
    await vi.waitFor(() => expect(ended).toEqual([0, 0, 0]))
  })
})
