import {
  useBoolState,
  useForceUpdate,
} from '@genshin-optimizer/common/react-util'
import { LeftToRight } from '@genshin-optimizer/common/ui'
import { clamp, objMap, range } from '@genshin-optimizer/common/util'
import {
  type ArtifactSlotKey,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import { cachedArtifact } from '@genshin-optimizer/gi/db'
import {
  TeamCharacterContext,
  useArtifact,
  useDatabase,
} from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  ArtifactCardPico,
  ArtifactFace,
  DataContext,
  EquipBuildModal,
  LocationName,
  statLabel,
} from '@genshin-optimizer/gi/ui'
import { getSubstatValue } from '@genshin-optimizer/gi/util'
import { uiInput as input } from '@genshin-optimizer/gi/wr'
import CheckroomIcon from '@mui/icons-material/Checkroom'
import { alpha, Box, Button, CircularProgress, Typography } from '@mui/material'
import { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Area,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts'
import { Panel, type } from '../../../TeamOptimize/ui'
import type { UpOptCalculatorV2, UpOptInfo } from './upOpt'

type DefineInfo = Extract<UpOptInfo, { type: 'definition' }>

/**
 * Build a synthetic artifact for displaying a define (sanctifying elixir)
 * candidate, which has no backing DB artifact. Only set/slot/main/affixes are
 * meaningful, so it's rendered with `hideValues`.
 */
function defineDisplayArtifact(info: DefineInfo) {
  return cachedArtifact(
    {
      setKey: info.setKey,
      slotKey: info.slotKey,
      level: 0,
      rarity: 5,
      mainStatKey: info.mainStatKey,
      location: '',
      lock: false,
      // `cachedArtifact` requires exactly 4 substats. The affixes get a non-zero
      // value so the card renders them (it filters out value===0); the actual
      // value is hidden via `hideValues`. The remaining slots are empty.
      substats: [
        ...info.affixes.map((key) => ({ key, value: getSubstatValue(key, 5) })),
        ...range(info.affixes.length, 3).map(() => ({
          key: '' as const,
          value: 0,
        })),
      ],
    },
    `define-${info.setKey}-${info.slotKey}-${info.mainStatKey}-${info.affixes.join('-')}`
  ).artifact
}

type Props = {
  setArtifactIdToEdit: (id: string | undefined) => void
  objMin: number
  objMax: number
  thresholds: number[]
  ix: number
  upOptCalc: UpOptCalculatorV2
}

const nbins = 50

export default function UpgradeOptChartCard(props: Props) {
  const { t } = useTranslation('page_character_optimize')
  const database = useDatabase()
  const { data } = useContext(DataContext)
  const upOptArt = props.upOptCalc.candidates[props.ix]
  if (!upOptArt) return null
  const info = upOptArt.info
  const artifactId = info.type === 'definition' ? undefined : info.artifactId
  const upArt = artifactId ? database.arts.get(artifactId) : undefined
  const currentlyEquippedArtId =
    upArt?.slotKey && data.get(input.art[upArt.slotKey].id).value
  const isEquipped = !!artifactId && artifactId === currentlyEquippedArtId
  return (
    <Panel
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          sm: '224px minmax(0, 1fr)',
        },
        gap: { xs: 1.5, sm: 2 },
        p: 1.5,
      }}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        {info.type === 'definition' ? (
          <ArtifactFace
            art={defineDisplayArtifact(info)}
            label={t('upOptChart.define')}
            hideValues
          />
        ) : (
          upArt && (
            <>
              <ArtifactFace
                art={upArt}
                label={t('upOptChart.edit', 'Edit this artifact')}
                onClick={() => props.setArtifactIdToEdit(artifactId)}
                onEdit={() => props.setArtifactIdToEdit(artifactId)}
              />
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                  minHeight: 32,
                }}
              >
                <LocationName
                  location={upArt.location}
                  noWrap
                  sx={{ fontSize: 13, color: 'text.secondary', minWidth: 0 }}
                />
                <EquipButton newArtId={artifactId!} disabled={isEquipped} />
              </Box>
            </>
          )
        )}
      </Box>
      <UpgradeOptChartCardGraph {...props} />
    </Panel>
  )
}
function EquipButton({
  newArtId,
  disabled,
}: {
  newArtId: string
  disabled: boolean
}) {
  const { t } = useTranslation('page_character_optimize')
  const database = useDatabase()
  const {
    loadoutDatum,
    loadoutDatum: { buildType, buildId },
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  const [show, onShow, onHide] = useBoolState()
  const weapon = database.teams.getLoadoutWeapon(loadoutDatum)
  const artifactids = objMap(
    database.teams.getLoadoutArtifacts(loadoutDatum),
    (art) => art?.id
  )
  const newArt = database.arts.get(newArtId)
  if (!newArt) return

  return (
    <>
      <EquipBuildModal
        buildId={buildType === 'real' ? buildId : undefined}
        currentWeaponId={weapon?.id}
        currentArtifactIds={artifactids}
        newWeaponId={weapon?.id}
        newArtifactIds={objMap(artifactids, (art, slotKey) =>
          slotKey === newArt.slotKey ? newArtId : art
        )}
        show={show}
        onEquip={() => {
          if (buildType === 'equipped')
            database.arts.set(newArtId, {
              location: charKeyToLocCharKey(characterKey),
            })
          else if (buildType === 'real')
            database.builds.set(buildId, (build) => {
              build.artifactIds[newArt.slotKey] = newArtId
            })
        }}
        onHide={onHide}
      />
      <Button
        size="small"
        variant="outlined"
        color="inherit"
        startIcon={<CheckroomIcon />}
        onClick={onShow}
        disabled={disabled}
        sx={{ flexShrink: 0 }}
      >
        {disabled ? t('upOptChart.equipped') : t('upOptChart.equip', 'Equip')}
      </Button>
    </>
  )
}

function UpgradeOptChartCardGraph({
  thresholds,
  objMin,
  objMax,
  upOptCalc,
  ix,
}: Props) {
  const { t } = useTranslation('page_character_optimize')
  const upArt = upOptCalc.candidates[ix]
  const infoArtifactId =
    upArt.info.type === 'definition' ? undefined : upArt.info.artifactId
  const [, forceUpdate] = useForceUpdate()
  const equippedArt = useArtifact(infoArtifactId)

  useEffect(() => {
    if (equippedArt) {
      upOptCalc.reCalc(ix, equippedArt)
      forceUpdate()
    }
  }, [equippedArt, upOptCalc, ix, forceUpdate])

  const constrained = thresholds.length > 1
  const thr0 = thresholds[0]
  const perc = useCallback((x: number) => (100 * (x - thr0)) / thr0, [thr0])
  const [isExactPending, setIsExactPending] = useState(false)
  const dataHist = upOptCalc.histogram(ix, {
    left: objMin,
    right: objMax,
    bins: nbins,
  })

  const ymax = dataHist.reduce((max, { est }) => Math.max(max, est!), 0) || 1
  const split = clamp((thr0 - objMin) / (objMax - objMin) || 0, 0, 1)

  // if trueP/E have been calculated, otherwise use upgradeOpt's estimate
  const reportP = upArt.result!.p
  const reportD = upArt.result!.upAvg
  const chartData = dataHist
  const isExact = upArt.evalMode === 'values'

  useEffect(() => {
    if (isExact) return
    setIsExactPending(true)
    let cancelled = false
    upOptCalc
      .calcExactAsync(
        ix,
        {
          left: objMin,
          right: objMax,
          bins: nbins,
        },
        () => cancelled
      )
      .then((updated) => {
        if (updated && !cancelled) forceUpdate()
      })
      .catch(console.error)
      .finally(() => {
        if (!cancelled) setIsExactPending(false)
      })
    return () => {
      cancelled = true
    }
  }, [upOptCalc, isExact, ix, forceUpdate, objMin, objMax])

  const { data } = useContext(DataContext)
  // Define candidates have no backing artifact, so compare against whatever is
  // currently equipped in the candidate's target slot.
  const comparisonSlotKey: ArtifactSlotKey | undefined =
    upArt.info.type === 'definition' ? upArt.info.slotKey : equippedArt?.slotKey
  const currentlyEquippedArtId =
    comparisonSlotKey && data.get(input.art[comparisonSlotKey].id).value
  const isCurrentlyEquipped =
    !!infoArtifactId && currentlyEquippedArtId === infoArtifactId
  const reshapeLabel =
    upArt.info.type === 'reshape'
      ? upArt.info.affixes.map(statLabel).join(' / ')
      : ''
  const reshapeRolls =
    upArt.info.type === 'reshape' ? upArt.info.mintotal : undefined
  const defineLabel =
    upArt.info.type === 'definition'
      ? upArt.info.affixes.map(statLabel).join(' / ')
      : ''
  const about = isExact ? '' : '~'
  return (
    <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          minHeight: 34,
        }}
      >
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 3,
            rowGap: 0.25,
          }}
        >
          <Figure
            value={`${about}${(100 * reportP).toFixed(1)}%`}
            label={t('upOptChart.chance', 'chance to be better')}
          />
          <Figure
            value={`${about}${reportD <= 0 ? '' : '+'}${((100 * reportD) / thr0).toFixed(1)}%`}
            label={t('upOptChart.gain', 'on average')}
            color={reportD > 0 ? giTokens.signal : undefined}
          />
          {isExactPending && <CircularProgress size={16} color="inherit" />}
          {upArt.info.type === 'reshape' && (
            <Guaranteed
              kind={t('upOptChart.reshape')}
              text={t('upOptChart.reshapeStats', {
                stats: reshapeLabel,
                count: reshapeRolls,
              })}
            />
          )}
          {upArt.info.type === 'definition' && (
            <Guaranteed
              kind={t('upOptChart.define')}
              text={t('upOptChart.defineStats', { stats: defineLabel })}
            />
          )}
        </Box>
        {!isCurrentlyEquipped && !!comparisonSlotKey && (
          <Box
            sx={{
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              ...type.label,
            }}
          >
            {t('upOptChart.instead', 'In place of')}
            <Box sx={{ width: 34, flexShrink: 0 }}>
              <EquippedArtifact slotKey={comparisonSlotKey} />
            </Box>
          </Box>
        )}
      </Box>
      <Box sx={{ flex: 1, minHeight: 176, mt: 1 }}>
        <LeftToRight>
          <ResponsiveContainer width="100%" height={176} key={upArt.id}>
            <ComposedChart
              data={chartData}
              margin={{ top: 4, right: 12, left: -14, bottom: 0 }}
            >
              <XAxis
                dataKey="x"
                type="number"
                domain={['auto', 'auto']}
                allowDecimals={false}
                tickFormatter={(v) => `${v <= 0 ? '' : '+'}${v}%`}
                {...axis}
              />
              <YAxis
                type="number"
                domain={[0, ymax]}
                tickCount={3}
                tickFormatter={(v) => `${(v * 100).toFixed()}%`}
                {...axis}
              />
              <defs>
                {/* what beats the piece worn now, filled */}
                <linearGradient id={`splitOpacity${upArt.id}`}>
                  <stop
                    offset={split}
                    stopColor={giTokens.signal}
                    stopOpacity={0}
                  />
                  <stop
                    offset={split}
                    stopColor={giTokens.signal}
                    stopOpacity={1}
                  />
                </linearGradient>
              </defs>
              {constrained && (
                <Area
                  type="monotone"
                  dataKey="est"
                  stroke={alpha(giTokens.parchment, 0.25)}
                  dot={false}
                  fill={alpha(giTokens.parchment, 0.12)}
                  activeDot={false}
                />
              )}
              <Area
                type="monotone"
                dataKey="estCons"
                stroke={alpha(giTokens.parchment, 0.75)}
                dot={false}
                fill={`url(#splitOpacity${upArt.id})`}
                fillOpacity={0.55}
                activeDot={false}
              />
              <ReferenceLine
                x={perc(thr0)}
                stroke={alpha(giTokens.parchment, 0.6)}
                strokeDasharray="3 3"
              />
              <ReferenceLine
                x={perc(thr0 + reportD)}
                stroke={giTokens.signal}
                strokeDasharray="3 3"
              />
            </ComposedChart>
          </ResponsiveContainer>
        </LeftToRight>
      </Box>
    </Box>
  )
}

