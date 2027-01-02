import type { FightEstimate, FightNote } from '@genshin-optimizer/engine/fight'
import { FIGHT_LIMIT } from '@genshin-optimizer/engine/fight'
import { damageParts } from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { uiInput } from '@genshin-optimizer/gi/wr'
import { fightText } from './fight'
import type { AgentNames } from './names'
import type { PlayedTeam } from './play'
import type { AskedMember, WholeTeam } from './team'
import { keysOf } from './team'

/** The Energy Recharge a Burst needs that none charges in time */
export const NO_AMOUNT = 'more than any build has'

export const rounded = (value: number, digits = 0) =>
  Math.round(value * 10 ** digits) / 10 ** digits

/** "226,608" */
export const thousands = (value: number) =>
  Math.round(value).toLocaleString('en-US')

/** "+2.1%", what a value is over another */
export function percentGain(value: number, from: number) {
  const percent = rounded((value / from - 1) * 100, 1)
  return `${percent > 0 ? '+' : ''}${percent}%`
}

/** The stats that tell a build, as the game shows them (46.6 for 46.6%) */
function statsOf(data: UIData | undefined, key: CharacterKey) {
  if (!data) return undefined
  const total = uiInput.total
  const flat = (stat: 'hp' | 'atk' | 'def' | 'eleMas') =>
    rounded(data.get(total[stat]).value)
  const percent = (stat: 'critRate_' | 'critDMG_' | 'enerRech_') =>
    rounded(data.get(total[stat]).value * 100, 1)
  const bonus = `${getCharEle(key)}_dmg_` as const
  return {
    hp: flat('hp'),
    atk: flat('atk'),
    def: flat('def'),
    eleMas: flat('eleMas'),
    critRate_: percent('critRate_'),
    critDMG_: percent('critDMG_'),
    enerRech_: percent('enerRech_'),
    [bonus]: rounded(data.get(total[bonus]).value * 100, 1),
  }
}

const KINDS: Record<string, string> = {
  normal: 'Normal Attacks',
  charged: 'Charged Attacks',
  plunging: 'Plunging Attacks',
  skill: 'Elemental Skill',
  burst: 'Elemental Burst',
  passive1: 'Passive 1',
  passive2: 'Passive 2',
  passive3: 'Passive 3',
  lockedPassive: 'Locked Passive',
  sprint: 'Alternate Sprint',
  nicole: "Nicole's Astral Projections",
}

export const spaced = (key: string) =>
  key.replace(/_/g, ' ').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')

/** What an attack counts as in a breakdown */
function sourceOf({ path }: TeamOptAttack, names: AgentNames) {
  const [section = '', name = ''] = path
  const [kind, item] = section.split(':')
  if (kind === 'weapon' && item) return names.weaponName(item as WeaponKey)
  if (kind === 'artifact' && item) return names.setName(item as never)
  if (section === 'reaction') return `Reaction: ${spaced(name).toLowerCase()}`
  const constellation = /^constellation(\d)$/.exec(section)?.[1]
  if (constellation) return `Constellation ${constellation}`
  return KINDS[section] ?? spaced(section)
}

function damageBySource(
  played: PlayedTeam,
  key: CharacterKey,
  names: AgentNames
) {
  const sums = new Map<string, number>()
  for (const part of damageParts(played.evaluation, key)) {
    const attack = played.teamOpt.attacks[part.trigger]?.[part.attack]
    if (!attack || !(part.damage > 0)) continue
    const source = sourceOf(attack, names)
    sums.set(source, (sums.get(source) ?? 0) + part.damage)
  }
  return [...sums]
    .sort((a, b) => b[1] - a[1])
    .map(([source, damage]) => ({ source, damage: rounded(damage) }))
}

/** What a reader should know of how the fight against a boss goes */
const FIGHT_NOTES: Partial<Record<FightNote, string>> = {
  mechanics: "Its HP divided by the team's DPS: its mechanics are not counted.",
  opening:
    'The fight starts with empty Energy, so its first rotation is weaker.',
  noHornRemoval:
    'No Hydro, Electro, Cryo, Anemo or Geo is applied: its horns never break.',
  noHealer: 'No healer: the team stays in its Radiant Cocoon.',
  noShield: 'No shield is up as its big attack lands.',
}

const fightOf = ({ seconds, notes }: FightEstimate) => ({
  secondsToDefeat:
    seconds === undefined ? `more than ${FIGHT_LIMIT}` : rounded(seconds, 1),
  notes: notes.flatMap((note) => FIGHT_NOTES[note] ?? []),
})

