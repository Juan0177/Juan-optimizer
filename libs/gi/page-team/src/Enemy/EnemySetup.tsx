import { section, useBoolState } from '@genshin-optimizer/common/react-util'
import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import type {
  FightEstimate,
  FightTeam,
  StygianRes,
} from '@genshin-optimizer/engine/fight'
import {
  appliedStygianPreset,
  enemyFight,
  enemyHpOf,
  FIGHT_LIMIT,
  MOONGECKO_BOSS,
  stygianDifficulties,
  stygianFightModelled,
  teamDps,
} from '@genshin-optimizer/engine/fight'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import type { Team } from '@genshin-optimizer/gi/db'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  betaFightText,
  FightBreakdown,
  formatCompact,
  formatDuration,
  openerSplit,
  StygianResSummary,
  stygianPhaseName,
} from '@genshin-optimizer/gi/ui'
import { alpha, Box, Button, Tooltip, Typography } from '@mui/material'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import {
  hairline,
  insetSx,
  numSx,
  Segmented,
  smallLabelSx,
  type,
} from '../TeamOptimize/ui'
import { bossPlaySettings } from './bossPlaySettings'
import { EnemyDialog } from './EnemyDialog'
import { EnemyHeadline, levelOf, ResGrid } from './EnemyPanel'
import { useEnemyTeam, useSetEnemy } from './enemyScope'
import { formatHp } from './hp'
import {
  FreezeSetting,
  GameModeSetting,
  InnateAuraSetting,
  MoongeckoSettings,
  StartEnergySetting,
  StartHpSetting,
} from './MoongeckoSettings'

/** An enemy's RES as the summary shows it (an immune element: 'immune') */
const resOf = (enemyOverride: Team['enemyOverride']) =>
  Object.fromEntries(
    allElementWithPhyKeys.map((e) => {
      const v = enemyOverride[`${e}_enemyRes_`] ?? 10
      return [e, v === Number.MAX_VALUE ? 'immune' : v]
    })
  ) as StygianRes

// juanlab: 13.5M; in Italian 13,5M (the site's decimal separator)
const compact = (digits: number) => ({
  format: (value: number) => formatCompact(value, digits),
})

/**
 * The enemy as a part of a setup (KQM theorycrafting's): what the builds are made against (a
 * Stygian boss, or an enemy set by hand: its HP and RES), how long they take to defeat it, and its
 * editor
 */
