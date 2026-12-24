// @vitest-environment jsdom
/** A result stays with the line-up it was found for */
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { InApp } from '../tests/openTeam'
import { teamWithRun } from '../tests/teamWithRun'
import { runInputsChanged, runSettingsChanged } from './runCurrent'
import { teamRoster } from './runScope'
import { inventoryRequirementsKey } from './useTeamOpt'
import { useTeamOptRun } from './useTeamOptRun'

afterEach(cleanup)

function opened(settings?: Partial<TeamOpt>) {
  const { database, teamId } = teamWithRun(settings)
  const { result } = renderHook(() => useTeamOptRun(teamId), {
    wrapper: ({ children }) => <InApp database={database}>{children}</InApp>,
  })
  const [first, second, ...rest] = database.teams.get(teamId)!.loadoutData
  const lineUp = (loadoutData: (typeof first)[]) =>
    act(() => {
      database.teams.set(teamId, { loadoutData })
    })
  const shown = () => {
    const { state } = result.current
    return state.type === 'done' ? state : undefined
  }
  return { database, teamId, first, second, rest, lineUp, shown }
}

it('is back with a member who left, and saved meanwhile', () => {
  const { database, teamId, first, second, rest, lineUp, shown } = opened()
  expect(shown()?.savedAt).toBe(1)
  lineUp([undefined, second, ...rest])
  expect(shown()).toBeUndefined()
  expect(database.teamOptResults.getRun(teamId)?.savedAt).toBe(1)
  lineUp([first, second, ...rest])
  expect(shown()?.savedAt).toBe(1)
})

it('is as current as before once members changed places', () => {
  const { database, teamId, first, second, rest, lineUp, shown } = opened()
  lineUp([second, first, ...rest])
  const run = shown()!
  expect(run.roster).toBe(teamRoster(database, teamId))
  expect(run.requirementsKey).toBe(inventoryRequirementsKey(database, teamId))
  expect(runInputsChanged(database, teamId, run)).toBe(false)
  // (who is at which level still tells the two apart)
  act(() => {
    database.chars.set('HuTao', { constellation: 6 })
  })
  expect(runInputsChanged(database, teamId, shown()!)).toBe(true)
})

it('is as current with attacks entered by hand: the same member is on the field for them', () => {
  const { database, teamId, shown } = opened({
    attacks: {
      HuTao: [{ path: ['burst', 'dmg'], hits: 1, hitMode: 'avgHit' }],
    },
  })
  const changed = () =>
    runSettingsChanged(
      database,
      teamId,
      shown()!,
      database.teams.get(teamId)!.teamOpt!
    )
  for (const onField of ['HuTao', undefined]) {
    act(() => {
      database.teams.moveMembers(teamId, [1, 0, 2, 3])
    })
    expect(database.teams.get(teamId)!.teamOpt!.onField).toBe(onField)
    expect(changed()).toBe(false)
  }
  act(() => {
    database.teams.set(teamId, (team) => {
      team.teamOpt = { ...team.teamOpt!, onField: 'Bennett' }
    })
  })
  expect(changed()).toBe(true)
})
