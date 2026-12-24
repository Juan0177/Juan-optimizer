import type { BareGear } from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { GearRatingContext } from '@genshin-optimizer/gi/ui'
import type { ReactNode } from 'react'
import { useMemo } from 'react'
import { ratingBy } from './rating'
import { useUsefulStats } from './usefulStats'

/** How a member's artifacts are rated: with the gear it has, or with `gear` (`GearRatingContext`) */
export function useGearRating(
  teamId: string,
  characterKey: CharacterKey,
  gear?: BareGear,
  wanted?: boolean
) {
  const useful = useUsefulStats(teamId, characterKey, gear, wanted)
  return useMemo(() => useful && ratingBy(useful), [useful])
}

/** For everything inside that shows this member's gear, or `gear` as the member would wear it */
export function GearRatingProvider({
  teamId,
  characterKey,
  gear,
  children,
}: {
  teamId: string
  characterKey: CharacterKey
  gear?: BareGear
  children: ReactNode
}) {
  return (
    <GearRatingContext.Provider
      value={useGearRating(teamId, characterKey, gear)}
    >
      {children}
    </GearRatingContext.Provider>
  )
}
