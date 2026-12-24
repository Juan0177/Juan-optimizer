import type { CustomMultiTarget } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { testTeam } from '../../tests/testTeam'
import {
  removeCustomTarget,
  targetWith,
  targetWithout,
} from './useCustomTargets'

const named = (name: string): CustomMultiTarget => ({
  name,
  description: undefined,
  targets: [],
})

/** Hu Tao with the targets A, B and C, the one at `chosen` being optimized for */
function withTargets(chosen: number) {
  const { database, teamCharIdOf } = testTeam([{ key: 'HuTao' }])
  const id = teamCharIdOf('HuTao')
  database.teamChars.set(id, {
    customMultiTargets: ['A', 'B', 'C'].map(named),
  })
  const { optConfigId } = database.teamChars.get(id)!
  database.optConfigs.set(optConfigId, {
    optimizationTarget: ['custom', `${chosen}`],
  })
  const names = () =>
    database.teamChars.get(id)!.customMultiTargets.map((t) => t.name)
  return {
    names,
    /** The name of the target optimized for */
    chosen: () => {
      const target = database.optConfigs.get(optConfigId)!.optimizationTarget
      return target && names()[Number(target[1])]
    },
    choose: (index: number) =>
      database.optConfigs.set(optConfigId, {
        optimizationTarget: ['custom', `${index}`],
      }),
    remove: (index: number) => removeCustomTarget(database, id, index),
  }
}

describe('a chosen custom target, stored by its position', () => {
  it('moves with its target when one before it goes or comes', () => {
    expect(targetWithout(['custom', '2'], 0)).toEqual(['custom', '1'])
    expect(targetWithout(['custom', '0'], 2)).toEqual(['custom', '0'])
    expect(targetWith(['custom', '1'], 0)).toEqual(['custom', '2'])
    expect(targetWith(['custom', '1'], 2)).toEqual(['custom', '1'])
  })

  it('is no longer chosen once it is gone', () => {
    expect(targetWithout(['custom', '1'], 1)).toBeUndefined()
  })

  it('leaves other targets as they are', () => {
    const normal = ['normal', '1']
    expect(targetWithout(normal, 1)).toBe(normal)
    expect(targetWith(normal, 0)).toBe(normal)
    expect(targetWithout(undefined, 0)).toBeUndefined()
  })
})

describe('removing a custom target', () => {
  it.each([
    0, 1, 2,
  ])('at place %i keeps the chosen one, and Undo restores both', (at) => {
    const { names, chosen, remove } = withTargets(1)
    const undo = remove(at)
    expect(names()).toEqual(['A', 'B', 'C'].filter((_, i) => i !== at))
    expect(chosen()).toBe(at === 1 ? undefined : 'B')
    undo()
    expect(names()).toEqual(['A', 'B', 'C'])
    expect(chosen()).toBe('B')
  })

  it('leaves a target chosen since then when it is undone', () => {
    const { chosen, choose, remove } = withTargets(1)
    const undo = remove(1)
    choose(1)
    expect(chosen()).toBe('C')
    undo()
    expect(chosen()).toBe('C')
  })
})
