import type { FightTeam } from '@genshin-optimizer/engine/fight'
import {
  enemyFreezeImmune,
  MOONGECKO,
  startsWithoutEnergy,
} from '@genshin-optimizer/engine/fight'
import { PARTY_HEALERS } from '@genshin-optimizer/engine/team'
import {
  type CharacterKey,
  charKeyToLocGenderedCharKey,
} from '@genshin-optimizer/gi/consts'
import type {
  InnateAura,
  Team,
  TeamFightSettings,
} from '@genshin-optimizer/gi/db'
import { innateAuraKeys } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { ElementIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { CharIconSide } from '@genshin-optimizer/gi/ui'
import { alpha, Box, ButtonBase, InputBase, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useContext, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AURA_NAME } from '../TeamOptimize/auras'
import { siteDecimal } from '../TeamOptimize/format'
import { rotationIdOf } from '../TeamOptimize/rotationStore'
import { keepAsOwn } from '../TeamOptimize/searchChoices'
import {
  focusSx,
  numSx,
  quickSx,
  Segmented,
  tokens,
  type,
} from '../TeamOptimize/ui'
import { EnemyScopeContext, useSetEnemy } from './enemyScope'
import {
  calculatorGameMode,
  type GameMode,
  setGameModeEnergy,
  setTeamGameMode,
} from './gameMode'

/** A ward kept past its 35 s, as set: the most it can be given */
const NOT_IN_TIME = 60

/**
 * How the team plays the Radiant Moongecko, where its fight cannot tell: how long it takes to break
 * the Moonstone Anchor's ward, and to be healed to full after each Radiant Cocoon. Emptied: the
 * team's own (the written rotation's ward time, a healer's few seconds)
 */
export function MoongeckoSettings({
  teamId,
  team,
  fight,
  disabled,
}: {
  teamId: string
  team: Team
  fight?: FightTeam
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const setEnemy = useSetEnemy(teamId)
  const settings = team.fightSettings ?? {}
  const set = (key: 'wardSeconds' | 'healSeconds', value: number | undefined) =>
    setEnemy((team) => {
      const next: TeamFightSettings = { ...team.fightSettings }
      if (value === undefined) delete next[key]
      else next[key] = value
      team.fightSettings = Object.keys(next).length ? next : undefined
    })
  const ward = settings.wardSeconds
  const kept = ward !== undefined && ward > MOONGECKO.window
  const estimate = fight?.wardSeconds
  const wardAuto = !fight
    ? t('enemy.moongecko.wardLater', 'From the rotation, once there are builds')
    : estimate === undefined
      ? t('enemy.moongecko.wardAssumed', {
          defaultValue: 'Assumed {{s}} s (no written rotation)',
          s: MOONGECKO.wardDefault,
        })
      : Number.isFinite(estimate) && estimate <= MOONGECKO.window
        ? t('enemy.moongecko.wardRotation', {
            defaultValue: '≈ {{s}} s from the rotation’s Blunt hits',
            s: siteDecimal(estimate),
          })
        : t(
            'enemy.moongecko.wardRotationKept',
            'Not in time from the rotation’s Blunt hits'
          )
  const heal = settings.healSeconds
  const never = heal !== undefined && heal < 0
  // (a healer among the members: their kits heal the party)
  const healer = team.loadoutData.some((datum) => {
    const key = datum && database.teamChars.get(datum.teamCharId)?.key
    return !!key && PARTY_HEALERS.has(key)
  })
  const healAuto = healer
    ? t('enemy.moongecko.healAuto', {
        defaultValue: '{{s}} s: a healer in the team',
        s: MOONGECKO.heal,
      })
    : t('enemy.moongecko.healNone', 'Never: no healer in the team')
  return (
    <Box sx={{ display: 'grid', gap: 1.25 }}>
      <Row
        label={t('enemy.moongecko.ward', 'Ward broken in')}
        hint={kept ? undefined : ward === undefined ? wardAuto : undefined}
      >
        {!kept && (
          <SecondsField
            value={ward}
            max={MOONGECKO.window}
            min={1}
            placeholder={
              !fight
                ? '–'
                : estimate !== undefined && Number.isFinite(estimate)
                  ? Math.min(estimate, MOONGECKO.window).toFixed(1)
                  : String(MOONGECKO.wardDefault)
            }
            disabled={disabled}
            onChange={(v) => set('wardSeconds', v)}
            aria-label={t(
              'enemy.moongecko.wardLabel',
              'Seconds to break the Anchor’s ward'
            )}
          />
        )}
        <Toggle
          on={kept}
          disabled={disabled}
          onClick={() => set('wardSeconds', kept ? undefined : NOT_IN_TIME)}
        >
          {t('enemy.moongecko.notInTime', 'Not in 35 s')}
        </Toggle>
      </Row>
      <Row
        label={t('enemy.moongecko.heal', 'Healed to full')}
        hint={never ? undefined : heal === undefined ? healAuto : undefined}
      >
        {!never && (
          <SecondsField
            value={heal}
            min={0}
            max={MOONGECKO.stage}
            placeholder={healer ? String(MOONGECKO.heal) : '–'}
            disabled={disabled}
            onChange={(v) => set('healSeconds', v)}
            aria-label={t(
              'enemy.moongecko.healLabel',
              'Seconds after its roar until the team is healed to full'
            )}
            suffix={t('enemy.moongecko.afterRoar', 's after its roar')}
          />
        )}
        <Toggle
          on={never}
          disabled={disabled}
          onClick={() => set('healSeconds', never ? undefined : -1)}
        >
          {t('enemy.moongecko.never', 'Never')}
        </Toggle>
      </Row>
    </Box>
  )
}

/** A setting's line: its name, its field and toggle, and where its default comes from */
export function Row({
  label,
  hint,
  inline,
  stacked,
  children,
}: {
  label: string
  hint?: string
  /** Beside another row (no label column to line up with) */
  inline?: boolean
  /** In a narrow column: its name above, its field as wide as the column */
  stacked?: boolean
  children: ReactNode
}) {
  return (
    <Box
      sx={
        stacked
          ? { display: 'grid', gap: 0.75 }
          : {
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              columnGap: 1,
              rowGap: 0.5,
            }
      }
    >
      <Typography
        sx={{
          ...type.label,
          minWidth: inline || stacked ? 0 : 108,
          mr: inline ? 0.25 : 0,
        }}
      >
        {label}
      </Typography>
      {children}
      {hint && (
        <Typography sx={{ ...type.label, fontWeight: 400, ...numSx }}>
          {hint}
        </Typography>
      )}
    </Box>
  )
}

/** A few seconds, to 0.1 s (`whole`: a count); emptied: the team's own (its placeholder) */
export function SecondsField({
  value,
  min,
  max,
  whole,
  placeholder,
  disabled,
  onChange,
  suffix,
  'aria-label': ariaLabel,
}: {
  value: number | undefined
  min: number
  max: number
  whole?: boolean
  placeholder: string
  disabled?: boolean
  onChange: (value: number | undefined) => void
  suffix?: string
  'aria-label': string
}) {
  const { t } = useTranslation('page_team')
  const shown = value === undefined ? '' : String(value)
  const [text, setText] = useState(shown)
  useEffect(() => setText(shown), [shown])
  const save = () => {
    const trimmed = text
      .trim()
      .replace(',', '.')
      .replace(/\s*(s|%)$/i, '')
    if (!trimmed) return value === undefined ? setText('') : onChange(undefined)
    const v = Number(trimmed)
    if (!Number.isFinite(v)) return setText(shown)
    const digits = whole ? 1 : 10
    const next = Math.round(Math.min(max, Math.max(min, v)) * digits) / digits
    if (next !== value) onChange(next)
    else setText(shown)
  }
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
      <InputBase
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') {
            setText(shown)
            ;(e.target as HTMLInputElement).blur()
          }
        }}
        inputProps={{ inputMode: 'decimal', 'aria-label': ariaLabel }}
        sx={{
          width: 64,
          height: 30,
          px: 1,
          borderRadius: tokens.radius.control,
          bgcolor: giTokens.panelDark,
          boxShadow: `inset 0 0 0 1px ${giTokens.hairlineStrong}`,
          fontSize: 14,
          fontWeight: 600,
          ...numSx,
          ...quickSx,
          '& input': { textAlign: 'right', p: 0 },
          '& input::placeholder': { fontWeight: 400, opacity: 0.55 },
          '&.Mui-focused': {
            boxShadow: `inset 0 0 0 1px ${alpha(giTokens.gold, 0.7)}`,
          },
        }}
      />
      <Typography sx={{ ...type.label, fontWeight: 400 }}>
        {suffix ?? t('enemy.moongecko.seconds', 's')}
      </Typography>
    </Box>
  )
}

