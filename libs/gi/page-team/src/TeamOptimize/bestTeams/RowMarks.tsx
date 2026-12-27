// juanlab: find the best teams, a row's labels: its rotation, its warnings
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import BatteryAlertRoundedIcon from '@mui/icons-material/BatteryAlertRounded'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import FirstPageRoundedIcon from '@mui/icons-material/FirstPageRounded'
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import { Box, Tooltip } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { hairline, numSx, tokens } from '../ui'
import { energyFigures } from './energyText'
import { guideSite } from './firstRotations'
import type { BestTeamRow } from './searchRows'
import { lostBursts, skippedLines } from './uncharged'

/** Whether its rotation was made for this team, or adapted from another's */
export function RotationMark({
  row,
  nameOf,
}: {
  row: BestTeamRow
  nameOf: (k: CharacterKey) => string
}) {
  const { t } = useTranslation('juanlab')
  if (row.rotation.kind !== 'adapted')
    return (
      <Mark tone="plain" icon={<CheckRoundedIcon />}>
        {t('bestTeams.readyRotation')}
      </Mark>
    )
  return (
    <Tooltip
      arrow
      describeChild
      title={t('bestTeams.adaptedTip', {
        team: (row.rotation.adaptedFrom ?? []).map(nameOf).join(', '),
      })}
    >
      <span>
        <Mark tone="adapted" icon={<SwapHorizRoundedIcon />}>
          {t('bestTeams.adapted')}
        </Mark>
      </span>
    </Tooltip>
  )
}

/** The first rotation it begins a Stygian fight with, when it is one of a guide */
export function FirstRotationMark({
  row,
  nameOf,
}: {
  row: BestTeamRow
  nameOf: (k: CharacterKey) => string
}) {
  const { t } = useTranslation('juanlab')
  const start = row.rotation.first?.start
  if (!start) return null
  return (
    <Tooltip
      arrow
      describeChild
      title={
        start.team
          ? t('firstRotations.from', {
              site: guideSite(start),
              team: start.team.map(nameOf).join(', '),
            })
          : t('firstRotations.exact', { site: guideSite(start) })
      }
    >
      <span>
        <Mark tone="plain" icon={<FirstPageRoundedIcon />}>
          {t('bestTeams.firstRotation', { start: start.text })}
        </Mark>
      </span>
    </Tooltip>
  )
}

/** The Bursts it is played without, for want of Energy */
export function SkippedBurstMarks({
  row,
  nameOf,
}: {
  row: BestTeamRow
  nameOf: (k: CharacterKey) => string
}) {
  const { t } = useTranslation('juanlab')
  return skippedLines(t, row, nameOf).map((line) => (
    <Tooltip key={line} arrow describeChild title={t('bestTeams.skipTip')}>
      <span>
        <Mark tone="plain" icon={<BatteryAlertRoundedIcon />}>
          {line}
        </Mark>
      </span>
    </Tooltip>
  ))
}

/** Who is short of Energy Recharge and by how much, and what Team optimize would not count */
export function Warnings({
  row,
  nameOf,
  short = false,
}: {
  row: BestTeamRow
  nameOf: (k: CharacterKey) => string
  /** How many, in one label */
  short?: boolean
}) {
  const { t, i18n } = useTranslation('juanlab')
  const icon = <WarningAmberRoundedIcon />
  const { erShort, overCap, result } = row
  // (the others only have their Bursts a little late)
  const lost = lostBursts(row)
  const n = lost.length + (overCap.length ? 1 : 0)
  if (short)
    return n ? (
      <Mark tone="warning" icon={icon}>
        {t('bestTeams.warnings', { n })}
      </Mark>
    ) : null
  return (
    <>
      {erShort.map((k) => {
        const energy = result.energyRecharge[k]
        const isLost = lost.includes(k)
        return (
          <Mark
            key={k}
            tone={isLost ? 'warning' : 'plain'}
            icon={isLost ? icon : <BatteryAlertRoundedIcon />}
          >
            <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 0.75 }}>
              <span>
                {t(isLost ? 'bestTeams.erShort' : 'bestTeams.erLate', {
                  name: nameOf(k),
                })}
              </span>
              {energy && (
                <Box component="span" sx={{ ...numSx, whiteSpace: 'nowrap' }}>
                  {t('bestTeams.er', energyFigures(energy, i18n.language))}
                </Box>
              )}
            </Box>
          </Mark>
        )
      })}
      {!!overCap.length && (
        <Mark tone="warning" icon={icon}>
          {t('bestTeams.overCap')}
        </Mark>
      )}
    </>
  )
}

/** A label. Only `warning` asks for something; `adapted` is dashed, as what is generated */
export function Mark({
  tone,
  icon,
  children,
}: {
  tone: 'plain' | 'adapted' | 'current' | 'warning'
  icon?: ReactNode
  children: ReactNode
}) {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        minHeight: 22,
        px: tone === 'adapted' || tone === 'current' ? 0.75 : 0,
        borderRadius: tokens.radius.control,
        fontSize: 12.5,
        fontWeight: 600,
        lineHeight: 1.3,
        color:
          tone === 'warning'
            ? 'warning.main'
            : tone === 'plain'
              ? 'text.secondary'
              : 'text.primary',
        ...(tone === 'current' && { bgcolor: tokens.raised, border: hairline }),
        ...(tone === 'adapted' && {
          border: `1px dashed ${tokens.hairlineStrong}`,
        }),
        '& svg': { fontSize: 15, flexShrink: 0 },
      }}
    >
      {icon}
      {children}
    </Box>
  )
}
