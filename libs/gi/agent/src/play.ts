import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import {
  automaticEnergyCalculator,
  calculateEnergyRecharge,
} from '@genshin-optimizer/engine/energy'
import type { FightEstimate } from '@genshin-optimizer/engine/fight'
import type { TeamOptEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import {
  evaluateTeamRotation,
  teamEnergyOf,
  teamOptCurrentSettings,
  teamOptHitUIData,
  teamOptSheetUIData,
} from '@genshin-optimizer/engine/optimizers/team'
import type {
  RotationMember,
  RotationWait,
} from '@genshin-optimizer/engine/sim'
import type { RunAttackState } from '@genshin-optimizer/engine/team'
import {
  favoniusHolders,
  measuredEnergy,
  simTeamOf,
  simulateWritten,
  teamOptMembers,
  withFavoniusCrit,
  writtenTeamReplay,
} from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  GenderKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOpt,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import type { TabRotation } from '@genshin-optimizer/gi/rotation-search'
import { energyPlay } from '@genshin-optimizer/gi/rotation-search'
import { teamFight } from '@genshin-optimizer/gi/team-play'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { AgentError } from './catalog/types'

/** A team's rotation as it was played, and what came of it */
export interface PlayedTeam {
  /** The rotation's damage, by member and by attack (`attacks`, as `teamOpt.attacks` lists them) */
  evaluation: TeamOptEvaluation
  teamOpt: TeamOpt
  /** How the fight against an enemy with HP goes */
  fight?: FightEstimate
  /** The states bonuses on the enemy's HP are in for their share of the fight */
  attackStates?: RunAttackState[]
  /** A rotation's length, s, to 0.1 as the site shows it */
  seconds: number
  warnings: string[]
  /** What each rotation waits for */
  waits: RotationWait[]
  /** Seconds on the field per rotation */
  fieldTime: Partial<Record<CharacterKey, number>>
  /** The Energy Recharge (%) each member's Bursts need; not finite: no amount is enough */
  energyNeeds: Partial<Record<CharacterKey, number>>
  /** How many rotations each Burst comes round in, where that is not every one */
  burstEvery: Partial<Record<CharacterKey, number>>
  /** Stats as most of a member's hits find them, and as its character screen shows them */
  inRotation: Partial<Record<CharacterKey, UIData>>
  onScreen: Partial<Record<CharacterKey, UIData>>
}

export interface PlayArgs {
  database: ArtCharDatabase
  teamId: string
  gender: GenderKey
  names: RotationMember[]
  text: string
  /** Its first rotation, and how it is played */
  saved: TabRotation
}

/** What the rotation gives each member's Bursts, at the Burst cadence it can fund */
function rotationEnergy({
  database,
  teamId,
  gender,
  names,
  text,
  saved,
}: PlayArgs): { energy: RotationEnergy; rotationTime: number } | undefined {
  const members = teamOptMembers(database, teamId)
  const played = {
    text,
    ...saved,
    names,
    members,
    database,
    teamId,
    gender,
    team: simTeamOf(members, database),
  }
  return measuredEnergy(
    members.map((m) => m.characterKey),
    (burstEvery) => {
      const play = energyPlay(played, burstEvery)
      return teamEnergyOf(play, simulateWritten(play))
    }
  )
}

/** A saved team's settings with its Energy worked out from the rotation */
export function automaticSettings(args: PlayArgs) {
  const { database, teamId, text } = args
  const members = teamOptMembers(database, teamId)
  const keys = members.map((m) => m.characterKey)
  const saved = database.teams.get(teamId)!.teamOpt!
  const measured = rotationEnergy(args)
  if (!measured) throw new AgentError(noActions(text))
  return {
    ...saved,
    energySource: 'calculator',
    energyCalculator: automaticEnergyCalculator(
      keys,
      saved.energyCalculator,
      measured.rotationTime,
      saved.onField ?? keys[0]!,
      simTeamOf(members, database).constellations,
      measured.energy
    ),
  } satisfies TeamOpt
}

type ByMember<Value> = Partial<Record<CharacterKey, Value>>

/** What members hold that can give Energy */
export interface HeldGear {
  weapons: ByMember<WeaponKey>
  refinements: ByMember<number>
  sets: ByMember<Partial<Record<string, number>>>
}

export function heldGear(database: ArtCharDatabase, teamId: string): HeldGear {
  const members = teamOptMembers(database, teamId)
  const { gear } = simTeamOf(members, database)
  const held: HeldGear = { weapons: {}, refinements: {}, sets: {} }
  for (const { characterKey: key } of members) {
    const own = gear[key]
    if (!own) continue
    held.weapons[key] = own.weapon
    held.refinements[key] = own.refinement
    held.sets[key] = own.sets
  }
  return held
}

/** The Energy Recharge (%) each member's Bursts need; not finite: no amount is enough */
export function energyNeedsOf(
  keys: readonly CharacterKey[],
  calculator: TeamOptEnergyCalculator,
  { weapons, refinements, sets }: HeldGear
) {
  const result = calculateEnergyRecharge(
    keys,
    calculator,
    weapons,
    refinements,
    sets
  )
  const needs: ByMember<number> = {}
  for (const key of keys) {
    const required =
      result.tracked?.[key]?.required ?? result.members[key]?.required ?? 0
    const target = result.targets[key]
    if (!Number.isFinite(required)) needs[key] = Number.POSITIVE_INFINITY
    else if (target !== undefined) needs[key] = target
  }
  return { needs, members: result.members, errors: result.errors }
}

/** How many rotations each Burst comes round in, where that is not every one */
export const burstEveryOf = (
  keys: readonly CharacterKey[],
  { members }: TeamOptEnergyCalculator
): ByMember<number> =>
  Object.fromEntries(
    keys.flatMap((key) => {
      const every = members[key]?.burstEvery ?? 1
      return every > 1 ? [[key, every]] : []
    })
  )

/**
 * A saved team's rotation played with the builds it has, each Burst as often as its Energy allows:
 * what Stellar Optimizer's team page works out for the same team
 */
export async function playTeam(args: PlayArgs): Promise<PlayedTeam> {
  const { database, teamId, gender, names, text, saved } = args
  const members = teamOptMembers(database, teamId)
  const keys = members.map((m) => m.characterKey)
  const own = simTeamOf(members, database)
  const settings = automaticSettings(args)
  const { energyCalculator } = settings
  const warnings: string[] = []
  const play = writtenTeamReplay({
    database,
    teamId,
    members,
    gender,
    names,
    teamOpt: settings,
    text,
    ...saved,
    warnings,
    includeEnergy: false,
  })?.({ gear: own.gear, overrides: {} })
  if (!play?.rotationTime) throw new AgentError(noActions(text))
  const teamOpt: TeamOpt = {
    ...settings,
    attacks: play.attacks,
    rotationTime: play.rotationTime,
  }
  const fight = await teamFight({
    play: {
      database,
      teamId,
      gender,
      members,
      names,
      text,
      team: own,
      ...saved,
    },
    teamOpt,
  })
  const evaluation =
    fight?.evaluation ??
    evaluateTeamRotation(
      database,
      teamId,
      gender,
      teamOptCurrentSettings(database, teamId, teamOpt)
    )
  if (!evaluation) throw new Error('The team could not be calculated.')
  const held = heldGear(database, teamId)
  const { needs } = energyNeedsOf(
    keys,
    withFavoniusCrit(
      database,
      teamId,
      gender,
      energyCalculator,
      favoniusHolders(held.weapons)
    ),
    held
  )
  return {
    evaluation,
    teamOpt,
    ...(fight?.estimate && { fight: fight.estimate }),
    ...(fight?.states && { attackStates: fight.states }),
    seconds: play.rotationTime,
    warnings: [...new Set(warnings)],
    waits: play.stalls ?? [],
    fieldTime: play.fieldTime ?? {},
    energyNeeds: needs,
    burstEvery: burstEveryOf(keys, energyCalculator),
    inRotation: teamOptHitUIData(database, teamId, gender, teamOpt) ?? {},
    onScreen: teamOptSheetUIData(database, teamId, gender, teamOpt) ?? {},
  }
}

const noActions = (text: string) =>
  `The rotation "${text.slice(0, 200)}" has no actions to play. Write one loop as steps, e.g. "Raiden E -> Xingqiu E Q N1".`
