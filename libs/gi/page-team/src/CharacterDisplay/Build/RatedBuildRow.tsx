import { bareGear } from '@genshin-optimizer/engine/optimizers/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { GearRatingLine } from '@genshin-optimizer/gi/ui'
import type { ComponentProps } from 'react'
import { GearRatingProvider } from '../../Benchmark/GearRatingProvider'
import { BuildRow } from './BuildRow'

/** A build of the character's own gear, its artifacts rated as this member would wear them */
export function RatedBuildRow({
  teamId,
  characterKey,
  weaponId,
  artifactIds,
  ...props
}: {
  teamId: string
  characterKey: CharacterKey
  weaponId: string | undefined
  artifactIds: Partial<Record<ArtifactSlotKey, string>>
} & Omit<ComponentProps<typeof BuildRow>, 'rating'>) {
  const database = useDatabase()
  const arts = Object.values(artifactIds).map((id) => database.arts.get(id))
  return (
    <GearRatingProvider
      teamId={teamId}
      characterKey={characterKey}
      gear={bareGear(arts, database.weapons.get(weaponId))}
    >
      <BuildRow
        {...props}
        rating={arts.some(Boolean) && <GearRatingLine arts={arts} />}
      />
    </GearRatingProvider>
  )
}
