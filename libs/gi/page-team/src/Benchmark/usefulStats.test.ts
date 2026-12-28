/** Which substats count for a member, as its team's pages come to know them */
import { assumeRotation } from '@genshin-optimizer/engine/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { act, cleanup, renderHook } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { InApp } from '../tests/openTeam'
import { testTeam } from '../tests/testTeam'
import { AssumingRotation, useUsefulStats } from './usefulStats'

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('Worker', undefined)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const burst: TeamOpt['attacks'] = {
  HuTao: [{ path: ['burst', 'dmg'], hits: 1, hitMode: 'avgHit' }],
}
const crit = ['critRate_', 'critDMG_']

/** Hu Tao's, read as a page would */
function huTao({ assuming = false } = {}) {
  const { database, teamId, teamCharIdOf } = testTeam([
    { key: 'HuTao', weapon: 'DragonsBane', set: 'CrimsonWitchOfFlames' },
    { key: 'Bennett', weapon: 'FavoniusSword' },
  ])
  const { result } = renderHook(() => useUsefulStats(teamId, 'HuTao'), {
    wrapper: ({ children }) =>
      createElement(
        AssumingRotation.Provider,
        { value: assuming },
        createElement(InApp, { database, children })
      ),
  })
  return {
    database,
    teamId,
    shown: () => result.current,
    /** A change, seen before and after it is worked out */
    async change(make: () => void) {
      act(make)
      const before = result.current
      await act(() => vi.advanceTimersByTimeAsync(400))
      return { before, after: result.current }
    },
    target: (optimizationTarget: string[] | undefined) =>
      database.optConfigs.set(
        database.teamChars.get(teamCharIdOf('HuTao'))!.optConfigId,
        { optimizationTarget }
      ),
    play: (attacks: TeamOpt['attacks']) =>
      database.teams.set(teamId, { teamOpt: { ...initTeamOpt(), attacks } }),
  }
}

describe('the substats that count for a member', () => {
  it('are none without a target or a rotation, those of a target alone, and of the rotation where there is one', async () => {
    const { shown, change, target, play } = huTao()
    expect(shown()).toBeNull()

    const own = await change(() => target(['burst', 'dmg']))
    expect(own.after?.by).toBe('target')
    expect(own.after?.keys).toEqual(expect.arrayContaining(['atk_', ...crit]))

    // (what was known stays until the next is)
    const team = await change(() => play(burst))
    expect(team.before).toBe(own.after)
    expect(team.after?.by).toBe('team')

    expect((await change(() => play({}))).after?.by).toBe('target')
    expect((await change(() => target(undefined))).after).toBeNull()
  })

  it('are those of the rotation its pages assume for a team without one', async () => {
    const { database, teamId, shown, change } = huTao()
    expect(shown()).toBeNull()
    const assumed = await change(() =>
      assumeRotation(database, teamId, { attacks: burst })
    )
    expect(assumed.after?.by).toBe('assumed')
    expect(assumed.after?.keys).toEqual(expect.arrayContaining(crit))
  })

  it('are being worked out while that rotation is, not those of a target meanwhile', async () => {
    const { shown, change, target } = huTao({ assuming: true })
    expect(shown()).toBeUndefined()
    const own = await change(() => target(['burst', 'dmg']))
    expect(own.after).toBeUndefined()
  })

  it('are drawn anew only once other ones count', async () => {
    const { database, change, play } = huTao()
    const { after: first } = await change(() => play(burst))
    const [flower] = database.arts.values.filter((a) => a.slotKey === 'flower')
    const { after: second } = await change(() =>
      database.arts.set(flower.id, {
        substats: [{ key: 'critRate_', value: 3.9 }] as never,
      })
    )
    expect(second).toBe(first)
  })
})
