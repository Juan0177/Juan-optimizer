import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { useBuildTc, useDatabase } from '@genshin-optimizer/gi/db-ui'
import { GearRatingLine } from '@genshin-optimizer/gi/ui'
import type { SxProps, Theme } from '@mui/material'
import { GearRatingProvider } from './GearRatingProvider'
import { tcGear } from './rating'

/** How good the artifacts a member has now are, in a line */
export function MemberRatingLine({
  teamId,
  member: { characterKey, isTc, loadoutDatum, artifactIds },
  sx,
}: {
  teamId: string
  member: TeamOptMember
  sx?: SxProps<Theme>
}) {
  const database = useDatabase()
  const buildTc = useBuildTc(isTc ? loadoutDatum.buildTcId : '')
  const arts = Object.values(artifactIds).map((id) => database.arts.get(id))
  const gear = isTc ? buildTc && tcGear(buildTc) : arts.some(Boolean) && arts
  if (!gear) return null
  return (
    <GearRatingProvider teamId={teamId} characterKey={characterKey}>
      <GearRatingLine arts={gear} sx={sx} />
    </GearRatingProvider>
  )
}