export const EnemySetup = section(function EnemySetup({
  teamId,
  fight,
  disabled,
}: {
  teamId: string
  /** The builds in the fight (their DPS, applications): how long they take */
  fight?: FightTeam
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const setEnemy = useSetEnemy(teamId)
  const team = useEnemyTeam(teamId)
  const [open, onOpen, onClose] = useBoolState()
  if (!team) return null
  const stygian = appliedStygianPreset(team)
  const PlaySettings = stygian && bossPlaySettings[stygian.boss.id]
  const { enemyOverride } = team
  const level = enemyOverride.enemyLevel ?? 100
  const allTen = allElementWithPhyKeys.every(
    (e) => (enemyOverride[`${e}_enemyRes_`] ?? 10) === 10
  )
  // (a custom enemy with nothing set but its level: one line, not tiles with nothing in them)
  const minimal = !stygian && enemyHpOf(team) === undefined && allTen
  const defParts = [
    !!enemyOverride.enemyDefRed_ &&
      t('enemy.defRedShort', {
        defaultValue: 'DEF −{{value}}%',
        value: enemyOverride.enemyDefRed_,
      }),
    !!enemyOverride.enemyDefIgn_ &&
      t('enemy.defIgnShort', {
        defaultValue: '{{value}}% DEF ignored',
        value: enemyOverride.enemyDefIgn_,
      }),
  ].filter(Boolean)
  const customIdentity = (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
      <LevelEmblem level={level} />
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: 15, fontWeight: 650, lineHeight: 1.3 }}>
          {t('enemy.customShort', 'Custom enemy')}
        </Typography>
        <Typography
          component="div"
          sx={{
            ...type.label,
            ...numSx,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: 0.75,
          }}
        >
          {/* (its RES as values: the common one, then the elements set apart) */}
          <Box
            component="span"
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
          >
            {t('enemy.resLabel', 'RES')}
            <StygianResSummary res={resOf(enemyOverride)} />
          </Box>
          {defParts.map((part) => (
            <span key={String(part)}>· {part}</span>
          ))}
        </Typography>
      </Box>
    </Box>
  )
  return (
    <Box sx={{ ...insetSx, overflow: 'hidden', minWidth: 0, height: '100%' }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          pl: 1.5,
          pr: 1,
          py: 0.75,
          minHeight: 48,
          borderBottom: hairline,
        }}
      >
        <Typography
          component="h3"
          sx={{
            ...type.title,
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            flexGrow: 1,
          }}
        >
          {t('enemy.title', 'Enemy')}
          <InfoTooltipInline
            title={t(
              'enemy.setupTip',
              'The builds are made for this enemy: its level and RES (a Stygian Onslaught boss sets them at once); its HP says how long they take to defeat it. It is the team’s, shared with Team optimize, KQM theorycrafting and the members’ own pages.'
            )}
          />
        </Typography>
        <Button
          size="small"
          color="inherit"
          variant="outlined"
          onClick={onOpen}
          disabled={disabled}
        >
          {stygian ? t('enemy.change', 'Change') : t('enemy.edit', 'Edit')}
        </Button>
      </Box>
      {/* one column (KQM's setup, beside the members); a wide panel (Team optimize's): the enemy,
          its figures and its RES side by side, each a tile */}
      <Box sx={{ px: 1.5, py: 1.5, containerType: 'inline-size' }}>
        {minimal ? (
          <Box
            sx={{
              ...enemyTileSx,
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              columnGap: 2,
              rowGap: 1.25,
              backgroundImage: `radial-gradient(160px 110px at 0% 50%, ${alpha(giTokens.parchment, 0.07)}, transparent 75%)`,
            }}
          >
            <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>{customIdentity}</Box>
          </Box>
        ) : (
          <Box
            sx={{
              display: 'grid',
              gap: 1,
              '@container (min-width: 860px)': {
                gridTemplateColumns:
                  'minmax(0, 1fr) minmax(0, 1.1fr) minmax(0, 1.15fr)',
              },
            }}
          >
            <Box
              sx={{
                ...enemyTileSx,
                display: 'grid',
                gap: 1.5,
                alignContent: 'center',
                backgroundImage: `radial-gradient(160px 110px at 0% 50%, ${alpha(giTokens.parchment, 0.07)}, transparent 75%)`,
              }}
            >
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  minWidth: 0,
                }}
              >
                {stygian ? (
                  <EnemyHeadline team={team} large hideHp hideRes />
                ) : (
                  customIdentity
                )}
              </Box>
              {stygian && (
                /* its difficulty, at once */
                <Segmented
                  size="small"
                  value={stygian.difficulty}
                  onChange={(key) =>
                    setEnemy((team) => {
                      team.enemyOverride.enemyLevel = levelOf(key)
                    })
                  }
                  aria-label={t('enemy.difficulty', 'Difficulty')}
                  options={stygianDifficulties.map((d) => ({
                    value: d.key,
                    label:
                      d.key === 'fearless'
                        ? t('enemy.fearless', {
                            defaultValue: 'Fearless · Lv. {{level}}',
                            level: d.level,
                          })
                        : t('enemy.dire', {
                            defaultValue: 'Dire · Lv. {{level}}',
                            level: d.level,
                          }),
                  }))}
                />
              )}
            </Box>
            <EnemyFigures team={team} fight={fight} />
            {/* its RES: all eight, or one figure when they are all the same */}
            <Box
              sx={{
                ...enemyTileSx,
                display: 'grid',
                gap: allTen ? 0.5 : 1,
                alignContent: 'start',
              }}
            >
              <Typography component="span" sx={smallLabelSx}>
                {t('enemy.resLabel', 'RES')}
              </Typography>
              {allTen ? (
                <>
                  <Typography sx={figureSx}>10%</Typography>
                  <Typography sx={{ ...type.label, fontWeight: 400 }}>
                    {t('enemy.resAllElements', 'Every element')}
                  </Typography>
                </>
              ) : (
                <ResGrid team={team} />
              )}
            </Box>
          </Box>
        )}
        <Box
          sx={{
            display: 'grid',
            gap: 1.25,
            pt: 1.5,
            mt: 1.5,
            borderTop: `1px solid ${giTokens.hairline}`,
          }}
        >
          {/* (how the fight starts, and whether it can be frozen: side by side when there is room) */}
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              columnGap: 5,
              rowGap: 1.25,
            }}
          >
            <StartEnergySetting
              teamId={teamId}
              team={team}
              disabled={disabled}
              inline
            />
            <StartHpSetting
              teamId={teamId}
              team={team}
              disabled={disabled}
              inline
            />
            <FreezeSetting
              teamId={teamId}
              team={team}
              disabled={disabled}
              inline
            />
            <InnateAuraSetting
              teamId={teamId}
              team={team}
              disabled={disabled}
              inline
            />
            <GameModeSetting
              teamId={teamId}
              team={team}
              disabled={disabled}
              inline
            />
          </Box>
          {stygian?.boss.id === MOONGECKO_BOSS && (
            <MoongeckoSettings
              teamId={teamId}
              team={team}
              fight={fight}
              disabled={disabled}
            />
          )}
          {PlaySettings && (
            <PlaySettings
              teamId={teamId}
              team={team}
              fight={fight}
              disabled={disabled}
            />
          )}
        </Box>
      </Box>
      <EnemyDialog teamId={teamId} open={open} onClose={onClose} />
    </Box>
  )
})

