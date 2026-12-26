import { Fold } from '@genshin-optimizer/common/ui'
import type { RotationEditKinds } from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  RotationMember,
  RotationTimingSettings,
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
import { visuallyHidden } from '@mui/utils'
import type { ReactNode } from 'react'
import { memo, useContext, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EnemyScopeContext, useEnemyTeam } from '../Enemy/enemyScope'
import { calculatorGameMode } from '../Enemy/gameMode'
import { GameModeSetting, StartEnergySetting } from '../Enemy/MoongeckoSettings'
import { formatDamage } from './format'
import { MemberAvatar } from './MemberAvatar'
import { laneColor } from './RotationTimeline'
import { PlayerSkillChoice, RotationsDropdown } from './RotationTiming'
import { focusSx, hairline, numSx, Segmented, tokens, type } from './ui'
import type { SearchScope } from './useRotationSearch'

/** A setting: its name over its control */
function Setting({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box sx={{ display: 'grid', gap: 0.75 }}>
      <Typography sx={type.label}>{label}</Typography>
      {children}
    </Box>
  )
}

/** The fight a search is for, as the tab has it: its game mode, and the Energy it starts with */
function FightSettings({
  teamId,
  disabled,
}: {
  teamId: string
  disabled: boolean
}) {
  const team = useEnemyTeam(teamId)
  if (!team) return null
  const args = { teamId, team, disabled, stacked: true }
  return (
    <>
      <GameModeSetting {...args} />
      <StartEnergySetting {...args} />
    </>
  )
}

/** The tab's game mode, in a word */
function GameModeName({ teamId }: { teamId: string }) {
  const { t } = useTranslation('page_team')
  const scope = useContext(EnemyScopeContext)
  const teamOpt = useEnemyTeam(teamId)?.teamOpt
  const mode = calculatorGameMode(
    scope === 'kqm' ? teamOpt?.kqm?.energyCalculator : teamOpt?.energyCalculator
  )
  return mode === 'stygian'
    ? t('enemy.gameModeStygianShort', 'Stygian')
    : t('enemy.gameModeAbyssShort', 'Abyss')
}

/**
 * A search's settings, its own column beside what it finds: the main DPS, the fight's game mode and
 * starting Energy, the rotations counted and how well they are played (the tab's own: changed here,
 * they change there), how long it may take, whether it keeps to a rotation of yours and what it may
 * change of it, and its one button (Search, Stop, Search again). On a phone they fold under one row
 * with that button, folded while a search runs.
 */
