// juanlab: find the best teams, tests of the Bursts left out for want of Energy
import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { BestTeamRow } from './searchRows'
import { farShort, withoutFirstBursts } from './uncharged'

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
