import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  type ArtifactSetKey,
  allArtifactSlotKeys,
} from '@genshin-optimizer/gi/consts'
import type { BuildTc, ICachedWeapon } from '@genshin-optimizer/gi/db'
import { useBuildTc, useDatabase } from '@genshin-optimizer/gi/db-ui'
import { ArtifactCardPico, tcPieces } from '@genshin-optimizer/gi/ui'
import { Box } from '@mui/material'
import { useMemo } from 'react'
import { TcTotals } from '../CharacterDisplay/Build/TcGear'
import { SetLine } from '../SetLine'
import { hairline, tokens } from '../TeamOptimize/ui'
import { WeaponCard } from './WeaponCard'

/** What a member's build wears: its five pieces at a glance, then its weapon */
export function MemberGear({ member }: { member: TeamOptMember }) {
  const database = useDatabase()
  const { artifactIds, weaponId, isTc, loadoutDatum } = member
  const buildTc = useBuildTc(isTc ? loadoutDatum.buildTcId : '')
  if (isTc && buildTc) return <TcMemberGear buildTc={buildTc} />
  const weapon = database.weapons.get(weaponId)
  return (
    <>
      <Pieces
        artOf={(slotKey) => database.arts.get(artifactIds[slotKey] ?? '')}
      />
      {weapon && <WeaponCard weapon={weapon} />}
    </>
  )
}

function Pieces({
  artOf,
}: {
  artOf: (
    slotKey: (typeof allArtifactSlotKeys)[number]
  ) => Parameters<typeof ArtifactCardPico>[0]['artifactObj']
}) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
        gap: 0.75,
        // (its place is kept while the picture loads)
        '& img[class^="grad-"]': { width: '100%', aspectRatio: '1' },
      }}
    >
      {allArtifactSlotKeys.map((slotKey) => (
        <ArtifactCardPico
          key={slotKey}
          slotKey={slotKey}
          artifactObj={artOf(slotKey)}
          hideMaxLevel
        />
      ))}
    </Box>
  )
}

/** A theorycraft build's: its sets and stats where they were typed in */
function TcMemberGear({
  buildTc: { artifact, weapon: tcWeapon, directStats },
}: {
  buildTc: BuildTc
}) {
  const pieces = useMemo(() => tcPieces(artifact), [artifact])
  const weapon = useMemo(
    () =>
      ({
        id: 'tc:weapon',
        ...tcWeapon,
        location: '',
        lock: false,
      }) as ICachedWeapon,
    [tcWeapon]
  )
  return (
    <>
      {directStats ? (
        <Box
          sx={{
            display: 'grid',
            gap: 1,
            p: 1.25,
            borderRadius: tokens.radius.inset,
            bgcolor: tokens.panel,
            border: hairline,
          }}
        >
          {(Object.entries(artifact.sets) as [ArtifactSetKey, number][]).map(
            ([setKey, n]) => (
              <SetLine key={setKey} setKey={setKey} n={n} />
            )
          )}
          <TcTotals stats={directStats.totals} />
        </Box>
      ) : (
        <Pieces artOf={(slotKey) => pieces[slotKey]} />
      )}
      <WeaponCard weapon={weapon} />
    </>
  )
}