const axis = {
  tick: { fontSize: 11.5, fill: alpha(giTokens.parchment, 0.6) },
  axisLine: { stroke: alpha(giTokens.parchment, 0.2) },
  tickLine: { stroke: alpha(giTokens.parchment, 0.2) },
} as const

/** What the charts' lines and fills are, once for all of them */
export function UpgradeChartLegend({ constrained }: { constrained: boolean }) {
  const { t } = useTranslation('page_character_optimize')
  const line = (color: string) => ({
    width: 14,
    borderTop: `2px dashed ${color}`,
  })
  const fill = (color: string, border: string) => ({
    width: 12,
    height: 12,
    borderRadius: 0.5,
    bgcolor: color,
    boxShadow: `inset 0 0 0 1px ${border}`,
  })
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        columnGap: 2,
        rowGap: 0.5,
        ...type.label,
        '& > span': { display: 'inline-flex', alignItems: 'center', gap: 0.75 },
      }}
    >
      <span>
        <Box sx={line(alpha(giTokens.parchment, 0.6))} />
        {t('upOptChart.legendNow', 'Now')}
      </span>
      <span>
        <Box sx={line(giTokens.signal)} />
        {t('upOptChart.legendAverage', 'Average')}
      </span>
      <span>
        <Box
          sx={fill(
            alpha(giTokens.signal, 0.55),
            alpha(giTokens.parchment, 0.6)
          )}
        />
        {t('upOptChart.legendBetter', 'Better than now')}
      </span>
      {constrained && (
        <span>
          <Box
            sx={fill(
              alpha(giTokens.parchment, 0.12),
              alpha(giTokens.parchment, 0.25)
            )}
          />
          {t('upOptChart.legendUnmet', 'Constraints not met')}
        </span>
      )}
    </Box>
  )
}

function Figure({
  value,
  label,
  color,
}: {
  value: string
  label: string
  color?: string
}) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75 }}>
      <Typography component="span" sx={{ ...type.stat, color }}>
        {value}
      </Typography>
      <Typography component="span" sx={type.label}>
        {label}
      </Typography>
    </Box>
  )
}

function Guaranteed({ kind, text }: { kind: string; text: string }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
      <Typography component="span" sx={{ fontSize: 13, fontWeight: 650 }}>
        {kind}
      </Typography>
      <Typography component="span" sx={type.label}>
        {text}
      </Typography>
    </Box>
  )
}

function EquippedArtifact({ slotKey }: { slotKey: ArtifactSlotKey }) {
  const database = useDatabase()
  const { data } = useContext(DataContext)
  const artifact = useMemo(
    () => database.arts.get(data.get(input.art[slotKey].id).value),
    [slotKey, data, database]
  )
  return (
    <ArtifactCardPico
      slotKey={slotKey}
      artifactObj={artifact}
      hideMaxLevel
      hideMainStat
    />
  )
}
