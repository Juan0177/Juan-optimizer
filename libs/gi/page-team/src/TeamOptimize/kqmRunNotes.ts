import { getUnitStr } from '@genshin-optimizer/common/util'
import { appliedStygianPreset } from '@genshin-optimizer/engine/fight'
import { kqmTalentLevel } from '@genshin-optimizer/engine/optimizers/kqm'
import type { RotationTimingSettings } from '@genshin-optimizer/engine/sim'
import {
  DEFAULT_SWAP_FRAMES,
  firstRotations,
  STEADY_RANGE,
  timingPing,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import type { Team } from '@genshin-optimizer/gi/db'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { statName, stygianBossName } from '@genshin-optimizer/gi/ui'
import type { TFunction } from 'i18next'
import { kqmEnemyTeam } from '../Enemy/enemyScope'
import { calculatorGameMode } from '../Enemy/gameMode'
import { kqmStandardName } from './KqmStandard'

/** The ER calculator's enemy particles in the Spiral Abyss (`setGameMode`'s default) */
const ABYSS_PARTICLES = 9
const ELEMENT_NAME: Record<string, string> = {
  physical: 'Physical',
  anemo: 'Anemo',
  geo: 'Geo',
  electro: 'Electro',
  hydro: 'Hydro',
  pyro: 'Pyro',
  cryo: 'Cryo',
  dendro: 'Dendro',
}

/**
 * What a KQM family's results were run under, a note each (its original's settings, which its
 * versions share): the standard and talents, the rotations counted and the enemy's level; then only
 * what is set otherwise than by default. Stygian Onslaught (the Spiral Abyss goes unsaid), its
 * enemy particles set by hand, the boss or the enemy's own RES and DEF, freezing and its own
 * element set by hand, a start's Energy unlike its game mode's, ER typed in, extra buffs, a ping
 * of its own.
 */
export function kqmRunNotes({
  t,
  team,
  timing,
  charName,
}: {
  t: TFunction
  /** The family's original */
  team: Team
  /** Its KQM rotation's timing */
  timing: RotationTimingSettings
  charName: (key: CharacterKey) => string
}): string[] {
  const kqm = team.teamOpt?.kqm
  const enemy = kqmEnemyTeam(team)
  const talents = kqmTalentLevel(kqm)
  const first = firstRotations(timing)
  const notes = [
    t('page_team:teamOpt.kqm.share.standardTalents', {
      defaultValue: '{{standard}} · Talents {{talents}}',
      // (the family's: its members differ, so one set per member reads as Mixed)
      standard: Object.keys(kqm?.memberStandards ?? {}).length
        ? t('page_team:teamOpt.kqm.standardMixed', 'Mixed')
        : kqmStandardName(t, kqmStandardOf(kqm?.standard)),
      talents: `${talents}/${talents}/${talents}`,
    }),
    first === undefined
      ? t('page_team:teamOpt.timing.steady', {
          defaultValue: 'Steady DPS (rot {{from}}–{{to}})',
          ...STEADY_RANGE,
        })
      : t('page_team:teamOpt.timing.firstN', {
          defaultValue: 'First {{count}}',
          count: first,
        }),
  ]
  const calculator = kqm?.energyCalculator
  const stygian = calculatorGameMode(calculator) === 'stygian'
  if (stygian)
    notes.push(t('page_team:enemy.gameModeStygian', 'Stygian Onslaught'))
  else if (
    kqm?.energySource !== 'manual' &&
    calculator?.enemyParticles !== undefined &&
    calculator.enemyParticles !== ABYSS_PARTICLES
  )
    notes.push(
      t('page_team:teamOpt.versions.enemyParticles', {
        defaultValue: 'Enemy particles {{count}}',
        count: calculator.enemyParticles,
      })
    )
  const { enemyOverride } = enemy
  const level = enemyOverride.enemyLevel ?? 100
  const preset = appliedStygianPreset(enemy)
  notes.push(
    preset
      ? t('page_team:teamOpt.versions.boss', {
          defaultValue: '{{boss}} Lv. {{level}}',
          boss: stygianBossName(t, preset.boss.id),
          level,
        })
      : t('page_team:teamOpt.versions.enemyLevel', {
          defaultValue: 'Enemy Lv. {{level}}',
          level,
        })
  )
  // (a boss's RES are its own; a custom enemy's, those other than 10%: all alike, one note)
  if (!preset) {
    const res = allElementWithPhyKeys.map((e) => ({
      e,
      value: enemyOverride[`${e}_enemyRes_`] ?? 10,
    }))
    const shown = (value: number) =>
      value === Number.MAX_VALUE
        ? t('page_team:teamOpt.versions.immune', 'immune')
        : `${value}%`
    if (res.every((r) => r.value === res[0].value)) {
      if (res[0].value !== 10)
        notes.push(
          t('page_team:teamOpt.versions.res', {
            defaultValue: 'RES {{value}}',
            value: shown(res[0].value),
          })
        )
    } else
      for (const { e, value } of res)
        if (value !== 10)
          notes.push(
            t('page_team:teamOpt.versions.elementRes', {
              defaultValue: '{{element}} RES {{value}}',
              element: t(
                `page_team:teamOpt.timeline.aura.${e}`,
                ELEMENT_NAME[e]
              ),
              value: shown(value),
            })
          )
  }
  if (enemyOverride.enemyDefRed_)
    notes.push(
      t('page_team:enemyEditor.summaryDefRed', {
        defaultValue: 'DEF −{{value}}%',
        value: enemyOverride.enemyDefRed_,
      })
    )
  if (enemyOverride.enemyDefIgn_)
    notes.push(
      t('page_team:enemyEditor.summaryDefIgn', {
        defaultValue: 'DEF ignored {{value}}%',
        value: enemyOverride.enemyDefIgn_,
      })
    )
  // (kept only when it differs from the boss's, see `FreezeSetting`)
  if (enemy.freezeImmune !== undefined)
    notes.push(
      enemy.freezeImmune
        ? t('page_team:enemyEditor.summaryFreezeImmune', 'Immune to freeze')
        : t('page_team:enemyEditor.summaryFreezable', 'Can be frozen')
    )
  if (enemy.innateAura)
    notes.push(
      t('page_team:teamOpt.versions.innateAura', {
        defaultValue: '{{element}} aura',
        element: t(
          `page_team:teamOpt.timeline.aura.${enemy.innateAura}`,
          ELEMENT_NAME[enemy.innateAura]
        ),
      })
    )
  // (a Stygian fight, or a boss, starts empty and the Abyss full: a start set otherwise)
  const full = enemy.fightSettings?.fullEnergy
  if (full !== undefined && full === (stygian || !!preset))
    notes.push(
      full
        ? t('page_team:teamOpt.versions.startFull', 'Full Energy at the start')
        : t('page_team:teamOpt.versions.startEmpty', 'No Energy at the start')
    )
  if (kqm?.energySource === 'manual')
    notes.push(t('page_team:teamOpt.versions.manualEr', 'ER typed in'))
  for (const [who, stats] of Object.entries(kqm?.bonusStats ?? {})) {
    const list = Object.entries(stats ?? {})
      .filter(([, value]) => !!value)
      .map(
        ([key, value]) =>
          `${statName(key)} ${value! > 0 ? '+' : '−'}${+Math.abs(value!).toFixed(1)}${getUnitStr(key)}`
      )
    if (!list.length) continue
    notes.push(
      who === 'team'
        ? t('page_team:teamOpt.versions.teamBuffs', {
            defaultValue: 'Buffs: {{list}}',
            list: list.join(', '),
          })
        : t('page_team:teamOpt.versions.memberBuffs', {
            defaultValue: '{{name}}: {{list}}',
            name: charName(who as CharacterKey),
            list: list.join(', '),
          })
    )
  }
  if (
    timing.pingMs !== undefined ||
    (timing.swapFrames !== undefined &&
      timing.swapFrames !== DEFAULT_SWAP_FRAMES)
  )
    notes.push(
      t('page_team:teamOpt.versions.ping', {
        defaultValue: 'Ping {{ms}} ms',
        ms: timingPing(timing),
      })
    )
  if (timing.playerSkill && timing.playerSkill !== 'pro')
    notes.push(
      t('page_team:teamOpt.versions.playerSkill', {
        defaultValue: 'Player skill: {{skill}}',
        skill:
          timing.playerSkill === 'normal'
            ? t('page_team:teamOpt.timing.skillNormal', 'Normal')
            : t('page_team:teamOpt.timing.skillCasual', 'Casual'),
      })
    )
  return notes
}