/** An on/off choice beside a field (on: it replaces the field) */
function Toggle({
  on,
  disabled,
  onClick,
  children,
}: {
  on: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <ButtonBase
      onClick={onClick}
      disabled={disabled}
      aria-pressed={on}
      sx={{
        px: 1,
        height: 26,
        borderRadius: tokens.radius.control,
        fontSize: 12.5,
        fontWeight: on ? 650 : 500,
        // (on: the signal colour, so on and off read apart at a glance)
        color: on ? giTokens.signal : 'text.secondary',
        bgcolor: on ? alpha(giTokens.signal, 0.14) : 'transparent',
        boxShadow: `inset 0 0 0 1px ${on ? alpha(giTokens.signal, 0.55) : giTokens.hairline}`,
        ...quickSx,
        ...focusSx,
        '&:hover': {
          bgcolor: on ? alpha(giTokens.signal, 0.2) : giTokens.panelHover,
        },
        '&:active': { transform: 'scale(.97)' },
      }}
    >
      {children}
    </ButtonBase>
  )
}

/**
 * Whether the enemy can be frozen: as its boss preset is (a boss can't: gcsim's rule for the game's
 * boss type), or as picked here (picking the preset's own clears the choice)
 */
export function FreezeSetting({
  teamId,
  team,
  disabled,
  inline,
}: {
  teamId: string
  team: Team
  disabled?: boolean
  inline?: boolean
}) {
  const { t } = useTranslation('page_team')
  const setEnemy = useSetEnemy(teamId)
  const immune = enemyFreezeImmune(team)
  const set = (value: boolean) =>
    setEnemy((enemy) => {
      if (value === enemyFreezeImmune({ enemyPreset: enemy.enemyPreset }))
        delete enemy.freezeImmune
      else enemy.freezeImmune = value
    })
  return (
    <Row label={t('enemy.freeze', 'Frozen')} inline={inline}>
      <Segmented
        size="small"
        value={immune ? 'immune' : 'freezable'}
        onChange={(v) => set(v === 'immune')}
        aria-label={t('enemy.freeze', 'Frozen')}
        options={[
          {
            value: 'freezable',
            label: t('enemy.freezable', 'Can be frozen'),
            disabled,
          },
          {
            value: 'immune',
            label: t('enemy.freezeImmune', 'Immune to freeze'),
            disabled,
          },
        ]}
      />
    </Row>
  )
}

