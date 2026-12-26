import {
  followAssumedRotation,
  memberPage,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { startTransition, useEffect, useState } from 'react'
import { whenIdle } from '../whenIdle'
import type { MemberBuffs } from './memberBuffs'
import { memberBuffs, reactionsOf } from './memberBuffs'

/**
 * What its team gives each member, one member at a time while the page is idle: the last ones stay
 * until then
 */
export function useMemberBuffs(teamId: string, teamData: TeamData | undefined) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [buffs, setBuffs] = useState<
    Partial<Record<CharacterKey, MemberBuffs>>
  >({})
  useEffect(() => {
    if (!teamData) return undefined
    let cancel = () => {}
    let shown: string | undefined
    const start = () => {
      cancel()
      cancel = whenIdle(() => {
        const members = teamOptMembers(database, teamId)
        const keys = members.map((m) => m.characterKey)
        // (the team is saved for much that says nothing about its buffs)
        const now = JSON.stringify(
          keys.map((key) => {
            const page = memberPage(database, teamId, key)
            return (
              page && [
                page.conditionals,
                page.teamConditional,
                page.onField,
                reactionsOf(database, teamId, key),
              ]
            )
          })
        )
        if (now === shown) return
        // (stopped halfway, some members have the new ones)
        shown = undefined
        const next = (i: number) => {
          const member = members[i]
          if (!member) {
            shown = now
            return
          }
          const own = memberBuffs(database, teamId, gender, member, keys)
          startTransition(() =>
            setBuffs((all) => ({ ...all, [member.characterKey]: own }))
          )
          cancel = whenIdle(() => next(i + 1), 400)
        }
        next(0)
      }, 400)
    }
    start()
    const unfollow = [
      database.teams.follow(teamId, start),
      followAssumedRotation(database, teamId, start),
    ]
    return () => {
      cancel()
      for (const stop of unfollow) stop()
    }
  }, [database, teamId, gender, teamData])
  return buffs
}
