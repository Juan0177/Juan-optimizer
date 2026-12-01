import { artifactAsset } from '@genshin-optimizer/gi/assets'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type {
  BuildTc,
  ICachedArtifact,
  ICachedWeapon,
} from '@genshin-optimizer/gi/db'
import {
  ArtifactCardPico,
  ArtifactSetName,
  ArtifactSetTooltip,
  WeaponName,
} from '@genshin-optimizer/gi/ui'
import { Box, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { mainStatCaption } from './format'
import { numSx, pieceCaptionSx, type } from './ui'
import { WeaponThumb } from './WeaponThumb'

/**
 * A theorycraft build's pieces as artifacts to show: each slot's rarity, level and main stat, its
 * set from the build's sets in slot order (4 + the off-piece, or 2 + 2 + the off-piece, which
 * shows the first set)
 */
export function tcPieces(
  artifact: BuildTc['artifact']
): Record<ArtifactSlotKey, ICachedArtifact> {
  const order = (Object.entries(artifact.sets) as [ArtifactSetKey, number][])
    .sort(([, a], [, b]) => b - a)
    .flatMap(([key, n]) => Array<ArtifactSetKey>(n).fill(key))
  return Object.fromEntries(
    allArtifactSlotKeys.map((slotKey, i) => {
      const { rarity, level, statKey } = artifact.slots[slotKey]
      return [
        slotKey,
        {
          id: `tc:${slotKey}`,
          setKey: order[i] ?? order[0],
          slotKey,
          rarity,
          level,
          mainStatKey: statKey,
          substats: [],
          unactivatedSubstats: [],
          location: '',
          lock: false,
        } as unknown as ICachedArtifact,
      ]
    })
  ) as Record<ArtifactSlotKey, ICachedArtifact>
}

/**
 * A theorycraft build laid out as Team optimize's result cards show a member's gear: its five
 * pieces (set, level, main stat), its weapon, its sets. Pieces without a set show none.
 */
export function TcBuildGear({
  buildTc,
  weaponFirst = false,
}: {
  buildTc: Pick<BuildTc, 'artifact' | 'weapon' | 'directStats'>
  weaponFirst?: boolean
}) {
  const { t } = useTranslation('page_team')
  const sets = (
    Object.entries(buildTc.artifact.sets) as [ArtifactSetKey, number][]
  ).filter(([, n]) => buildTc.directStats || n >= 2)
  const pieces =
    sets.length && !buildTc.directStats ? tcPieces(buildTc.artifact) : undefined
  const weapon = {
    id: 'tc:weapon',
    ...buildTc.weapon,
    location: '',
    lock: false,
  } as ICachedWeapon
  const artifacts = buildTc.directStats ? (
    <Typography variant="caption" color="text.secondary">
      {t('teamOpt.directStats.build', 'Direct stats')}
    </Typography>
  ) : (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
        gap: 0.5,
      }}
    >
      {allArtifactSlotKeys.map((slotKey) => {
        const piece = pieces?.[slotKey]
        return (
          <Box key={slotKey} sx={{ minWidth: 0 }}>
            <ArtifactCardPico
              artifactObj={piece}
              slotKey={slotKey}
              hideMaxLevel
              hideMainStat
            />
            {piece && (
              <Typography noWrap sx={pieceCaptionSx}>
                {mainStatCaption(piece.mainStatKey, t)}
              </Typography>
            )}
          </Box>
        )
      })}
    </Box>
  )
  const equipment = (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          minWidth: 0,
          minHeight: weaponFirst ? 54 : undefined,
        }}
      >
        <WeaponThumb weapon={weapon} highlight={false} showRefinement={false} />
        <Box sx={{ minWidth: 0 }}>
          <Typography
            sx={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.35 }}
            noWrap={!weaponFirst}
          >
            <WeaponName weaponKey={weapon.key} />
          </Typography>
          <Typography
            sx={{
              ...type.label,
              ...numSx,
              fontWeight: 400,
              lineHeight: 1.35,
            }}
          >
            {t('teamOpt.weapons.levelRef', {
              defaultValue: 'Lv. {{level}} · R{{refinement}}',
              level: weapon.level,
              refinement: weapon.refinement,
            })}
          </Typography>
        </Box>
      </Box>
      {sets.map(([setKey, n]) => (
        <ArtifactSetTooltip key={setKey} setKey={setKey} numInSet={n}>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              alignSelf: 'flex-start',
              maxWidth: '100%',
              cursor: 'default',
            }}
          >
            <Box
              component="img"
              src={artifactAsset(setKey, 'flower')}
              alt=""
              sx={{ width: 18, height: 18, flexShrink: 0 }}
            />
            <Typography
              sx={{ ...type.label, fontWeight: 400, ...numSx }}
              noWrap={!weaponFirst}
            >
              <Box
                component="span"
                sx={{ fontWeight: 650, color: 'text.primary' }}
              >
                {n}×
              </Box>{' '}
              <ArtifactSetName setKey={setKey} />
            </Typography>
          </Box>
        </ArtifactSetTooltip>
      ))}
    </Box>
  )
  return (
    <>
      {weaponFirst ? equipment : artifacts}
      {weaponFirst ? artifacts : equipment}
    </>
  )
}
