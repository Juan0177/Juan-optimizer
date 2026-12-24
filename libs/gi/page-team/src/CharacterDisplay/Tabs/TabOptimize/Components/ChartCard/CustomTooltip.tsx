import { CardThemed } from '@genshin-optimizer/common/ui'
import { objKeyMap, objMap } from '@genshin-optimizer/common/util'
import type { ArtifactSlotKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { GeneratedBuild, ICachedArtifact } from '@genshin-optimizer/gi/db'
import { CharacterContext, useDatabase } from '@genshin-optimizer/gi/db-ui'
import type { Unit } from '@genshin-optimizer/gi/keymap'
import {
  ArtifactCardPico,
  DataContext,
  WeaponCardPico,
} from '@genshin-optimizer/gi/ui'
import { input } from '@genshin-optimizer/gi/wr'
import CloseIcon from '@mui/icons-material/Close'
import {
  Box,
  Button,
  ClickAwayListener,
  IconButton,
  Skeleton,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { Suspense, useCallback, useContext, useMemo } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import type { TooltipProps } from 'recharts'
import { BuildSets, wornSets } from '../../../../../SetLine'
import { floatSx } from '../../../../../TeamOptimize/OptionTile'
import { numSx, type } from '../../../../../TeamOptimize/ui'
import { targetText } from '../targetText'
import type EnhancedPoint from './EnhancedPoint'

type CustomTooltipProps = TooltipProps<number, string> & {
  xLabel: ReactNode
  xUnit: Unit | undefined
  yLabel: ReactNode
  yUnit: Unit | undefined
  selectedPoint: EnhancedPoint | undefined
  setSelectedPoint: (pt: EnhancedPoint | undefined) => void
  addBuildToList: (build: GeneratedBuild) => void
}
export default function CustomTooltip({
  xLabel,
  xUnit,
  yLabel,
  yUnit,
  selectedPoint,
  setSelectedPoint,
  addBuildToList,
  ...tooltipProps
}: CustomTooltipProps) {
  const database = useDatabase()
  const { data } = useContext(DataContext)
  const { t } = useTranslation(['page_character_optimize', 'ui', 'page_team'])
  const {
    character: { equippedArtifacts, equippedWeapon },
  } = useContext(CharacterContext)
  const artifactsBySlot: Record<ArtifactSlotKey, ICachedArtifact | undefined> =
    useMemo(
      () =>
        selectedPoint?.build?.artifactIds &&
        objMap(selectedPoint.build.artifactIds, (id) => database.arts.get(id)),
      [database.arts, selectedPoint]
    ) ?? objKeyMap(allArtifactSlotKeys, () => undefined)
  const clickAwayHandler = useCallback(
    (e: MouseEvent | TouchEvent) => {
      const { id } = e.target as Element
      if (!(id.includes('customShape') || id.includes('chartContainer')))
        setSelectedPoint(undefined)
    },
    [setSelectedPoint]
  )

  const currentlyEquipped =
    equippedWeapon === selectedPoint?.build?.weaponId &&
    allArtifactSlotKeys.every(
      (slotKey) => artifactsBySlot[slotKey]?.id === equippedArtifacts[slotKey]
    )

  const activeBuild =
    data.get(input.weapon.id).value?.toString() ===
      selectedPoint?.build?.weaponId &&
    artifactsBySlot &&
    allArtifactSlotKeys.every(
      (slotKey) =>
        artifactsBySlot[slotKey]?.id ===
        data.get(input.art[slotKey].id).value?.toString()
    )

  const generLabel = useMemo(
    () =>
      selectedPoint?.generBuildNumber !== undefined &&
      `#${selectedPoint?.generBuildNumber}`,
    [selectedPoint]
  )
  const graphLabel = useMemo(
    () =>
      selectedPoint?.graphBuildNumber !== undefined && (
        <Trans
          t={t}
          i18nKey="graphBuildLabel"
          count={selectedPoint?.graphBuildNumber}
        >
          Graph #{{ count: selectedPoint?.graphBuildNumber + 1 }}
        </Trans>
      ),
    [selectedPoint, t]
  )

  if (!tooltipProps.active || !selectedPoint) return null
  const { build, x, y } = selectedPoint
  const names = [generLabel, graphLabel].filter(Boolean)
  const sets = wornSets(Object.values(artifactsBySlot))
  const status = currentlyEquipped
    ? t('currentlyEquippedBuild')
    : activeBuild && t('activeBuild')
  return (
    <ClickAwayListener onClickAway={clickAwayHandler}>
      <CardThemed
        sx={{
          ...floatSx,
          width: 'min(392px, calc(100vw - 48px))',
          p: 1.25,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.25,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
          <Box
            sx={{
              flex: 1,
              minWidth: 0,
              minHeight: 30,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              columnGap: 1.5,
              rowGap: 0.5,
            }}
          >
            {names.map((name, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: at most one of each
              <Typography key={i} sx={type.title}>
                {name}
              </Typography>
            ))}
            {status && <Typography sx={type.label}>{status}</Typography>}
            <Suspense fallback={<Skeleton width={160} height={18} />}>
              <BuildSets
                sets={sets}
                none={t('page_team:teamPage.noSet', 'No set effect')}
              />
            </Suspense>
          </Box>
          <IconButton
            size="small"
            aria-label={t('ui:close')}
            onClick={() => setSelectedPoint(undefined)}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Box>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
            gap: 0.75,
          }}
        >
          {build?.weaponId && (
            <Suspense fallback={<Skeleton height={56} />}>
              <WeaponCardPico weaponId={build.weaponId} />
            </Suspense>
          )}
          {allArtifactSlotKeys.map((key) => (
            <Suspense key={key} fallback={<Skeleton height={56} />}>
              <ArtifactCardPico
                artifactObj={artifactsBySlot[key]}
                slotKey={key}
              />
            </Suspense>
          ))}
        </Box>
        <Box component="dl" sx={{ m: 0 }}>
          <Figure label={yLabel} value={y} unit={yUnit} />
          <Figure label={xLabel} value={x} unit={xUnit} />
        </Box>
        <Button
          fullWidth
          size="small"
          variant="outlined"
          color="inherit"
          disabled={selectedPoint.graphBuildNumber !== undefined}
          onClick={() => build && addBuildToList(structuredClone(build))}
        >
          {selectedPoint.graphBuildNumber === undefined
            ? t('addBuildToList')
            : t('tcGraph.buildAlreadyInList')}
        </Button>
      </CardThemed>
    </ClickAwayListener>
  )
}

function Figure({
  label,
  value,
  unit,
}: {
  label: ReactNode
  value: number
  unit: Unit | undefined
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        gap: 2,
        fontSize: 13.5,
        lineHeight: '24px',
      }}
    >
      <Box component="dt" sx={{ color: 'text.secondary' }}>
        {label}
      </Box>
      <Box component="dd" sx={{ m: 0, fontWeight: 600, ...numSx }}>
        {targetText(unit === '%' ? value / 100 : value, unit)}
      </Box>
    </Box>
  )
}