/** What a played team comes to, for programs */
export function outcomeOf(
  { members }: WholeTeam,
  played: PlayedTeam,
  names: AgentNames
) {
  const { evaluation, seconds, fight } = played
  return {
    dps: rounded(evaluation.total / seconds),
    rotationSeconds: seconds,
    damagePerRotation: rounded(evaluation.total),
    ...(fight && { enemyFight: fightOf(fight) }),
    members: members.map(({ characterKey: key }) => {
      const damage = evaluation.members[key] ?? 0
      const onScreen = statsOf(played.onScreen[key], key)
      const needs = played.energyNeeds[key]
      const every = played.burstEvery[key]
      return {
        character: names.characterName(key),
        dps: rounded(damage / seconds),
        damagePerRotation: rounded(damage),
        sharePercent: rounded((100 * damage) / (evaluation.total || 1), 1),
        fieldSeconds: rounded(played.fieldTime[key] ?? 0, 1),
        energyRecharge: {
          has: onScreen?.enerRech_,
          ...(needs !== undefined && {
            needs: Number.isFinite(needs) ? rounded(needs, 1) : NO_AMOUNT,
          }),
          ...(every && { burstEveryNthRotation: every }),
        },
        statsOnCharacterScreen: onScreen,
        statsInRotation: statsOf(played.inRotation[key], key),
        damageBySource: damageBySource(played, key, names),
      }
    }),
  }
}

export type TeamOutcome = ReturnType<typeof outcomeOf>

/** "The Catch R5, 4 Emblem of Severed Fate, Energy Recharge / Electro / CRIT Rate" */
export function buildLine(
  { build, constellation }: AskedMember,
  names: AgentNames
) {
  const { weapon, sets, mains } = build
  return [
    `C${constellation}`,
    weapon && `${names.weaponName(weapon.key)} R${weapon.refinement}`,
    Object.entries(sets ?? {})
      .map(([key, count]) => `${count} ${names.setName(key as never)}`)
      .join(' + '),
    [mains.sands, mains.goblet, mains.circlet]
      .filter((key) => key !== undefined)
      .map((key) => mainStatName(key!))
      .join(' / '),
  ]
    .filter(Boolean)
    .join(', ')
}

const STATS: Record<string, string> = {
  hp_: 'HP%',
  atk_: 'ATK%',
  def_: 'DEF%',
  eleMas: 'EM',
  enerRech_: 'ER',
  critRate_: 'CRIT Rate',
  critDMG_: 'CRIT DMG',
  heal_: 'Healing',
  pyro_dmg_: 'Pyro',
  hydro_dmg_: 'Hydro',
  electro_dmg_: 'Electro',
  cryo_dmg_: 'Cryo',
  anemo_dmg_: 'Anemo',
  geo_dmg_: 'Geo',
  dendro_dmg_: 'Dendro',
  physical_dmg_: 'Physical',
}

/** "CRIT Rate", as players say it */
export const mainStatName = (key: string) => STATS[key] ?? key

/** The same for a reader, short: some apps show an agent only this */
export function outcomeText(
  team: WholeTeam,
  outcome: TeamOutcome,
  names: AgentNames,
  {
    assumptions,
    warnings,
  }: { assumptions: readonly string[]; warnings: readonly string[] }
) {
  return [
    `${keysOf(team).map(names.characterName).join(' / ')}: ${thousands(outcome.dps)} DPS (${thousands(outcome.damagePerRotation)} damage per ${outcome.rotationSeconds} s rotation; ${fightText(team, names)}).`,
    ...outcome.members.map((member, i) => {
      const { has, needs } = member.energyRecharge
      return `- ${member.character}: ${thousands(member.dps)} DPS, ${member.sharePercent}% (${buildLine(team.members[i]!, names)}; ER ${has}%${needs === undefined ? '' : `, needs ${typeof needs === 'number' ? `${needs}%` : needs}`})`
    }),
    ...(outcome.enemyFight
      ? [
          [
            typeof outcome.enemyFight.secondsToDefeat === 'number'
              ? `The enemy is defeated in about ${outcome.enemyFight.secondsToDefeat} s.`
              : `The enemy is not defeated within ${FIGHT_LIMIT} s.`,
            ...outcome.enemyFight.notes,
          ].join(' '),
        ]
      : []),
    ...rotationText(team),
    ...(assumptions.length ? [`Assumed: ${assumptions.join(' ')}`] : []),
    ...(warnings.length ? [`Notes: ${warnings.join(' ')}`] : []),
  ].join('\n')
}

export const rotationText = ({
  rotation,
  opener,
}: {
  rotation: string
  opener?: string
}) => [
  `Rotation: ${rotation}`,
  ...(opener ? [`First rotation: ${opener}`] : []),
]