/** What a boss's mechanics come to in its fight, in a few words (its breakdown: the tooltip's) */
function mechanicsLine(t: TFunction, estimate: FightEstimate) {
  for (const part of estimate.parts) {
    const beta = betaFightText?.line(t, part)
    if (beta) return beta
    if (part.key === 'valiant')
      return t('enemy.valiantLine', {
        defaultValue: '{{count}} Valiant Assaults, ≈ {{time}} each',
        count: part.count,
        time: formatDuration(t, part.seconds),
      })
    if (part.key === 'horns')
      return part.count
        ? t('enemy.hornsLine', {
            defaultValue: 'Its horns broken {{count}} times',
            count: part.count,
          })
        : t('enemy.hornsKeptLine', 'Its horns never broken')
    if (part.key === 'anchors')
      return part.broken
        ? t('enemy.anchorsLine', {
            defaultValue: '{{count}} Anchors, each ward ≈ {{time}}',
            count: part.count,
            time: formatDuration(t, part.seconds),
          })
        : t('enemy.anchorsKeptLine', {
            defaultValue: '{{count}} Anchors, wards not broken in time',
            count: part.count,
          })
    if (part.key === 'sweeper')
      return t('enemy.sweeperLine', {
        defaultValue: '{{count}} Sweeper Modes, stopped {{time}}',
        count: part.count,
        time: formatDuration(t, part.stopped),
      })
    if (part.key === 'sculptures')
      return t('enemy.sculpturesLine', {
        defaultValue:
          '{{interrupted}} of {{count}} sculptings turned to statues',
        count: part.count,
        interrupted: part.interrupted,
      })
    if (part.key === 'coffins')
      return t('enemy.coffinsLine', {
        defaultValue: '{{broken}} of {{count}} Ice Coffins broken',
        count: part.count,
        broken: part.broken,
      })
    if (part.key === 'electroWards')
      return part.broken
        ? t('enemy.electroWardsLine', {
            defaultValue: '{{count}} wards broken, ≈ {{time}} each',
            count: part.broken,
            time: formatDuration(t, part.seconds),
          })
        : t('enemy.electroWardsKeptLine', 'Its Electro Ward never broken')
    if (part.key === 'spiritWards')
      return part.broken
        ? t('enemy.electroWardsLine', {
            defaultValue: '{{count}} wards broken, ≈ {{time}} each',
            count: part.broken,
            time: formatDuration(t, part.seconds),
          })
        : t(
            'enemy.spiritWardsKeptLine',
            'Its spirit’s ward never broken: it takes Pyro or Electro Swirls'
          )
    if (part.key === 'countermeasures')
      return part.seconds !== undefined
        ? t('enemy.countermeasuresLine', {
            defaultValue: 'Its shield breaks at {{time}}',
            time: formatDuration(t, part.seconds),
          })
        : t('enemy.countermeasuresKeptLine', 'Its shield never breaks')
    if (part.key === 'spins')
      return part.count
        ? t('enemy.spinsLine', {
            defaultValue: '{{interrupted}} of {{count}} spins interrupted',
            count: part.count,
            interrupted: part.interrupted,
          })
        : t('enemy.spinsNoneLine', 'Never enraged: its Rage doesn’t fill')
  }
  const phase = estimate.parts.find((p) => p.key === 'phase')
  return phase?.key === 'phase'
    ? t('enemy.phaseLine', {
        defaultValue: 'At its {{phase}} RES',
        phase: stygianPhaseName(t, phase.phase),
      })
    : ''
}

/**
 * The setup's two figures: the enemy's HP, and about how long the builds take to defeat it (its
 * breakdown in the tooltip)
 */
