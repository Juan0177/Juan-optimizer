/** A kit's Burst comes back after the cooldown the game's talent data has for it */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { play } from '../kit'

/** The cooldown starts up to this long into the Burst (s) */
const MOST_DELAY = 1.7

/** The numbers of a talent that are the same at every level: its cooldown is one of them */
const fixedNumbers = (key: CharacterKey) => {
  const { burst = [] } =
    (
      allStats.char.skillParam as Partial<
        Record<CharacterKey, { burst?: number[][] }>
      >
    )[key] ?? {}
  return burst.filter((row) => row.every((v) => v === row[0])).map(([v]) => v)
}

// (the Travelers' talents are not in it by element; Mavuika's Burst needs Fighting Spirit)
const keys = (Object.keys(kitModels) as CharacterKey[]).filter(
  (key) => fixedNumbers(key).length && key !== 'Mavuika'
)

describe('Burst cooldowns', () => {
  it('are known for nearly every kit', () => {
    expect(keys.length).toBeGreaterThan(100)
  })

  it.each(keys)('%s', (key) => {
    const [first, second] = play(`${key} Q W0.1 Q`, [key]).actions.filter(
      ({ text }) => text.startsWith('Q')
    )
    const gap = (second.start - first.start) / 60
    expect(
      fixedNumbers(key).filter((s) => gap > s - 0.02 && gap < s + MOST_DELAY),
      `${gap} s, of ${fixedNumbers(key)}`
    ).not.toEqual([])
  })
})
