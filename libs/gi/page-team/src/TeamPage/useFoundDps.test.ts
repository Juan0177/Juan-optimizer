/** Team optimize's last result on the Team page: told while it beats the gear the team wears */
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { act, cleanup, renderHook } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  damageInputsKey,
  inventoryRequirementsKey,
} from '../TeamOptimize/useTeamOpt'
import { InApp } from '../tests/openTeam'
import { teamWithRun } from '../tests/teamWithRun'
import { useFoundDps } from './useFoundDps'

afterEach(cleanup)

/** Its last result as the Team page tells it */
function found(...run: Parameters<typeof teamWithRun>) {
  const { database, teamId, huTao, weapon, flower, worn } = teamWithRun(...run)
  const { result: shown, rerender } = renderHook(
    ({ dps }: { dps: number | undefined }) =>
      useFoundDps(
        teamId,
        {
          requirementsKey: inventoryRequirementsKey(database, teamId),
          inputsKey: damageInputsKey(database, teamId),
        },
        dps
      ),
    {
      initialProps: { dps: 100_000 as number | undefined },
      wrapper: ({ children }) => createElement(InApp, { database, children }),
    }
  )
  const wear = (weaponId: string, flowerId: string) =>
    act(() => {
      database.weapons.set(weaponId, { location: 'HuTao' })
      database.arts.set(flowerId, { location: 'HuTao' })
    })
  return {
    database,
    teamId,
    huTao,
    weapon,
    flower,
    worn,
    shown,
    rerender,
    wear,
  }
}

describe('what Team optimize found, on the Team page', () => {
  it('is told while the team does less', () => {
    const { shown, rerender } = found()
    expect(shown.current).toBe(120_000)
    rerender({ dps: undefined })
    expect(shown.current).toBeUndefined()
    rerender({ dps: 119_999 })
    expect(shown.current).toBeUndefined()
    rerender({ dps: 130_000 })
    expect(shown.current).toBeUndefined()
  })

  it('is not told while it takes leveling artifacts', () => {
    expect(found({ assumeMaxMain: true }, 20).shown.current).toBe(120_000)
    expect(found({ assumeMaxMain: true }, 16).shown.current).toBeUndefined()
    expect(found({ assumeMaxMain: false }, 16).shown.current).toBe(120_000)
  })

  it('stays when members change places, and is back with one who left', () => {
    const { database, teamId, shown, rerender } = found()
    const [first, second, ...rest] = database.teams.get(teamId)!.loadoutData
    const lineUp = (loadoutData: (typeof first)[]) => {
      act(() => {
        database.teams.set(teamId, { loadoutData })
      })
      rerender({ dps: 100_000 })
      return shown.current
    }
    expect(lineUp([second, first, ...rest])).toBe(120_000)
    expect(lineUp([undefined, second, ...rest])).toBeUndefined()
    expect(lineUp([first, second, ...rest])).toBe(120_000)
  })

  it('goes once its gear is worn, and is back when that is undone', () => {
    const { shown, rerender, wear, huTao, weapon, flower } = found()
    wear(weapon, flower)
    rerender({ dps: 120_000 })
    expect(shown.current).toBeUndefined()
    wear(huTao.weaponId, huTao.artifactIds.flower)
    rerender({ dps: 100_000 })
    expect(shown.current).toBe(120_000)
  })

  it.each<[string, (team: ReturnType<typeof found>) => void]>([
    [
      'a talent level',
      ({ database }) =>
        database.chars.set('HuTao', {
          talent: { auto: 9, skill: 10, burst: 9 },
        }),
    ],
    [
      'the enemy',
      ({ database, teamId }) =>
        database.teams.set(teamId, (team) => {
          team.enemyOverride.enemyLevel = 110
        }),
    ],
    [
      'the rotation’s length',
      ({ database, teamId }) =>
        database.teams.set(teamId, (team) => {
          team.teamOpt!.rotationTime = 25
        }),
    ],
    [
      'the members',
      ({ database, teamId }) =>
        database.teams.set(teamId, (team) => {
          team.loadoutData[1] = undefined
        }),
    ],
    [
      'a piece it is made of',
      ({ database, flower }) => database.arts.remove(flower),
    ],
    [
      'the gear worn, to other than either',
      ({ database, huTao }) => {
        for (const slot of allArtifactSlotKeys.slice(1, 2))
          database.arts.new({
            ...database.arts.get(huTao.artifactIds[slot])!,
            location: 'HuTao',
          })
      },
    ],
  ])('is not told after a change of %s', (_, change) => {
    const team = found()
    act(() => change(team))
    team.rerender({ dps: 100_000 })
    expect(team.shown.current).toBeUndefined()
  })
})