/**
 * The enemy's own element, as a Hydro Slime has Hydro: an aura it always has and no reaction uses
 * up (none: only what the members apply is on it)
 */
export function InnateAuraSetting({
  teamId,
  team,
  disabled,
  inline,
}: {
  teamId: string
  team: Team
  disabled?: boolean
  inline?: boolean
}) {
  const { t } = useTranslation('page_team')
  const setEnemy = useSetEnemy(teamId)
  const set = (value: InnateAura | 'none') =>
    setEnemy((enemy) => {
      if (value === 'none') delete enemy.innateAura
      else enemy.innateAura = value
    })
  return (
    <Row
      label={t('enemy.innateAura', 'Innate aura')}
      inline={inline}
      hint={
        team.innateAura
          ? t(
              'enemy.innateAuraHint',
              'Always on the enemy, as a Slime’s element: every hit that applies an element reacts with it.'
            )
          : undefined
      }
    >
      <Segmented
        size="small"
        value={team.innateAura ?? 'none'}
        onChange={set}
        aria-label={t('enemy.innateAura', 'Innate aura')}
        options={[
          {
            value: 'none',
            label: t('enemy.innateAuraNone', 'None'),
            disabled,
          },
          ...innateAuraKeys.map((element) => {
            const name = t(
              `teamOpt.timeline.aura.${element}`,
              AURA_NAME[element]
            )
            return {
              value: element,
              label: (
                <ElementIcon
                  ele={element}
                  iconProps={{ sx: { fontSize: 16 } }}
                />
              ),
              ariaLabel: name,
              tip: name,
              disabled,
            }
          }),
        ]}
      />
    </Row>
  )
}

