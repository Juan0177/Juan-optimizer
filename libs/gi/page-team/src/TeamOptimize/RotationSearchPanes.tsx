import { Fold } from '@genshin-optimizer/common/ui'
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
  FormControlLabel,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import { memo, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDamage } from './format'
import { MemberAvatar } from './MemberAvatar'
import { RotationView } from './RotationSearchRows'
import { laneColor } from './RotationTimeline'
import { focusSx, hairline, numSx, Segmented, tokens, type } from './ui'
import type { SearchScope } from './useRotationSearch'

/**
 * A search's settings, its own column beside what it finds: the main DPS, how long it may take,
 * whether it keeps to a rotation of yours and what it may change of it, and its one button (Search,
 * Stop, Search again). On a phone they fold under one row with that button, folded while a search
 * runs.
 */
export const SearchSettingsPane = memo(function SearchSettingsPane({
  names,
  main,
  onMain,
  scope,
  canKeep,
  onScope,
  budget,
  budgets,
  onBudget,
  kinds,
  kindList,
  onKinds,
  running,
  searched,
  onStart,
  onStop,
}: {
  names: readonly RotationMember[]
  /** Who plays on the field */
  main: CharacterKey
  onMain: (main: CharacterKey) => void
  scope: SearchScope
  /** A rotation is written that has `main` on the field: a search can keep to it */
  canKeep: boolean
  onScope: (scope: SearchScope) => void
  budget: number
  budgets: readonly number[]
  onBudget: (budget: number) => void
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
  const mainName = names.find((n) => n.characterKey === main)?.name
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
      disabled={scope === 'yours' && !anyKind}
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
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
          <Typography sx={{ ...type.label, flexGrow: 1 }}>
            {t('teamOpt.search.mainDps', 'Main DPS')}
          </Typography>
          <Box
            component="span"
            sx={(theme) => ({
              color: laneColor(theme, main),
              fontSize: 12.5,
              fontWeight: 650,
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            })}
          >
            {mainName}
          </Box>
        </Box>
        <Segmented
          value={main}
          onChange={onMain}
          aria-label={t('teamOpt.search.mainDps', 'Main DPS')}
          fullWidth
          options={names.map(({ characterKey, name }) => ({
            value: characterKey,
            label: (
              <Box component="span" sx={{ display: 'inline-flex', py: 0.5 }}>
                <MemberAvatar characterKey={characterKey} size={30} />
              </Box>
            ),
            ariaLabel: name,
            tip: t('teamOpt.search.mainDpsTip', {
              defaultValue: '{{name}} attacks on the field, the others support',
              name,
            }),
            disabled: running,
          }))}
        />
      </Box>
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
      {canKeep && (
        <Box sx={{ display: 'grid', gap: 0.75 }}>
          <Typography sx={type.label}>
            {t('teamOpt.search.scope', 'Search')}
          </Typography>
          <Segmented
            size="small"
            value={scope}
            onChange={onScope}
            aria-label={t('teamOpt.search.scope', 'Search')}
            fullWidth
            options={[
              {
                value: 'any' as const,
                label: t('teamOpt.search.scopeAny', 'Any rotation'),
                tip: t(
                  'teamOpt.search.scopeAnyTip',
                  'Whatever the team can play, yours included'
                ),
                disabled: running,
              },
              {
                value: 'yours' as const,
                label: t('teamOpt.search.scopeYours', 'Tweak yours'),
                tip: t(
                  'teamOpt.search.scopeYoursTip',
                  'Your rotation’s plan stays: only what you tick below changes'
                ),
                disabled: running,
              },
            ]}
          />
        </Box>
      )}
      {scope === 'yours' && (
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
      )}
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
            <MemberAvatar characterKey={main} size={22} />
            <Box
              component="span"
              sx={{ ...type.label, ...numSx, whiteSpace: 'nowrap' }}
            >
              {budgetText(budget)}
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
        <Fold in={open}>
          <Box sx={{ px: 1.5, pb: 1.5 }}>{controls}</Box>
        </Fold>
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
 * Before a search: what it starts from (each member's build's Energy Recharge, when the last run's
 * builds are for the rotation written, and the opener it is played with), and what it does.
 */
export function SearchSetup({
  names,
  main,
  written,
  funded,
  opener,
  openerCounted,
  team,
  runDps,
  confirmed,
}: {
  names: readonly RotationMember[]
  main: CharacterKey
  /** It starts from a rotation of yours */
  written: boolean
  /** The Energy Recharge of the last run's builds; undefined: it finds builds first */
  funded?: Partial<Record<CharacterKey, number>>
  opener?: readonly RotationWordStep[]
  /** The opener is counted as the first rotation (else a setup played before them) */
  openerCounted: boolean
  /** Team optimize's builds (from the inventory), not KQM's */
  team: boolean
  /** Your rotation's DPS with those builds */
  runDps?: number
  /** The best rotations that get builds of their own */
  confirmed: number
}) {
  const { t } = useTranslation('page_team')
  const mainName = names.find((n) => n.characterKey === main)?.name ?? main
  const first = funded
    ? undefined
    : written
      ? team
        ? t(
            'teamOpt.search.stepTeamYours',
            'Finds builds from your inventory for your rotation'
          )
        : t('teamOpt.search.stepKqmYours', 'Finds KQM builds for your rotation')
      : team
        ? t(
            'teamOpt.search.stepTeamFirst',
            'Finds builds from your inventory to start with'
          )
        : t('teamOpt.search.stepKqmFirst', 'Finds KQM builds to start with')
  const steps = [
    first,
    t('teamOpt.search.stepTries', {
      defaultValue:
        'Plays thousands of rotations with {{name}} on the field, going on from whatever gains the most',
      name: mainName,
    }),
    team
      ? t('teamOpt.search.stepTeamBuilds', {
          defaultValue_one:
            'Finds builds from your inventory for the best one, and ranks it by its DPS with them',
          defaultValue_other:
            'Finds builds from your inventory for the best {{count}}, and ranks them by their DPS with those',
          count: confirmed,
        })
      : t('teamOpt.search.stepKqmBuilds', {
          defaultValue_one:
            'Finds KQM builds for the best one, and ranks it by its DPS with them',
          defaultValue_other:
            'Finds KQM builds for the best {{count}}, and ranks them by their DPS with those',
          count: confirmed,
        }),
  ].filter((step) => step !== undefined)
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      {funded && (
        <>
          <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
            <Typography sx={{ ...type.title, fontSize: 14, flexGrow: 1 }}>
              {t('teamOpt.search.startingBuilds', 'Starting builds')}
            </Typography>
            <Typography sx={{ ...type.label, ...numSx }}>
              {runDps
                ? t('teamOpt.search.lastRun', {
                    defaultValue: 'Last run · {{dps}} DPS',
                    dps: formatDamage(runDps, true),
                  })
                : t('teamOpt.search.lastRunOnly', 'Last run')}
            </Typography>
          </Box>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
              columnGap: 2,
              rowGap: 1.5,
              pb: 2,
              borderBottom: hairline,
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
                  <Typography sx={{ ...type.label, ...numSx }}>
                    {funded[characterKey] !== undefined
                      ? t('teamOpt.search.buildEr', {
                          defaultValue: '{{er}}% Energy Recharge',
                          er: Math.round(funded[characterKey]),
                        })
                      : '—'}
                  </Typography>
                </Box>
              </Box>
            ))}
          </Box>
        </>
      )}
      <Typography sx={{ ...type.title, fontSize: 14 }}>
        {t('teamOpt.search.whatItDoes', 'What it does')}
      </Typography>
      <Box
        component="ol"
        sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 1.25 }}
      >
        {steps.map((step, i) => (
          <Box
            key={step}
            component="li"
            sx={{
              display: 'grid',
              gridTemplateColumns: '22px minmax(0, 1fr)',
              columnGap: 1.25,
              alignItems: 'baseline',
            }}
          >
            <Box
              component="span"
              aria-hidden
              sx={{
                ...numSx,
                width: 22,
                height: 22,
                display: 'grid',
                placeItems: 'center',
                borderRadius: '50%',
                border: `1px solid ${tokens.hairlineStrong}`,
                fontSize: 12,
                fontWeight: 600,
                color: 'text.secondary',
              }}
            >
              {i + 1}
            </Box>
            <Typography sx={{ ...numSx, fontSize: 13.5, lineHeight: 1.5 }}>
              {step}
            </Typography>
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
    </Box>
  )
}