export const SearchSettingsPane = memo(function SearchSettingsPane({
  teamId,
  names,
  main,
  onMain,
  timing,
  onTiming,
  counted,
  onCounted,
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
  finishing,
  disabled,
  searched,
  onStart,
  onStop,
}: {
  teamId: string
  names: readonly RotationMember[]
  /** Who plays on the field */
  main: CharacterKey
  onMain: (main: CharacterKey) => void
  timing: RotationTimingSettings
  onTiming: (timing: RotationTimingSettings) => void
  /** The first rotation of those it finds is counted */
  counted: boolean
  onCounted: (counted: boolean) => void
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
  /** Told to stop or out of time, it waits for the best one's builds */
  finishing?: boolean
  /** Nothing can be searched or set now: a rotation is being used */
  disabled?: boolean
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
  const locked = running || !!disabled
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
      {finishing
        ? t('teamOpt.search.stopNow', 'Stop now')
        : t('teamOpt.search.stop', 'Stop')}
    </Button>
  ) : (
    <Button
      variant="contained"
      onClick={onStart}
      disabled={disabled || (scope === 'yours' && !anyKind)}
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
          size="small"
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
            disabled: locked,
          }))}
        />
      </Box>
      <FightSettings teamId={teamId} disabled={locked} />
      <Setting
        label={t('teamOpt.timing.rotationsCounted', 'Rotations counted')}
      >
        <RotationsDropdown
          variant="field"
          timing={timing}
          opener={{ isCounted: counted, onCounted }}
          onChange={onTiming}
          disabled={locked}
        />
      </Setting>
      <Setting label={t('teamOpt.timing.skill', 'Player skill')}>
        <PlayerSkillChoice
          timing={timing}
          onChange={onTiming}
          disabled={locked}
        />
      </Setting>
      <Setting label={t('teamOpt.search.budget', 'Time limit')}>
        <Segmented
          size="small"
          value={budget}
          onChange={onBudget}
          aria-label={t('teamOpt.search.budget', 'Time limit')}
          fullWidth
          options={budgets.map((s) => ({
            value: s,
            label: budgetText(s),
            disabled: locked,
          }))}
        />
      </Setting>
      {canKeep && (
        <Setting label={t('teamOpt.search.scope', 'Search')}>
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
                disabled: locked,
              },
              {
                value: 'yours' as const,
                label: t('teamOpt.search.scopeYours', 'Tweak yours'),
                tip: t(
                  'teamOpt.search.scopeYoursTip',
                  'Your rotation’s plan stays: only what you tick below changes'
                ),
                disabled: locked,
              },
            ]}
          />
        </Setting>
      )}
      {scope === 'yours' && (
        <Box sx={{ display: 'grid', gap: 0.25 }}>
          <Box sx={{ display: 'flex', alignItems: 'baseline', mb: 0.25 }}>
            <Typography sx={{ ...type.label, flexGrow: 1 }}>
              {t('teamOpt.search.canChange', 'It may change')}
            </Typography>
            <ButtonBase
              disabled={locked}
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
                color: locked ? 'text.disabled' : 'text.secondary',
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
                disabled={locked}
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
              minWidth: 0,
              justifyContent: 'flex-start',
              gap: 0.75,
              py: 0.5,
              borderRadius: 1,
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            <TuneRoundedIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
            <Box component="span" sx={visuallyHidden}>
              {t('teamOpt.search.settings', 'Settings')} · {mainName} ·
            </Box>
            <MemberAvatar characterKey={main} size={24} />
            <Box
              component="span"
              sx={{
                ...numSx,
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              <GameModeName teamId={teamId} /> · {budgetText(budget)}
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
 * builds are for the rotation written), and what it does.
 */
export function SearchSetup({
  names,
  main,
  written,
  funded,
  team,
  runDps,
  zeroEnergy,
}: {
  names: readonly RotationMember[]
  main: CharacterKey
  /** It starts from a rotation of yours */
  written: boolean
  /** The Energy Recharge of the last run's builds; undefined: it finds builds first */
  funded?: Partial<Record<CharacterKey, number>>
  /** Team optimize's builds (from the inventory), not KQM's */
  team: boolean
  /** Your rotation's DPS with those builds */
  runDps?: number
  /** The fight starts with no Energy */
  zeroEnergy: boolean
}) {
  const { t } = useTranslation('page_team')
  const mainName = names.find((n) => n.characterKey === main)?.name ?? main
  const begins = funded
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
    begins,
    t('teamOpt.search.stepTries', {
      defaultValue:
        'Plays thousands of rotations with {{name}} on the field, going on from whatever gains the most',
      name: mainName,
    }),
    zeroEnergy
      ? t(
          'teamOpt.search.stepFirstEmpty',
          'Works out each good one’s first rotation: your fight starts with no Energy, so it leaves out the Bursts that can’t be ready yet, and uses a Skill before it where that pays off'
        )
      : t(
          'teamOpt.search.stepFirst',
          'Works out each good one’s first rotation: a Skill used before it to set it up, where that pays off'
        ),
    team
      ? t(
          'teamOpt.search.stepTeamExact',
          'Meanwhile finds builds from your inventory for the best ones, and lists each with its exact DPS'
        )
      : t(
          'teamOpt.search.stepKqmExact',
          'Meanwhile finds KQM builds for the best ones, and lists each with its exact DPS'
        ),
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
    </Box>
  )
}
