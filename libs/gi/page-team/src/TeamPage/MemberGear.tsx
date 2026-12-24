import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  type ArtifactSetKey,
  allArtifactSlotKeys,
} from '@genshin-optimizer/gi/consts'
import type { BuildTc, ICachedWeapon } from '@genshin-optimizer/gi/db'
import { useBuildTc, useDatabase } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  ArtifactFace,
  EmptyGearFace,
  GearRatingLine,
  piecesKnown,
  tcPieces,
  WeaponFace,
} from '@genshin-optimizer/gi/ui'
import { alpha, Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { tcGear } from '../Benchmark/rating'
import { TcSubstats } from '../CharacterDisplay/Build/TcGear'
import { GearTiles } from '../CharacterDisplay/GearTiles'
import { SetLine, wornSets } from '../SetLine'
import { type } from '../TeamOptimize/ui'

/** What a member's build wears: its weapon and pieces with their stats, then its sets */
export function MemberGear({ member }: { member: TeamOptMember }) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { artifactIds, weaponId, isTc, loadoutDatum } = member
  const buildTc = useBuildTc(isTc ? loadoutDatum.buildTcId : '')
  if (isTc && buildTc) return <TcMemberGear buildTc={buildTc} />
  const pieces = allArtifactSlotKeys.map((slotKey) => {
    const id = artifactIds[slotKey]
    return { slotKey, art: id ? database.arts.get(id) : undefined }
  })
  const worn = pieces.some(({ art }) => art)
  return (
    <Gear
      weapon={database.weapons.get(weaponId)}
      sets={worn ? wornSets(pieces.map(({ art }) => art)) : undefined}
      rating={worn && <GearRatingLine arts={pieces.map(({ art }) => art)} />}
    >
      {worn ? (
        pieces.map(({ slotKey, art }) =>
          art ? (
            <ArtifactFace key={slotKey} art={art} label="" />
          ) : (
            <EmptyGearFace key={slotKey} slotKey={slotKey} />
          )
        )
      ) : (
        <Box
          sx={{
            gridColumn: 'span 2',
            display: 'grid',
            placeItems: 'center',
            minHeight: 60,
            borderRadius: '12px',
            border: `1px dashed ${alpha(giTokens.parchment, 0.16)}`,
            ...type.label,
          }}
        >
          {t('teamPage.noArtifacts', 'No artifacts yet')}
        </Box>
      )}
    </Gear>
  )
}

/** A theorycraft build's: its substats in total where the pieces' own are not known */
function TcMemberGear({ buildTc }: { buildTc: BuildTc }) {
  const { artifact, weapon: tcWeapon, directStats } = buildTc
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
  const sets = (
    Object.entries(artifact.sets) as [ArtifactSetKey, number][]
  ).filter(([, n]) => directStats || n >= 2)
  const rated = tcGear(buildTc)
  return (
    <Gear
      weapon={weapon}
      sets={sets}
      rating={rated && <GearRatingLine arts={rated} />}
      foot={
        // (stats typed in are the card's own stats, under this)
        !directStats && !piecesKnown(pieces) && <TcSubstats buildTc={buildTc} />
      }
    >
      {!directStats &&
        allArtifactSlotKeys.map((slotKey) => (
          <ArtifactFace key={slotKey} art={pieces[slotKey]} label="" />
        ))}
    </Gear>
  )
}

function Gear({
  weapon,
  sets,
  rating,
  children,
  foot,
}: {
  weapon: ICachedWeapon | undefined
  /** Undefined: no pieces to have sets of */
  sets: [ArtifactSetKey, number][] | undefined
  /** How good its pieces are */
  rating?: ReactNode
  children?: ReactNode
  foot?: ReactNode
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
      <GearTiles>
        {weapon && <WeaponFace weapon={weapon} label="" />}
        {children}
      </GearTiles>
      {(sets || rating) && (
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: 2,
            rowGap: 0.5,
          }}
        >
          {rating}
          {sets?.map(([setKey, n]) => (
            <SetLine key={setKey} setKey={setKey} n={n} />
          ))}
          {sets && !sets.length && (
            <Typography sx={type.label}>
              {t('teamPage.noSet', 'No set effect')}
            </Typography>
          )}
        </Box>
      )}
      {foot}
    </Box>
  )
}
