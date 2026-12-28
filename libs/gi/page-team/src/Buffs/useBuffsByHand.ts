import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptBuffState } from '@genshin-optimizer/gi/db'
import { useTeam } from '@genshin-optimizer/gi/db-ui'
import { useMemo } from 'react'

/** The buffs set by hand for a member's pages: the same list until one of them changes */
export function useBuffsByHand(teamId: string, characterKey: CharacterKey) {
  const all = useTeam(teamId, (team) => team?.buffsByHand)
  const saved = JSON.stringify(all?.[characterKey] ?? [])
  return useMemo(() => JSON.parse(saved) as TeamOptBuffState[], [saved])
}
