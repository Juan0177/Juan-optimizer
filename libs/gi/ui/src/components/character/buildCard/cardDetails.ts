import {
  appliedStygianPreset,
  enemyFreezeImmune,
} from '@genshin-optimizer/engine/fight'
import type {
  CharacterKey,
  ElementWithPhyKey,
} from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import type { Team, TeamOpt } from '@genshin-optimizer/gi/db'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import type { TFunction } from 'i18next'
import type { RunEnemy } from '../../enemy/EnemySummary'
import { stygianBossName, stygianPhaseName } from '../../enemy/StygianPreset'

const capital = (key: string) => key[0].toUpperCase() + key.slice(1)
const elementName = (t: TFunction, element: string) =>
  t(`sheet_gen:element.${element}`, { defaultValue: capital(element) })

/**
 * An enemy's RES in a few words: the value most elements share, then the elements that differ,
 * grouped by value ("RES 10%, Pyro/Hydro 50%, Geo immune")
 */
export function condensedRes(
  t: TFunction,
  enemyOverride: Team['enemyOverride']
): string {
  const byValue = new Map<number, ElementWithPhyKey[]>()
  for (const element of allElementWithPhyKeys) {
    const value = enemyOverride[`${element}_enemyRes_`] ?? 10
    byValue.set(value, [...(byValue.get(value) ?? []), element])
  }
  const [base] = [...byValue].sort(
    ([a, x], [b, y]) =>
      y.length - x.length || (a === 10 ? -1 : b === 10 ? 1 : 0)
  )[0]
  const show = (value: number) =>
    value === Number.MAX_VALUE
      ? t('page_team:enemyEditor.resImmune', 'immune')
      : `${value}%`
  return [
    `${t('page_team:enemyEditor.summaryRes', 'RES')} ${show(base)}`,
    ...[...byValue]
      .filter(([value]) => value !== base)
      .sort(([a], [b]) => a - b)
      .map(
        ([value, elements]) =>
          `${elements.map((e) => elementName(t, e)).join('/')} ${show(value)}`
      ),
  ].join(', ')
}

/**
 * An enemy in one line for a picture: the boss it is, its level, its RES (condensed), its DEF
 * changes, and how it reacts (can't be frozen, its innate aura)
 */
export function enemyDetails(t: TFunction, enemy: RunEnemy): string {
  const { enemyOverride } = enemy
  const preset = appliedStygianPreset(enemy)
  const defRed = enemyOverride.enemyDefRed_ ?? 0
  const defIgn = enemyOverride.enemyDefIgn_ ?? 0
  return [
    preset &&
      `${stygianBossName(t, preset.boss.id)}${
        preset.phase.key !== preset.boss.main
          ? ` (${stygianPhaseName(t, preset.phase.key)})`
          : ''
      }`,
    t('page_team:enemyEditor.summaryLevel', {
      defaultValue: 'Lv. {{level}}',
      level: enemyOverride.enemyLevel ?? 100,
    }),
    condensedRes(t, enemyOverride),
    !!defRed &&
      t('page_team:enemyEditor.summaryDefRed', {
        defaultValue: 'DEF −{{value}}%',
        value: defRed,
      }),
    !!defIgn &&
      t('page_team:enemyEditor.summaryDefIgn', {
        defaultValue: 'DEF ignored {{value}}%',
        value: defIgn,
      }),
    enemyFreezeImmune(enemy) &&
      t('page_team:enemyEditor.summaryFreezeImmune', 'Immune to freeze'),
    enemy.innateAura &&
      t('page_team:enemyEditor.summaryInnateAuraOf', {
        defaultValue: 'Innate {{element}}',
        element: elementName(t, enemy.innateAura),
      }),
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * The elements each member's Physical attacks took in the played rotation, as their damage counts
 * them: its own Elemental Infusion setting, or a kit's (Bennett's C6, Chongyun's field, its own
 * Skill). Catalysts are left out (their attacks are elemental already), and so are a bow's Charged
 * Attacks (an aimed shot's charge is its element).
 */
export function attackInfusions(
  attacks: TeamOpt['attacks']
): Partial<Record<CharacterKey, string[]>> {
  const out: Partial<Record<CharacterKey, string[]>> = {}
  for (const [key, list] of Object.entries(attacks)) {
    const characterKey = key as CharacterKey
    const weapon = getCharStat(characterKey).weaponType
    if (weapon === 'catalyst') continue
    const elements = new Set<string>()
    for (const attack of list ?? []) {
      if (!((attack.hits ?? 1) > 0)) continue
      if (attack.infusionAura) elements.add(attack.infusionAura)
      const kind = attack.path[0]
      const physical =
        kind === 'normal' ||
        kind === 'plunging' ||
        (kind === 'charged' && weapon !== 'bow')
      if (physical && attack.element && attack.element !== 'physical')
        elements.add(attack.element)
    }
    if (elements.size) out[characterKey] = [...elements].sort()
  }
  return out
}

/** An infusion's name ("Pyro Infusion") */
export const infusionName = (t: TFunction, element: string) =>
  t(`sheet:infusion.${element}`, {
    defaultValue: `${capital(element)} Infusion`,
  })

/** The members' infusions in one line ("Xiangling: Pyro Infusion · Chongyun: Cryo Infusion") */
export function infusionsText(
  t: TFunction,
  infusions: Partial<Record<CharacterKey, string[]>>,
  name: (characterKey: CharacterKey) => string
): string {
  return Object.entries(infusions)
    .map(
      ([key, elements]) =>
        `${name(key as CharacterKey)}: ${(elements ?? []).map((e) => infusionName(t, e)).join(', ')}`
    )
    .join(' · ')
}
