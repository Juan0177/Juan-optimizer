import {
  stygianBosses,
  stygianDifficulties,
  stygianFightModelled,
} from '@genshin-optimizer/engine/fight'
import { parseFrameData } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TabRotation } from '@genshin-optimizer/gi/rotation-search'
import type { TeamLinkTeamJson } from '@genshin-optimizer/gi/team-link'
import { teamLinkTiming } from '@genshin-optimizer/gi/team-link'
import { allInputPremodKeys } from '@genshin-optimizer/gi/wr-types'
import type { TeamInput } from './catalog/inputs'
import { AgentError } from './catalog/types'
import type { AgentNames } from './names'

type RotationJson = NonNullable<TeamLinkTeamJson['rotation']>

/** What a team fights and how, as a team link says it: absent where it is as for any team */
export interface AskedFight {
  enemy?: NonNullable<TeamLinkTeamJson['enemy']>
  fight?: NonNullable<TeamLinkTeamJson['fight']>
  buffs?: NonNullable<TeamLinkTeamJson['buffs']>
  /** How its rotation is played and counted */
  played?: Pick<RotationJson, 'ping' | 'countOpener' | 'playerSkill'> & {
    rotations?: number
  }
}

type FightInput = Pick<TeamInput, 'enemy' | 'fight' | 'buffs'>

/** Without what is undefined; nothing left: undefined */
function filled<Values extends object>(values: Values): Values | undefined {
  const kept = Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined)
  ) as Values
  return Object.keys(kept).length ? kept : undefined
}

/** What a boss brings: not to be given with it */
const BOSS_OWN = ['level', 'resistance', 'resistances', 'hp'] as const

/** A phase of a boss, where the team's DPS is told for one of them */
function askedPhase(id: number, asked: string, names: AgentNames) {
  if (stygianFightModelled(id))
    throw new AgentError(
      `The fight against ${names.bossName(id)} is played through all of its phases: leave "phase" out.`
    )
  const phases = stygianBosses
    .find((boss) => boss.id === id)!
    .phases.map(({ key }) => key)
  const phase = phases.find((key) => key === asked.trim().toLowerCase())
  if (phase) return phase
  throw new AgentError(
    `${names.bossName(id)} has no phase "${asked}": ${phases.join(', ')}.`
  )
}

function askedEnemy(
  { boss, difficulty, phase, ...enemy }: NonNullable<FightInput['enemy']>,
  names: AgentNames
): AskedFight['enemy'] {
  if (!boss) {
    if (difficulty || phase)
      throw new AgentError(
        `"${difficulty ? 'difficulty' : 'phase'}" goes with a Stygian Onslaught boss: name it in "boss". For any other enemy give its "level" and resistances.`
      )
    return filled(enemy)
  }
  const stygianBoss = names.boss(boss)
  const own = BOSS_OWN.filter((key) => enemy[key] !== undefined)
  if (own.length)
    throw new AgentError(
      `${names.bossName(stygianBoss)} has its own ${own.join(', ')}: leave ${own.length > 1 ? 'those' : 'it'} out ("difficulty" sets its level), or leave "boss" out for an enemy of your own.`
    )
  return filled({
    stygianBoss,
    difficulty,
    phase: phase && askedPhase(stygianBoss, phase, names),
    ...enemy,
  })
}

/** A member of the team by the name an input has it under */
export function memberNamed(
  name: string,
  members: readonly CharacterKey[],
  names: AgentNames,
  field: string
) {
  const key = names.character(name)
  if (members.includes(key)) return key
  throw new AgentError(
    `"${field}" names ${names.characterName(key)}, who is not in the team.`
  )
}

const BUFFS: ReadonlySet<string> = new Set(allInputPremodKeys)

function askedBuffs(
  buffs: NonNullable<FightInput['buffs']>,
  members: readonly CharacterKey[],
  names: AgentNames
): AskedFight['buffs'] {
  const each = Object.entries(buffs).flatMap(([who, stats]) => {
    const unknown = Object.keys(stats).filter((stat) => !BUFFS.has(stat))
    if (unknown.length)
      throw new AgentError(
        `No stat is called ${unknown.map((stat) => `"${stat}"`).join(', ')}. get_guide "stats" has their names, e.g. atk_, critRate_, burst_dmg_, all_dmg_, pyro_enemyRes_.`
      )
    const key =
      who.toLowerCase() === 'team'
        ? 'team'
        : memberNamed(who, members, names, 'buffs')
    return Object.keys(stats).length ? [[key, stats] as const] : []
  })
  return each.length ? Object.fromEntries(each) : undefined
}

/** The fight of a team as an agent wrote it, its names found */
export function askedFight(
  { enemy, fight = {}, buffs }: FightInput,
  members: readonly CharacterKey[],
  names: AgentNames
): AskedFight {
  const {
    rotationsCounted: rotations,
    openerCounted: countOpener,
    playerSkill,
    ping,
    startingHp,
    ...own
  } = fight
  if (countOpener && !rotations)
    throw new AgentError(
      '"openerCounted" is for the first rotations of a fight: give "rotationsCounted" too.'
    )
  const hp =
    startingHp &&
    filled(
      Object.fromEntries(
        Object.entries(startingHp).map(([name, percent]) => [
          memberNamed(name, members, names, 'startingHp'),
          percent,
        ])
      )
    )
  return (
    filled<AskedFight>({
      enemy: enemy && askedEnemy(enemy, names),
      fight: filled({ ...own, startingHp: hp }),
      buffs: buffs && askedBuffs(buffs, members, names),
      played: filled({ rotations, countOpener, playerSkill, ping }),
    }) ?? {}
  )
}