/**
 * Spiral Abyss or Stygian Onslaught, as the tab's ER calculator counts enemy particles: the Abyss's
 * enemies drop some (9 over the clear time), a Stygian boss none
 */
export function GameModeSetting({
  teamId,
  team,
  value,
  onPicked,
  disabled,
  inline,
  stacked,
}: {
  teamId: string
  team: Team
  /** Shown in place of the team's own */
  value?: GameMode
  onPicked?: (mode: GameMode) => void
  disabled?: boolean
  inline?: boolean
  stacked?: boolean
}) {
  const { t } = useTranslation('page_team')
  const scope = useContext(EnemyScopeContext)
  const database = useDatabase()
  const mode =
    value ??
    calculatorGameMode(
      scope === 'kqm'
        ? team.teamOpt?.kqm?.energyCalculator
        : team.teamOpt?.energyCalculator
    )
  const setEnemy = useSetEnemy(teamId)
  const set = (value: GameMode) => {
    setTeamGameMode(database, teamId, scope === 'kqm', value)
    setEnemy((enemy) => setGameModeEnergy(enemy, value))
    keepAsOwn(rotationIdOf(teamId, scope === 'kqm'), ['mode', 'isFull'])
    onPicked?.(value)
  }
  return (
    <Row
      label={t('enemy.gameMode', 'Game mode')}
      inline={inline}
      stacked={stacked}
    >
      <Segmented
        size="small"
        fullWidth={stacked}
        value={mode}
        onChange={set}
        aria-label={t('enemy.gameMode', 'Game mode')}
        options={[
          {
            value: 'abyss',
            label: stacked
              ? t('enemy.gameModeAbyssShort', 'Abyss')
              : t('enemy.gameModeAbyss', 'Spiral Abyss'),
            tip: t(
              'enemy.gameModeAbyssTip',
              'Enemies drop Energy particles: 9 over the clear time in the ER calculator.'
            ),
            disabled,
          },
          {
            value: 'stygian',
            label: stacked
              ? t('enemy.gameModeStygianShort', 'Stygian')
              : t('enemy.gameModeStygian', 'Stygian Onslaught'),
            tip: t(
              'enemy.gameModeStygianTip',
              'The boss drops no Energy particles: 0 in the ER calculator.'
            ),
            disabled,
          },
        ]}
      />
    </Row>
  )
}

