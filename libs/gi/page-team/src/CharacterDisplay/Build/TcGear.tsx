import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import { getUnitStr } from '@genshin-optimizer/common/util'
import {
  type ArtifactSetKey,
  allArtifactSlotKeys,
} from '@genshin-optimizer/gi/consts'
import type { BuildTc, ICachedWeapon } from '@genshin-optimizer/gi/db'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import {
  ArtifactFace,
  EmptyGearFace,
  mainStatCaption,
  piecesKnown,
  tcPieces,
  WeaponFace,
} from '@genshin-optimizer/gi/ui'
import { artFigureText } from '@genshin-optimizer/gi/util'
import type { SxProps, Theme } from '@mui/material'
import { Box } from '@mui/material'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { SetLine } from '../../SetLine'
import { numSx, type } from '../../TeamOptimize/ui'
import { GearTiles } from '../GearTiles'

/**
 * A theorycraft build's gear: its weapon, each piece's main stat and its substats summed; or, of
 * stats typed in, its weapon, sets and those stats
 */
export function TcGear({ buildTc }: { buildTc: BuildTc }) {
  const { weapon: tcWeapon, artifact, directStats } = buildTc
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
  const pieces = useMemo(() => tcPieces(artifact), [artifact])
  if (directStats)
    return (
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
        <WeaponFace
          weapon={weapon}
          label=""
          sx={{ flex: '0 1 200px', minWidth: 170 }}
        />
        <Box sx={{ flex: '1 1 260px', minWidth: 0, display: 'grid', gap: 1 }}>
          {(Object.entries(artifact.sets) as [ArtifactSetKey, number][]).map(
            ([setKey, n]) => (
              <SetLine key={setKey} setKey={setKey} n={n} />
            )
          )}
          <TcTotals stats={directStats.totals} />
        </Box>
      </Box>
    )
  return (
    <>
      <GearTiles>
        <WeaponFace weapon={weapon} label="" />
        {allArtifactSlotKeys.map((slotKey) => {
          const art = pieces[slotKey]
          return art ? (
            <ArtifactFace key={slotKey} art={art} label="" />
          ) : (
            <EmptyGearFace key={slotKey} slotKey={slotKey} />
          )
        })}
      </GearTiles>
      {!piecesKnown(pieces) && (
        <TcSubstats buildTc={buildTc} sx={{ mt: 1.25 }} />
      )}
    </>
  )
}

/** The substats of a theorycraft build in total, where its pieces' own are not known */
export function TcSubstats({
  buildTc: { artifact, origin },
  sx,
}: {
  buildTc: BuildTc
  sx?: SxProps<Theme>
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      sx={[
        { display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 0.5 },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <Box
        component="span"
        sx={{
          ...type.label,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.5,
        }}
      >
        {t('tc.substatTotal', 'Substats in total')}
        <InfoTooltipInline
          title={
            origin === 'import'
              ? t(
                  'tc.substatTotalImported',
                  'The file this build came from has only their total. A team exported again with the current version brings each artifact’s own substats.'
                )
              : t(
                  'tc.substatTotalTip',
                  'This build has substats as a whole, not for each artifact.'
                )
          }
        />
      </Box>
      <TcTotals stats={artifact.substats.stats} />
    </Box>
  )
}

/** Stats summed over a theorycraft build */
export function TcTotals({
  stats,
}: {
  stats: Partial<Record<string, number>>
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        columnGap: 2,
        rowGap: 0.5,
        fontSize: 13,
        ...numSx,
      }}
    >
      {Object.entries(stats).map(([key, value]) => {
        if (!value) return null
        const unit = getUnitStr(key)
        return (
          <Box
            key={key}
            component="span"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              color: 'text.secondary',
            }}
          >
            <StatIcon statKey={key} iconProps={{ sx: { fontSize: 15 } }} />
            {mainStatCaption(key, t)}
            <Box
              component="span"
              sx={{ fontWeight: 600, color: 'text.primary' }}
            >
              {artFigureText(value, unit)}
              {unit}
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}
