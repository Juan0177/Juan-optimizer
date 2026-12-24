// juanlab: find the best teams, the attacks Team optimize is expected to keep of a team
import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { TEAM_OPT_MAX_ATTACKS } from '@genshin-optimizer/gi/db'
import { expect, it } from 'vitest'
import { mayLoseAttacks, storedAttacks } from './storedAttacks'

const result = (attacks: Partial<TeamOptAttack>[]) =>
  ({
    builds: { Zhongli: { weapon: { key: 'BlackTassel' }, sets: {} } },
    played: {
      attacks: {
        Zhongli: attacks.map((a) => ({
          path: ['burst', 'dmg'],
          hits: 1,
          hitMode: 'avgHit',
          ...a,
        })),
      },
    },
  }) as unknown as KqmResult
const state = (item: string, value = 'on') => ({
  states: [{ owner: 'Zhongli' as const, path: [item, 'x'], value }],
})
const distinct = (n: number) =>
  result(Array.from({ length: n }, (_, i) => state('BlackTassel', `${i}`)))

it('counts once those equal but for gear nobody has, one without any too', () => {
  expect(
    storedAttacks(
      result([
        { states: [] },
        state('SongOfStillness'),
        state('Instructor'),
        state('BlackTassel'),
      ]),
      'Zhongli'
    )
  ).toBe(2)
})

it('warns from a little under what Team optimize keeps: the count is an estimate', () => {
  const warned = (n: number) => mayLoseAttacks(distinct(n), 'Zhongli')
  expect(warned(TEAM_OPT_MAX_ATTACKS + 1)).toBe(true)
  // (44 counted of a member that had 48)
  expect(warned(Math.ceil((TEAM_OPT_MAX_ATTACKS * 44) / 48))).toBe(true)
  expect(warned(300)).toBe(false)
})