/** Starting Energy for either game mode. */
export function StartEnergySetting({
  teamId,
  team,
  value,
  onPicked,
  disabled,
  inline,
  stacked,
}: {
  teamId: string
  team: Team
  /** Whether it is full, shown in place of the team's own */
  value?: boolean
  onPicked?: (isFull: boolean) => void
  disabled?: boolean
  inline?: boolean
  stacked?: boolean
}) {
  const { t } = useTranslation('page_team')
  const scope = useContext(EnemyScopeContext)
  const setEnemy = useSetEnemy(teamId)
  const full = value ?? !startsWithoutEnergy(team)
  const set = (fullEnergy: boolean) => {
    setEnemy((team) => {
      team.fightSettings = { ...team.fightSettings, fullEnergy }
    })
    keepAsOwn(rotationIdOf(teamId, scope === 'kqm'), ['isFull'])
    onPicked?.(fullEnergy)
  }
  return (
    <Row
      inline={inline}
      stacked={stacked}
      label={t('enemy.startEnergy', 'Energy at the start')}
    >
      <Segmented
        size="small"
        fullWidth={stacked}
        value={full ? 'full' : 'empty'}
        onChange={(v) => set(v === 'full')}
        aria-label={t('enemy.startEnergy', 'Energy at the start')}
        options={[
          {
            value: 'empty',
            label: t('enemy.startEnergyZero', 'Empty'),
            disabled,
          },
          {
            value: 'full',
            label: t('enemy.startEnergyFull', 'Full'),
            disabled,
          },
        ]}
      />
    </Row>
  )
}

/**
 * Members' HP at the start, in % of Max HP (kqmsim's start_hp%): full, or set per member. The
 * rotation tracks it from there (costs, drains, heals); what reads HP (Hu Tao, Homa, Bennett…) reads it
 */
export function StartHpSetting({
  teamId,
  team,
  disabled,
  inline,
}: {
  teamId: string
  team: Team
  disabled?: boolean
  inline?: boolean
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  const database = useDatabase()
  const setEnemy = useSetEnemy(teamId)
  const startHp = team.fightSettings?.startHp
  const [open, setOpen] = useState(false)
  const custom = open || !!startHp
  const members = team.loadoutData.flatMap((datum) => {
    const key = datum && database.teamChars.get(datum.teamCharId)?.key
    return key ? [key as CharacterKey] : []
  })
  const set = (key: CharacterKey, value: number | undefined) =>
    setEnemy((enemy) => {
      const next = { ...enemy.fightSettings?.startHp }
      if (value === undefined || value >= 100) delete next[key]
      else next[key] = value
      const { startHp: _old, ...rest } = enemy.fightSettings ?? {}
      enemy.fightSettings = Object.keys(next).length
        ? { ...rest, startHp: next }
        : rest
    })
  const full = () => {
    setOpen(false)
    setEnemy((enemy) => {
      if (!enemy.fightSettings?.startHp) return
      const { startHp: _old, ...rest } = enemy.fightSettings
      enemy.fightSettings = rest
    })
  }
  return (
    <Row inline={inline} label={t('enemy.startHp', 'HP at the start')}>
      <Segmented
        size="small"
        value={custom ? 'custom' : 'full'}
        onChange={(v) => (v === 'full' ? full() : setOpen(true))}
        aria-label={t('enemy.startHp', 'HP at the start')}
        options={[
          {
            value: 'full',
            label: t('enemy.startHpFull', 'Full'),
            tip: t(
              'enemy.startHpFullTip',
              'Everyone starts at full HP; costs, drains and heals change it from there.'
            ),
            disabled,
          },
          {
            value: 'custom',
            label: t('enemy.startHpCustom', 'Custom'),
            tip: t(
              'enemy.startHpCustomTip',
              'Set a member’s HP at the start, in % of Max HP.'
            ),
            disabled,
          },
        ]}
      />
      {custom &&
        members.map((key) => (
          <Box
            key={key}
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
          >
            <CharIconSide characterKey={key} />
            <SecondsField
              value={startHp?.[key]}
              min={1}
              max={100}
              placeholder="100"
              suffix="%"
              disabled={disabled}
              onChange={(value) => set(key, value)}
              aria-label={t('enemy.startHpOf', {
                defaultValue: 'HP at the start: {{name}}',
                name: t(
                  `charNames_gen:${charKeyToLocGenderedCharKey(key, gender)}`
                ),
              })}
            />
          </Box>
        ))}
    </Row>
  )
}
