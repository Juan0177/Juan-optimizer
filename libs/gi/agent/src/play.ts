import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import {
  automaticEnergyCalculator,
  calculateEnergyRecharge,
} from '@genshin-optimizer/engine/energy'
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
import {
  favoniusHolders,
  KQM_REPEATS,
  measuredEnergy,
  parseFrameData,
  parseTiming,
  simTeamOf,
  simulateWritten,
  teamOptMembers,
  withFavoniusCrit,
  writtenTeamReplay,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { AgentError } from './catalog/types'

/** A team's rotation as it was played, and what came of it */
export interface PlayedTeam {
  /** The rotation's damage, by member and by attack (`attacks`, as `teamOpt.attacks` lists them) */
  evaluation: TeamOptEvaluation
  teamOpt: TeamOpt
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
  opener: string
}

/** What the rotation gives each member's Bursts, at the Burst cadence it can fund */
function rotationEnergy({
  database,
  teamId,
  gender,
  names,
  text,
  opener,
}: PlayArgs): { energy: RotationEnergy; rotationTime: number } | undefined {
  const members = teamOptMembers(database, teamId)
  const args = {
    text,
    opener,
    timing: parseTiming(null),
    frameData: parseFrameData(null),
    names,
    members,
    database,
    teamId,
    gender,
    openerWarning: (warning: string) => warning,
    team: simTeamOf(members, database),
    repeats: KQM_REPEATS,
    keep: 'last2' as const,
    samples: 32,
    sacrificial: false,
  }
  return measuredEnergy(
    members.map((m) => m.characterKey),
    (burstEvery) => {
      const played = { ...args, burstEvery }
      return teamEnergyOf(played, simulateWritten(played))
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

/**
 * A saved team's rotation played with the builds it has, each Burst as often as its Energy allows:
 * what Stellar Optimizer's team page works out for the same team
 */
export function playTeam(args: PlayArgs): PlayedTeam {
  const { database, teamId, gender, names, text, opener } = args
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
    opener,
    timing: parseTiming(null),
    frameData: parseFrameData(null),
    warnings,
    includeEnergy: false,
  })?.({ gear: own.gear, overrides: {} })
  if (!play?.rotationTime) throw new AgentError(noActions(text))
  const teamOpt: TeamOpt = {
    ...settings,
    attacks: play.attacks,
    rotationTime: play.rotationTime,
  }
  const evaluation = evaluateTeamRotation(
    database,
    teamId,
    gender,
    teamOptCurrentSettings(database, teamId, teamOpt)
  )
  if (!evaluation) throw new Error('The team could not be calculated.')
  const gearOf = <Value>(
    pick: (gear: NonNullable<(typeof own.gear)[CharacterKey]>) => Value
  ) =>
    Object.fromEntries(
      keys.flatMap((key) => {
        const gear = own.gear[key]
        return gear ? [[key, pick(gear)]] : []
      })
    ) as Partial<Record<CharacterKey, NonNullable<Value>>>
  const weapons = gearOf((gear) => gear.weapon)
  const needs = calculateEnergyRecharge(
    keys,
    withFavoniusCrit(
      database,
      teamId,
      gender,
      energyCalculator,
      favoniusHolders(weapons)
    ),
    weapons,
    gearOf((gear) => gear.refinement),
    gearOf((gear) => gear.sets)
  )
  return {
    evaluation,
    teamOpt,
    seconds: play.rotationTime,
    warnings: [...new Set(warnings)],
    waits: play.stalls ?? [],
    fieldTime: play.fieldTime ?? {},
    energyNeeds: Object.fromEntries(
      keys.flatMap((key) => {
        const required = needs.members[key]?.required
        const tracked = needs.tracked?.[key]?.required
        return Number.isFinite(tracked ?? required ?? 0)
          ? needs.targets[key] !== undefined
            ? [[key, needs.targets[key]]]
            : []
          : [[key, Number.POSITIVE_INFINITY]]
      })
    ),
    burstEvery: Object.fromEntries(
      keys.flatMap((key) => {
        const every = energyCalculator.members[key]?.burstEvery ?? 1
        return every > 1 ? [[key, every]] : []
      })
    ),
    inRotation: teamOptHitUIData(database, teamId, gender, teamOpt) ?? {},
    onScreen: teamOptSheetUIData(database, teamId, gender, teamOpt) ?? {},
  }
}

const noActions = (text: string) =>
  `The rotation "${text.slice(0, 200)}" has no actions to play. Write one loop as steps, e.g. "Raiden E -> Xingqiu E Q N1".`
