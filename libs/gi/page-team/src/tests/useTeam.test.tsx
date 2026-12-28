// @vitest-environment jsdom

import { DatabaseContext, useTeam } from '@genshin-optimizer/gi/db-ui'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { expect, it } from 'vitest'
import {
  replayTeam,
  withMemoryLocalStorage,
} from '../TeamOptimize/tests/replayTeam'

withMemoryLocalStorage()

it('draws again only when the part of the team it reads changes', () => {
  const { database, teamId } = replayTeam(['Bennett', 'Sucrose'], '')
  let draws = 0
  const { result, rerender } = renderHook(
    ({ part }: { part: 'name' | 'teamOpt' }) => {
      draws++
      return useTeam(teamId, (team) => team?.[part])
    },
    {
      initialProps: { part: 'name' },
      wrapper: ({ children }: { children: ReactNode }) => (
        <DatabaseContext.Provider value={{ database } as never}>
          {children}
        </DatabaseContext.Provider>
      ),
    }
  )
  const rename = (name: string) =>
    act(() => {
      database.teams.set(teamId, { name })
    })
  rename('one')
  expect(result.current).toBe('one')
  const before = draws
  act(() => {
    database.teams.set(teamId, { description: 'other' })
  })
  expect(draws).toBe(before)

  // (another part: as saved now, also what was saved while it was not read)
  rerender({ part: 'teamOpt' })
  expect(result.current).toBe(database.teams.get(teamId)?.teamOpt)
  rename('two')
  rerender({ part: 'name' })
  expect(result.current).toBe('two')
  rename('three')
  expect(result.current).toBe('three')
})

it('lets go of a deleted team that what it reads counts on', () => {
  const { database, teamId } = replayTeam(['Bennett', 'Sucrose'], '')
  const { result } = renderHook(
    () => ({
      team: useTeam(teamId),
      // (gone from the page as soon as the team is)
      members: useTeam(teamId, (team) => {
        if (!team) throw new Error('No team')
        return team.loadoutData
      }),
    }),
    {
      wrapper: function Page({ children }: { children: ReactNode }) {
        return (
          <DatabaseContext.Provider value={{ database } as never}>
            <WhileThere teamId={teamId}>{children}</WhileThere>
          </DatabaseContext.Provider>
        )
      },
    }
  )
  expect(result.current.members).toHaveLength(4)
  act(() => {
    expect(() => database.teams.remove(teamId)).not.toThrow()
  })
  expect(database.teams.get(teamId)).toBeUndefined()
})

function WhileThere({
  teamId,
  children,
}: {
  teamId: string
  children: ReactNode
}) {
  return useTeam(teamId) ? children : null
}
