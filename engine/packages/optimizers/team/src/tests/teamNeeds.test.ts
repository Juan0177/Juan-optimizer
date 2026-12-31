/** Teams whose requirements only a few ways to give out the pieces meet */

import { notEmpty } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { beforeEach, describe, expect, it } from 'vitest'
import { optimizeTeam } from '../solve'
import { clearTeamOptSolveMemo } from '../solveMemo'
import { copyState } from '../teamState'
import type { SmallTeamOptions } from './smallTeam'
import { members, numbers, smallTeam, statFilter } from './smallTeam'

const DEALS = 60
const everyone = ['Flins', 'Ineffa', 'Sucrose'] as const
const weapons = ['StaffOfHoma', 'TheWidsith'] as const

const asking = (needs: Partial<Record<CharacterKey, number>>) =>
  Object.fromEntries(
    Object.entries(needs).map(([key, value]) => [
      key,
      { statFilters: statFilter('enerRech_', value) },
    ])
  )

/** The Energy Recharge of `who` in the best of some deals of the pieces: what the team can have */
function needsOfADeal(
  seed: number,
  who: readonly CharacterKey[],
  options: SmallTeamOptions
) {
  const { request, setup } = smallTeam(seed, {
    ...options,
    configs: asking(Object.fromEntries(who.map((key) => [key, 900]))),
  })
  const next = numbers(seed * 31 + who.length)
  const arts = request.database.arts.values
  let best: number[] = []
  for (let deal = 0; deal < DEALS; deal++) {
    const state = copyState(setup.state)
    for (const slotKey of allArtifactSlotKeys) {
      const ids = arts
        .filter((art) => art.slotKey === slotKey)
        .map(({ id }) => ({ id, at: next() }))
        .sort((a, b) => a.at - b.at)
      for (const [m, key] of members.entries())
        state.builds[key]![slotKey] = ids[m].id
    }
    const { shortfalls } = setup.settledIn(state)!
    const has = who.map((key) => shortfalls![key]![0].value * 100)
    if (!best.length || Math.min(...has) > Math.min(...best)) best = has
  }
  return Object.fromEntries(
    who.map((key, i) => [key, Math.floor(best[i] * 10) / 10])
  )
}

describe('requirements that take several trades at once to meet', () => {
  beforeEach(() => clearTeamOptSolveMemo())

  const cases: [string, readonly CharacterKey[], number[], SmallTeamOptions][] =
    [
      ['of everyone', everyone, [14, 37], {}],
      ['of everyone, weapons too', everyone, [8, 19], { weapons }],
      ['with pieces nobody wears', everyone, [11, 19, 40], { spare: 1 }],
      ['of two members', ['Ineffa', 'Sucrose'], [20, 43], { spare: 1 }],
    ]
  for (const [name, who, seeds, options] of cases)
    it(`are met: ${name}`, async () => {
      const missed: string[] = []
      for (const seed of seeds) {
        const needs = needsOfADeal(seed, who, options)
        clearTeamOptSolveMemo()
        const { request } = smallTeam(seed, {
          ...options,
          configs: asking(needs),
        })
        const result = await optimizeTeam(request).catch(() => undefined)
        if (!result || Object.values(result.after.unmet).flat().length)
          missed.push(`${seed}: ${JSON.stringify(needs)}`)
        const worn = Object.values(result?.builds ?? {}).flatMap((build) =>
          Object.values(build ?? {}).filter(notEmpty)
        )
        expect(new Set(worn).size).toBe(worn.length)
      }
      expect(missed).toEqual([])
    })
})
