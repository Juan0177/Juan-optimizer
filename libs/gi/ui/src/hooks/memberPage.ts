import type {
  followAssumedRotation,
  MemberPage,
  memberPage,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { useContext } from 'react'
import { BuffsByHandContext } from '../context'

interface MemberPages {
  memberPage: typeof memberPage
  followAssumedRotation: typeof followAssumedRotation
}
let pages: MemberPages | undefined

/**
 * How a member's own pages count its team, given by the team's pages: the rotation code it is from
 * is not loaded for the others
 */
export function provideMemberPages(provided: MemberPages) {
  pages = provided
}

/** `memberPage` where the team's pages are open, else undefined (the members' switches count) */
export const memberPageOf = (
  ...args: Parameters<typeof memberPage>
): ReturnType<typeof memberPage> => pages?.memberPage(...args)

/** Calls back when what `memberPageOf` goes by changes, but for the database (`followAssumedRotation`) */
export const followMemberPages = (
  ...args: Parameters<typeof followAssumedRotation>
) => pages?.followAssumedRotation(...args) ?? (() => {})

/** Whose page is open, and its data */
export interface OpenMember {
  teamId: string
  characterKey: CharacterKey
  data: UIData
}
const known = new WeakMap<UIData, { page: MemberPage | undefined }>()
/** The open member's page, worked out once for its data */
export function useOpenMemberPage({ teamId, characterKey, data }: OpenMember) {
  const database = useDatabase()
  const byHand = useContext(BuffsByHandContext)
  let kept = known.get(data)
  if (!kept)
    known.set(
      data,
      (kept = {
        page: memberPageOf(
          database,
          teamId,
          characterKey,
          byHand ? undefined : []
        ),
      })
    )
  return kept.page
}