export function EnemyFigures({
  team,
  fight,
}: {
  team: Team
  fight?: FightTeam
}) {
  const { t } = useTranslation('page_team')
  const preset = appliedStygianPreset(team)
  const hp = enemyHpOf(team)
  const estimate =
    hp !== undefined && fight ? enemyFight(team, fight) : undefined
  const figure = figureSx
  const none = { ...figure, color: 'text.disabled', fontWeight: 500 }
  const meta = { ...type.label, fontWeight: 400, ...numSx }
  const opener = estimate && openerSplit(estimate)
  // what the time is worked out from
  const from =
    hp === undefined
      ? t('enemy.needsHp', 'Needs its HP')
      : !fight || !estimate
        ? t('enemy.afterRun', 'Once there are builds for it')
        : preset && stygianFightModelled(preset.boss.id)
          ? mechanicsLine(t, estimate)
          : opener
            ? t(
                'enemy.openerThenDps',
                'Opening rotation + remaining HP at steady DPS'
              )
            : !preset
              ? t('enemy.atDps', {
                  defaultValue: 'At {{dps}} team DPS',
                  dps: compact(3).format(teamDps(fight)),
                })
              : t('enemy.hpOverDps', 'Its HP ÷ the team’s DPS')
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 1,
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      }}
    >
      <Box sx={{ ...enemyTileSx, display: 'grid', gap: 0.5 }}>
        <Typography component="span" sx={smallLabelSx}>
          {t('enemy.hpLabel', 'HP')}
        </Typography>
        <Typography sx={hp === undefined ? none : figure}>
          {hp === undefined ? '–' : compact(3).format(hp)}
        </Typography>
        <Typography noWrap sx={meta}>
          {hp === undefined ? t('enemy.hpNotSet', 'Not set') : formatHp(hp)}
        </Typography>
      </Box>
      <Box sx={{ ...enemyTileSx, display: 'grid', gap: 0.5 }}>
        <Typography component="span" sx={smallLabelSx}>
          {t('enemy.timeToDefeat', 'Time to defeat')}
        </Typography>
        <Tooltip
          arrow
          enterTouchDelay={0}
          leaveTouchDelay={10000}
          title={
            estimate && hp !== undefined ? (
              <FightBreakdown estimate={estimate} hp={hp} custom={!preset} />
            ) : (
              ''
            )
          }
        >
          <Typography
            component="div"
            sx={{
              ...(estimate ? figure : none),
              cursor: estimate ? 'help' : undefined,
              width: 'fit-content',
            }}
          >
            {estimate ? (
              <>
                <Box
                  component="span"
                  sx={{ color: 'text.secondary', fontWeight: 500, mr: 0.5 }}
                >
                  {estimate.seconds !== undefined ? '≈' : '>'}
                </Box>
                {formatDuration(t, estimate.seconds ?? FIGHT_LIMIT)}
              </>
            ) : (
              '–'
            )}
          </Typography>
        </Tooltip>
        <Typography sx={meta}>{from}</Typography>
      </Box>
    </Box>
  )
}

/** A tile's figure (its HP, time to defeat, RES all alike) */
const figureSx = {
  fontSize: { xs: 24, sm: 28 },
  fontWeight: 700,
  letterSpacing: '-0.025em',
  lineHeight: 1.1,
  ...numSx,
} as const

/** A part of the enemy (who it is, its figures, its RES): a quiet tile */
const enemyTileSx = {
  minWidth: 0,
  p: 1.5,
  borderRadius: '8px',
  bgcolor: alpha(giTokens.parchment, 0.028),
  border: `1px solid ${alpha(giTokens.parchment, 0.05)}`,
} as const

/** A custom enemy's badge beside its name: its level (a Stygian boss shows its icon instead) */
function LevelEmblem({ level }: { level: number }) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      aria-hidden
      sx={{
        width: 56,
        height: 56,
        flexShrink: 0,
        display: 'grid',
        placeItems: 'center',
        alignContent: 'center',
        borderRadius: 1,
        bgcolor: alpha(giTokens.parchment, 0.05),
        boxShadow: `inset 0 0 0 1px ${giTokens.hairlineStrong}`,
        lineHeight: 1,
        textAlign: 'center',
      }}
    >
      <Typography
        component="span"
        sx={{
          display: 'block',
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: '0.12em',
          color: 'text.secondary',
        }}
      >
        {t('enemy.levelBadge', 'LV')}
      </Typography>
      <Typography
        component="span"
        sx={{
          display: 'block',
          mt: 0.25,
          fontSize: 19,
          fontWeight: 700,
          letterSpacing: '-0.02em',
          ...numSx,
        }}
      >
        {level}
      </Typography>
    </Box>
  )
}
