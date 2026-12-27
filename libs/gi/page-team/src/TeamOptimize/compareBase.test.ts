/** A weapons or sets picture measures the others against one of them, its 100%. */
import type {
  KqmBuild,
  KqmOption,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { describe, expect, it } from 'vitest'
import { optionId, usualBase } from './compareBase'

type Weapon = KqmBuild['weapon']
const option = (
  key: string,
  refinement: number,
  total: number,
  extra: Partial<KqmOption> = {}
) =>
  ({
    weapon: { key, refinement } as Weapon,
    sets: { EmblemOfSeveredFate: 4 },
    total,
    ...extra,
  }) as KqmOption
const own = {
  weapon: { key: 'EngulfingLightning', refinement: 1 } as Weapon,
  sets: { EmblemOfSeveredFate: 4 },
}

describe('usualBase', () => {
  it("is the best of KQM's default weapons, not the best weapon", () => {
    const options = [
      option('EngulfingLightning', 1, 120),
      option('TheCatch', 5, 100),
      option('BlackTassel', 5, 80),
    ]
    expect(usualBase('weapons', options, own)).toBe('TheCatch R5')
  })

  it('leaves out other refinements, and what misses its Energy Recharge', () => {
    const options = [
      option('TheCatch', 1, 104),
      option('TheCatch', 5, 100, { unmet: true }),
      option('BlackTassel', 5, 80),
    ]
    expect(usualBase('weapons', options, own)).toBe('BlackTassel R5')
    expect(usualBase('weapons', options.slice(0, 2), own)).toBe('TheCatch R5')
  })

  it("is the run's pick without any of those, else the best one", () => {
    const options = [
      option('StaffOfHoma', 1, 130),
      option('EngulfingLightning', 1, 120),
    ]
    expect(usualBase('weapons', options, own)).toBe('EngulfingLightning R1')
    expect(usualBase('weapons', options.slice(0, 1), own)).toBe(
      'StaffOfHoma R1'
    )
    expect(usualBase('weapons', [], own)).toBeUndefined()
  })

  it("is the run's sets, in whatever order they are kept", () => {
    const pair = { GladiatorsFinale: 2, EmblemOfSeveredFate: 2 } as const
    const options = [
      option('TheCatch', 5, 110, { sets: { GoldenTroupe: 4 } }),
      option('TheCatch', 5, 100, { sets: pair }),
    ]
    const id = usualBase('sets', options, {
      ...own,
      sets: { EmblemOfSeveredFate: 2, GladiatorsFinale: 2 },
    })
    expect(id).toBe(optionId('sets', options[1]))
  })
})
