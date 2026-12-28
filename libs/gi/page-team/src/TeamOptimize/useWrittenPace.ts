import { previewRotation } from '@genshin-optimizer/engine/optimizers/team'
import type { SimGear } from '@genshin-optimizer/engine/sim'
import { firstRotations } from '@genshin-optimizer/engine/sim'
import type {
  PlayedPace,
  TeamDataOverrides,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import { writtenPace, writtenSeconds } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { useEffect, useMemo, useRef, useState } from 'react'
import { tabBurstEvery, useMemberNames, useSimTeam } from './rotationReplay'
import {
  rotationIdOf,
  useAppliedRotation,
  useRotationSettings,
} from './rotationStore'
import { timelinePlay } from './timelinePlay'

/**
 * The pace (`rotationPace`) of a tab's written rotation, played again for a saved time that came
 * without it. None when it plays in another time than the one saved: that is of another play.
 */
export function useWrittenPace({
  teamId,
  members,
  kqm,
  kqmBuilds,
  gear,
  overrides,
  seconds,
  enabled,
}: {
  teamId: string
  members: TeamOptMember[]
  kqm?: TeamOptKqm
  kqmBuilds?: Parameters<typeof useSimTeam>[2]
  /** The weapons and sets of the result shown, where the team wears others */
  gear?: Partial<Record<CharacterKey, SimGear>>
  overrides?: TeamDataOverrides
  /** The average length saved */
  seconds: number
  enabled: boolean
}): PlayedPace | undefined {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const rid = rotationIdOf(teamId, kqm)
  const text = useAppliedRotation(rid)
  const { opener, timing, frameData } = useRotationSettings(rid)
  const own = useSimTeam(members, kqm, kqmBuilds)
  const names = useMemberNames(members)
  const isWanted =
    enabled && !!text.trim() && (firstRotations(timing) ?? 0) >= 2
  const burstEvery = isWanted
    ? tabBurstEvery(database, teamId, !!kqm)
    : undefined
  const team = gear ? { ...own, gear: { ...own.gear, ...gear } } : own
  const play = { text, opener, timing, frameData, team, burstEvery }
  const key = isWanted
    ? JSON.stringify([teamId, gender, !!kqm, names, play])
    : ''
  const args = useRef({ ...play, kqm: !!kqm, names, members, overrides })
  args.current = { ...play, kqm: !!kqm, names, members, overrides }
  const [played, setPlayed] = useState<{
    key: string
    seconds?: number
    pace?: PlayedPace
  }>()
  useEffect(() => {
    if (!key) return undefined
    let cancelled = false
    const id = setTimeout(
      () =>
        void previewRotation(
          {
            ...timelinePlay({ ...args.current, database, teamId, gender }),
            timelineOnly: true,
          },
          () => cancelled
        )
          .then((next) => {
            const result = next?.result
            if (cancelled || !result) return
            setPlayed({
              key,
              seconds: writtenSeconds(result),
              pace: writtenPace(
                result,
                args.current.members.map((m) => m.characterKey)
              ),
            })
          })
          .catch(() => undefined),
      0
    )
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [key, database, teamId, gender])
  return useMemo(
    () =>
      key &&
      played?.key === key &&
      played.seconds !== undefined &&
      Math.abs(played.seconds - seconds) < 0.06
        ? played.pace
        : undefined,
    [key, played, seconds]
  )
}
