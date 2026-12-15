import type { TeamOptSession } from '@genshin-optimizer/engine/optimizers/team'
import { useCallback, useRef } from 'react'
import type { TeamOptRunState } from './useTeamOptRun'

type Done = Extract<TeamOptRunState, { type: 'done' }>

/**
 * A result's session getter: the same function while its builds and weapons stay the same (the
 * run state changes as rankings stream in), as the session itself is (`useTeamOptRun`'s
 * `sessionOf`). What the inspector keeps its worked picks by.
 */
export function useResultSession(
  result: Done | undefined,
  sessionOf: (run: Done) => Promise<TeamOptSession | undefined>
) {
  const latest = useRef(result)
  latest.current = result
  const builds = result?.result.builds
  const weapons = result?.result.weapons
  return useCallback(
    () =>
      latest.current ? sessionOf(latest.current) : Promise.resolve(undefined),
    [builds, weapons, sessionOf]
  )
}
