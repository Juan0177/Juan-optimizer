import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptBuffState } from '@genshin-optimizer/gi/db'
import { useTeam } from '@genshin-optimizer/gi/db-ui'
import { BuffsByHandContext } from '@genshin-optimizer/gi/ui'
import { useContext, useMemo } from 'react'

/**
 * The buffs set by hand for a member's Optimize tab, none on its other pages: the same list until
 * one of them changes
 */
export function useBuffsByHand(teamId: string, characterKey: CharacterKey) {
  const count = useContext(BuffsByHandContext)
  const all = useTeam(teamId)?.buffsByHand
  const saved = JSON.stringify((count && all?.[characterKey]) || [])
  return useMemo(() => JSON.parse(saved) as TeamOptBuffState[], [saved])
}