/** A team's fight as an agent writes it: it can change something and send it back */
export function fightInputOf(
  { enemy, fight, buffs, played }: AskedFight,
  names: AgentNames
): FightInput {
  const nameOf = (key: string) => names.characterName(key as CharacterKey)
  const named = <Value>(values: Record<string, Value>) =>
    Object.fromEntries(
      Object.entries(values).map(([key, value]) => [
        key === 'team' ? key : nameOf(key),
        value,
      ])
    )
  const { stygianBoss, ...others } = enemy ?? {}
  const { startingHp, ...own } = fight ?? {}
  const { rotations, countOpener, playerSkill, ping } = played ?? {}
  return (
    filled({
      enemy:
        enemy &&
        filled(
          stygianBoss
            ? {
                boss: names.bossName(stygianBoss),
                ...Object.fromEntries(
                  Object.entries(others).filter(
                    ([key]) => !(BOSS_OWN as readonly string[]).includes(key)
                  )
                ),
              }
            : others
        ),
      fight: filled({
        ...own,
        startingHp: startingHp && named(startingHp),
        rotationsCounted: rotations,
        openerCounted: countOpener,
        playerSkill,
        ping,
      }),
      buffs: buffs && named(buffs),
    } as FightInput) ?? {}
  )
}

/** A team's first rotation and how it is played, as a tab of the site has them */
export const tabRotation = ({
  opener = '',
  played: { ping, ...played } = {},
}: AskedFight & { opener?: string }): TabRotation => ({
  opener,
  timing: teamLinkTiming({
    text: '',
    opener,
    ...played,
    pingMs: ping,
    playerSkill: played.playerSkill === 'pro' ? undefined : played.playerSkill,
  }),
  frameData: parseFrameData(null),
})

const isStygian = ({ enemy, fight }: AskedFight) =>
  (fight?.mode ?? (enemy?.stygianBoss ? 'stygian' : 'abyss')) === 'stygian'

/** Where a team fights and how well it is played: what its known rotations are told apart by */
export const settingOf = (asked: AskedFight) =>
  `${isStygian(asked) ? 'stygian' : 'abyss'}-${asked.played?.playerSkill ?? 'pro'}`

/** The enemy's level, and its resistances: "10% RES (pyro 70%)" */
function enemyFigures({ enemy = {} }: AskedFight) {
  const { stygianBoss, difficulty = 'dire', resistance = 10 } = enemy
  const its =
    stygianBoss === undefined
      ? undefined
      : stygianDifficulties.find(({ key }) => key === difficulty)
  const others = Object.entries(enemy.resistances ?? {}).map(
    ([element, value]) => `${element} ${value}%`
  )
  return {
    level: its?.level ?? enemy.level ?? 100,
    ...(!its && {
      res: `${resistance}% RES${others.length ? ` (${others.join(', ')})` : ''}`,
    }),
  }
}

const difficultyName = ({
  difficulty = 'dire',
}: NonNullable<AskedFight['enemy']>) =>
  difficulty === 'dire' ? 'Dire' : 'Fearless'

/** "one level 100 enemy with 10% RES", "Wavebinder: Stormfang (Dire, level 110)" */
function enemyText(asked: AskedFight, names: AgentNames) {
  const { enemy } = asked
  const { level, res } = enemyFigures(asked)
  return enemy?.stygianBoss
    ? `${names.bossName(enemy.stygianBoss)} (${difficultyName(enemy)}, level ${level})`
    : `one level ${level} enemy with ${res}`
}

/** The enemy as a picture names it: "Lv. 100 · 10% RES" */
export function enemyOnPicture(asked: AskedFight, names: AgentNames) {
  const { enemy } = asked
  const { level, res } = enemyFigures(asked)
  return [
    enemy?.stygianBoss &&
      `${names.bossName(enemy.stygianBoss)} (${difficultyName(enemy)})`,
    `Lv. ${level}`,
    res,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** What a team's DPS is counted under, where it is not as for any team */
export function fightNotes(asked: AskedFight) {
  const { enemy, fight = {}, played = {}, buffs } = asked
  const isEmpty =
    (fight.startingEnergy ?? (isStygian(asked) ? 'empty' : 'full')) === 'empty'
  const { rotations, countOpener, playerSkill = 'pro', ping } = played
  return [
    ...(isStygian(asked) && !enemy?.stygianBoss ? ['Stygian Onslaught'] : []),
    ...(isStygian(asked) ? ['No Energy particles from enemies'] : []),
    ...(isEmpty ? ['Starting with empty Energy'] : []),
    ...(rotations
      ? [
          `Counted over the first ${rotations === 1 ? 'rotation' : `${rotations} rotations`}${countOpener ? ', the opener included' : ''}`,
        ]
      : []),
    ...(playerSkill !== 'pro'
      ? [`${playerSkill === 'normal' ? 'Normal' : 'Casual'} play`]
      : []),
    ...(ping !== undefined ? [`${ping} ms ping`] : []),
    ...(buffs ? ['With extra buffs'] : []),
  ]
}

/** What a team's DPS is against and counted over, for a reader */
export const fightText = (asked: AskedFight, names: AgentNames) =>
  [
    enemyText(asked, names),
    ...fightNotes(asked).map((note) =>
      note.replace(/^(?!Stygian)./, (first) => first.toLowerCase())
    ),
  ].join(', ')
