// juanlab: find the best teams, tests of the Bursts left out for want of Energy
import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import type { BestTeamRow } from './searchRows'
import {
  farShort,
  moreSkipped,
  RAREST_BURST,
  sameSkipped,
  withoutFirstBursts,
} from './uncharged'

const burst = (character: CharacterKey, frame: number) => ({
  kind: 'burst' as const,
  character,
  frame,
  amount: 60,
})

describe('withoutFirstBursts', () => {
  const energy = {
    opening: [
      { characterKey: 'Bennett', castTime: 20, seconds: 20 },
      { characterKey: 'Bennett', castTime: 40, seconds: 20 },
      { characterKey: 'Xianyun', castTime: 25, seconds: 25 },
    ],
    timeline: {
      opening: {
        events: [
          burst('Bennett', 1200),
          burst('Xianyun', 1500),
          burst('Bennett', 2400),
        ],
      },
    },
  } as unknown as RotationEnergy

  it('leaves out only the first of the fight, of those members', () => {
    const { opening, timeline } = withoutFirstBursts(energy, ['Bennett'])
    expect(opening?.map((w) => [w.characterKey, w.castTime])).toEqual([
      ['Bennett', 40],
      ['Xianyun', 25],
    ])
    expect(timeline?.opening?.events.map((e) => e.frame)).toEqual([1500, 2400])
    // (what was played is not changed)
    expect(energy.timeline?.opening?.events).toHaveLength(3)
  })

  it('is the same with nobody late', () => {
    expect(withoutFirstBursts(energy, [])).toBe(energy)
  })
})

describe('farShort', () => {
  const row = (value: number, minimum: number) =>
    ({
      erShort: value < minimum ? ['Bennett'] : [],
      result: { energyRecharge: { Bennett: { value, minimum, target: 100 } } },
    }) as unknown as BestTeamRow

  it('is more than a tenth of the Energy missing', () => {
    expect(farShort(row(200, 180))).toBe(false)
    expect(farShort(row(178, 181))).toBe(false)
    expect(farShort(row(181, 200))).toBe(false)
    expect(farShort(row(179, 200))).toBe(true)
    expect(farShort(row(185.4, 575.1))).toBe(true)
  })
})

describe('moreSkipped', () => {
  // (a run that reports Varesa's Bursts as played every rotation, though fewer were asked for)
  const result = {
    played: {
      rotationTime: 20,
      energy: { cadence: { Varesa: 1 }, members: {} },
    },
    builds: {},
    energyRecharge: { Varesa: { value: 100, minimum: 180, target: 100 } },
  } as unknown as KqmResult
  const teamOpt = { onField: 'Varesa' } as unknown as TeamOpt
  const next = (was: Parameters<typeof moreSkipped>[4]) =>
    moreSkipped(['Varesa'], teamOpt, result, ['Varesa'], was)

  it('asks for fewer Bursts each time, then stops', () => {
    const first = next(undefined)
    expect(first).toEqual({ every: { Varesa: 2 }, late: [] })
    let was = first
    const seen = [was]
    for (let i = 0; i < 10 && was; i++) {
      const now = next(was)
      if (!now) break
      expect(sameSkipped(now, was)).toBe(false)
      seen.push(now)
      was = now
    }
    // (one rotation more each time, up to the rarest)
    expect(seen.map((s) => s?.every.Varesa)).toEqual([2, 3, RAREST_BURST])
    expect(next(was)).toBeUndefined()
  })
})

describe('sameSkipped', () => {
  it('compares what is left out, whatever the order', () => {
    expect(
      sameSkipped(
        { every: { Varesa: 2, Bennett: 3 }, late: ['Xilonen', 'Citlali'] },
        { every: { Bennett: 3, Varesa: 2 }, late: ['Citlali', 'Xilonen'] }
      )
    ).toBe(true)
    expect(sameSkipped({ every: { Varesa: 2 }, late: [] }, undefined)).toBe(
      false
    )
    expect(sameSkipped({ every: {}, late: [] }, undefined)).toBe(true)
    expect(
      sameSkipped(
        { every: { Varesa: 2 }, late: [] },
        { every: { Varesa: 3 }, late: [] }
      )
    ).toBe(false)
  })
})
