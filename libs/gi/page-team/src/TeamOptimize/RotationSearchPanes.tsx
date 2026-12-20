import type { RotationEditKinds } from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import StopRoundedIcon from '@mui/icons-material/StopRounded'
import TuneRoundedIcon from '@mui/icons-material/TuneRounded'
import {
  Box,
  Button,
  ButtonBase,
  Checkbox,
  Collapse,
  FormControlLabel,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import { memo, type ReactNode, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDamage } from './format'
import { MemberAvatar } from './MemberAvatar'
import { RotationView } from './RotationSearchRows'
import { laneColor } from './RotationTimeline'
import { focusSx, hairline, numSx, Segmented, tokens, type } from './ui'

type SearchMode = 'quick' | 'full'

/**
 * A search's settings, its own column beside what it finds: how it searches (Quick with a time
 * limit, or Full), what it may change, and its one button (Search, Stop, Search again). On a
 * phone they fold under one row with that button, folded while a search runs.
 */
export const SearchSettingsPane = memo(function SearchSettingsPane({
  mode,
  onMode,
  budget,
  budgets,
  onBudget,
  fullNote,
  kinds,
  kindList,
  onKinds,
  running,
  searched,
  onStart,
  onStop,
}: {
  mode: SearchMode
  onMode: (mode: SearchMode) => void
  budget: number
  budgets: readonly number[]
  onBudget: (budget: number) => void
  /** What Full does (in place of the time limit) */
  fullNote: ReactNode
  kinds: RotationEditKinds
  kindList: { key: keyof RotationEditKinds; label: string; tip: string }[]
  onKinds: (kinds: RotationEditKinds) => void
  running: boolean
  /** A search has run: its button searches again */
  searched: boolean
  onStart: () => void
  onStop: () => void
}) {
  const { t } = useTranslation('page_team')
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down('md'), { noSsr: true })
  const [open, setOpen] = useState(!searched)
  useEffect(() => {
    if (running) setOpen(false)
  }, [running])
  const budgetText = (s: number) => (s < 60 ? `${s} s` : `${s / 60} min`)
  const anyKind = Object.values(kinds).some(Boolean)
  const action = running ? (
    <Button
      color="inherit"
      variant="outlined"
      onClick={onStop}
      startIcon={<StopRoundedIcon />}
      sx={{ minWidth: 112, borderColor: tokens.hairlineStrong }}
    >
      {t('teamOpt.search.stop', 'Stop')}
    </Button>
  ) : (
    <Button
      variant="contained"
      onClick={onStart}
      disabled={!anyKind}
      startIcon={<AutoFixHighIcon />}
      sx={[{ minWidth: 112 }, giCtaSx]}
    >
      {searched
        ? t('teamOpt.search.again', 'Search again')
        : t('teamOpt.search.start', 'Search')}
    </Button>
  )
  const controls = (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <Box sx={{ display: 'grid', gap: 0.75 }}>
        <Typography sx={type.label}>
          {t('teamOpt.search.modeLabel', 'Search mode')}
        </Typography>
        <Segmented
          size="small"
          value={mode}
          onChange={onMode}
          aria-label={t('teamOpt.search.mode', 'Search')}
          fullWidth
          options={[
            {
              value: 'quick' as const,
              label: t('teamOpt.search.quick', 'Quick'),
              disabled: running,
            },
            {
              value: 'full' as const,
              label: t('teamOpt.search.full', 'Full'),
              disabled: running,
            },
          ]}
        />
      </Box>
      {mode === 'quick' ? (
        <Box sx={{ display: 'grid', gap: 0.75 }}>
          <Typography sx={type.label}>
            {t('teamOpt.search.budget', 'Time limit')}
          </Typography>
          <Segmented
            size="small"
            value={budget}
            onChange={onBudget}
            aria-label={t('teamOpt.search.budget', 'Time limit')}
            fullWidth
            options={budgets.map((s) => ({
              value: s,
              label: budgetText(s),
              disabled: running,
            }))}
          />
        </Box>
      ) : (
        <Typography sx={{ ...type.label, lineHeight: 1.45 }}>
          {fullNote}
        </Typography>
      )}
      <Box sx={{ display: 'grid', gap: 0.25 }}>
        <Box sx={{ display: 'flex', alignItems: 'baseline', mb: 0.25 }}>
          <Typography sx={{ ...type.label, flexGrow: 1 }}>
            {t('teamOpt.search.canChange', 'It may change')}
          </Typography>
          <ButtonBase
            disabled={running}
            onClick={() =>
              onKinds(
                Object.fromEntries(
                  kindList.map(({ key }) => [key, !anyKind])
                ) as unknown as RotationEditKinds
              )
            }
            sx={{
              ...focusSx,
              ...type.label,
              fontSize: 12,
              borderRadius: 0.75,
              px: 0.5,
              color: running ? 'text.disabled' : 'text.secondary',
              '&:hover': { color: 'text.primary' },
            }}
          >
            {anyKind
              ? t('teamOpt.search.clearKinds', 'Clear')
              : t('teamOpt.search.allKinds', 'All')}
          </ButtonBase>
        </Box>
        {kindList.map(({ key, label, tip }) => (
          <Tooltip key={key} title={tip} placement="right" arrow>
            <FormControlLabel
              disabled={running}
              control={
                <Checkbox
                  size="small"
                  checked={kinds[key]}
                  onChange={() => onKinds({ ...kinds, [key]: !kinds[key] })}
                  sx={{ py: 0.375 }}
                />
              }
              label={<Typography sx={{ fontSize: 13 }}>{label}</Typography>}
              sx={{ m: 0, ml: -0.5 }}
            />
          </Tooltip>
        ))}
      </Box>
    </Box>
  )
  if (phone)
    return (
      <Box sx={{ borderBottom: hairline }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            px: 1.5,
            py: 1,
          }}
        >
          <ButtonBase
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            sx={{
              ...focusSx,
              flexGrow: 1,
              justifyContent: 'flex-start',
              gap: 0.75,
              py: 0.5,
              borderRadius: 1,
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            <TuneRoundedIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
            {t('teamOpt.search.settings', 'Settings')}
            <Box component="span" sx={{ ...type.label, ...numSx }}>
              {mode === 'quick'
                ? `${t('teamOpt.search.quick', 'Quick')} · ${budgetText(budget)}`
                : t('teamOpt.search.full', 'Full')}
            </Box>
            <ExpandMoreRoundedIcon
              sx={{
                fontSize: 18,
                color: 'text.secondary',
                transition: `transform 180ms ${tokens.ease}`,
                transform: open ? 'rotate(180deg)' : 'none',
              }}
            />
          </ButtonBase>
          {action}
        </Box>
        <Collapse in={open} timeout={180}>
          <Box sx={{ px: 1.5, pb: 1.5 }}>{controls}</Box>
        </Collapse>
      </Box>
    )
  return (
    <Box
      sx={{
        borderRight: hairline,
        px: 2,
        py: 2,
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        overflowY: 'auto',
      }}
    >
      {controls}
      <Box sx={{ flexGrow: 1 }} />
      <Box sx={{ display: 'grid', '& > *': { width: '100%' } }}>{action}</Box>
    </Box>
  )
})

/**
 * Before a search: what it starts from. Each member's build's Energy Recharge, the opener it plays
 * the rotations with, and what it does with them (replays on these builds, then builds of their own
 * for the best few).
 */
export function SearchSetup({
  names,
  funded,
  need,
  opener,
  openerCounted,
  team,
  runDps,
  confirmed,
}: {
  names: RotationMember[]
  funded: Partial<Record<CharacterKey, number>>
  /** What your rotation needs (its replay's Energy Recharge per member) */
  need?: Partial<Record<CharacterKey, number>>
  opener?: readonly RotationWordStep[]
  /** The opener is counted as the first rotation (else a setup played before them) */
  openerCounted: boolean
  /** Team optimize's builds (from the inventory), not KQM's */
  team: boolean
  runDps: number
  /** The best rotations that get builds of their own */
  confirmed: number
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'baseline' }}>
        <Typography sx={{ ...type.title, fontSize: 14, flexGrow: 1 }}>
          {t('teamOpt.search.startingBuilds', 'Starting builds')}
        </Typography>
        <Typography sx={type.label}>
          {team
            ? t('teamOpt.search.fromTeamRun', 'Team optimize')
            : t('teamOpt.search.fromKqmRun', 'KQM Theorycrafting')}
        </Typography>
      </Box>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
          columnGap: 2,
          rowGap: 1.5,
        }}
      >
        {names.map(({ characterKey, name }) => (
          <Box
            key={characterKey}
            sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}
          >
            <MemberAvatar characterKey={characterKey} size={32} />
            <Box sx={{ minWidth: 0 }}>
              <Box
                sx={(theme) => ({
                  color: laneColor(theme, characterKey),
                  fontWeight: 650,
                  fontSize: 13.5,
                })}
              >
                {name}
              </Box>
              <Typography
                sx={{
                  ...type.label,
                  ...numSx,
                  color:
                    (need?.[characterKey] ?? 0) >
                    (funded[characterKey] ?? Number.POSITIVE_INFINITY)
                      ? 'warning.main'
                      : undefined,
                }}
              >
                {[
                  need?.[characterKey] !== undefined &&
                    t('teamOpt.search.setupNeed', {
                      defaultValue: '{{er}}% ER needed',
                      er: need[characterKey],
                    }),
                  funded[characterKey] !== undefined &&
                    t('teamOpt.search.setupHas', {
                      defaultValue: 'build {{er}}%',
                      er: funded[characterKey],
                    }),
                ]
                  .filter(Boolean)
                  .join(' · ') || '—'}
              </Typography>
            </Box>
          </Box>
        ))}
      </Box>
      {opener && (
        <Box sx={{ display: 'grid', gap: 0.75, pt: 1.5, borderTop: hairline }}>
          <Typography sx={type.label}>
            {openerCounted
              ? t(
                  'teamOpt.search.setupFirstCounted',
                  'First rotation · your opener, counted'
                )
              : t(
                  'teamOpt.search.setupOpener',
                  'Opener · played before the counted rotations'
                )}
          </Typography>
          <RotationView steps={opener} />
        </Box>
      )}
      <Typography
        sx={{
          ...numSx,
          fontSize: 13,
          color: 'text.secondary',
          lineHeight: 1.55,
          pt: 1.5,
          borderTop: hairline,
        }}
      >
        {team
          ? t('teamOpt.search.setupTeamHow', {
              defaultValue:
                'The last build run scored {{dps}} DPS. The search replays changes on these builds, then finds builds from your inventory for the best {{count}}.',
              dps: formatDamage(runDps, true),
              count: confirmed,
            })
          : t('teamOpt.search.setupKqmHow', {
              defaultValue:
                'The KQM run scored {{dps}} DPS. The search replays changes on these builds, then makes KQM builds for the best {{count}}.',
              dps: formatDamage(runDps, true),
              count: confirmed,
            })}
      </Typography>
    </Box>
  )
}
