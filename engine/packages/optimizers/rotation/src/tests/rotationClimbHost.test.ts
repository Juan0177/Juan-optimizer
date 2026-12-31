import { wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClimbCommand, ClimbReply } from '../rotationClimbHost'
import { climbThread, likelyRotations } from '../rotationClimbHost'
import { ClimbSessions } from '../rotationClimbJobs'
import { rotationParts, startRotations } from '../rotationStarts'

const main: CharacterKey = 'Diluc'
const members = [main, 'Xianyun', 'Furina', 'Bennett'].map((k) => ({
  characterKey: k as CharacterKey,
  name: k,
}))
const likeliest = (most: number) =>
  startRotations(rotationParts(members, main))
    .slice(0, most)
    .map(([steps]) => wordsRotationText(steps))

/** A worker that does what the climbs' does, unless it `fails` to load */
class ClimbWorker {
  static fails = false
  static asked: ClimbCommand['type'][] = []
  static garbles = false
  onmessage?: (event: { data: ClimbReply }) => void
  onerror?: (event: { preventDefault(): void }) => void
  onmessageerror?: () => void
  private readonly climbs = new ClimbSessions()
  postMessage(command: ClimbCommand) {
    ClimbWorker.asked.push(command.type)
    queueMicrotask(() => {
      if (ClimbWorker.fails) this.onerror?.({ preventDefault: () => undefined })
      else if (ClimbWorker.garbles) this.onmessageerror?.()
      else if (command.type === 'start')
        this.climbs.start(command.id, command.job, command.line)
      else if (command.type === 'turn')
        this.onmessage?.({
          data: {
            type: 'answer',
            id: command.id,
            answer: this.climbs.turn(command.id, command.turn),
          },
        })
    })
  }
  terminate() {}
}

afterEach(() => {
  vi.unstubAllGlobals()
  ClimbWorker.fails = false
  ClimbWorker.garbles = false
  ClimbWorker.asked = []
})

describe('the thread of a search’s climbs', () => {
  it('tells what a search starts from with nothing written, the likeliest first', async () => {
    vi.stubGlobal('Worker', ClimbWorker)
    const thread = climbThread()
    const found = await likelyRotations(thread, { members, main }, 3)
    thread.release()
    expect(found).toHaveLength(3)
    expect(found).toEqual(likeliest(3))
    expect(ClimbWorker.asked).toEqual(['start', 'turn', 'end'])
  })

  it('works on the page without a worker, or with one that never loads', async () => {
    const asked = () => likelyRotations(climbThread(), { members, main }, 2)
    expect(await asked()).toEqual(likeliest(2))
    vi.stubGlobal('Worker', ClimbWorker)
    ClimbWorker.fails = true
    expect(await asked()).toEqual(likeliest(2))
  })

  it('fails what it was asked once its answer can’t be read, and works on the page after', async () => {
    vi.stubGlobal('Worker', ClimbWorker)
    const thread = climbThread()
    await likelyRotations(thread, { members, main }, 1)
    ClimbWorker.garbles = true
    const next = () => likelyRotations(thread, { members, main }, 2)
    await expect(next()).rejects.toThrow('Could not read')
    expect(await next()).toEqual(likeliest(2))
    thread.release()
  })

  it('answers nothing more once it is released', async () => {
    vi.stubGlobal('Worker', ClimbWorker)
    const thread = climbThread()
    const found = likelyRotations(thread, { members, main }, 3)
    thread.release()
    expect(await found).toEqual([])
  })
})
