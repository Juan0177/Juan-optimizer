import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import { automaticEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { SimTeam, TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  simTeamOf,
  teamBurstEvery,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import type { Team } from '@genshin-optimizer/gi/db'
import { handSetCadences } from '@genshin-optimizer/gi/rotation-search'
import type { i18n } from 'i18next'
import { memberNamesOf } from './memberNames'
import {
  cadencePrint,
  enemyPrint,
  teamRotationEnergyAsync,
} from './rotationReplay'
import type { Database } from './rotationStore'
import { savedPlayedRotationKey } from './rotationStore'

/**
 * A play of the written rotation for its ER inputs (`teamRotationEnergyAsync`): its length (s),
 * and the length with Sacrificial Skill resets when they change it (the play has none)
 */
export interface WorkedEnergy {
  for: string
  energy?: RotationEnergy
  rotationTime?: number
  sacrificialRotationTime?: number
}

/** The last play of each team's written rotation for its ER inputs (by its play key) */
const playedEnergy = new WeakMap<Database, Map<string, WorkedEnergy>>()

/**
 * What the ER inputs of a rotation (`playedRotationKey`) follow from: how `own` plays it on the
 * team's enemy, with the Burst cadences set by hand on their chips. Not the saved measured ones:
 * the play measures those (`measuredEnergy`)
 */
export const energyPlayKey = (
  written: string,
  own: SimTeam,
  team: Team | undefined
) =>
  `${written}|${JSON.stringify([
    own.constellations,
    own.gear,
    enemyPrint(team),
    handSetCadences(team?.teamOpt?.energyCalculator),
  ])}`

/** The play of `key`, when it was the team's last one */
export function energyPlayed(database: Database, teamId: string, key: string) {
  const last = playedEnergy.get(database)?.get(teamId)
  return last?.for === key ? last : undefined
}

/** Plays the written rotation for its ER inputs, kept for the next page that asks */
export async function playEnergy(
  key: string,
  args: Parameters<typeof teamRotationEnergyAsync>[0],
  cancelled: () => boolean,
  keptFor: Database = args.database
): Promise<WorkedEnergy | undefined> {
  const result = await teamRotationEnergyAsync(args, cancelled).catch(
    () => undefined
  )
  if (cancelled()) return undefined
  const worked: WorkedEnergy = {
    for: key,
    energy: result?.energy,
    rotationTime: result?.rotationTime,
    sacrificialRotationTime: result?.sacrificialRotationTime,
  }
  const byTeam = playedEnergy.get(keptFor) ?? new Map<string, WorkedEnergy>()
  playedEnergy.set(keptFor, byTeam)
  byTeam.set(args.teamId, worked)
  return worked
}

/** Imported or entered builds only, which Team optimize calculates as they are */
const calculatedAsIs = (
  database: Database,
  team: Team,
  members: TeamOptMember[]
) =>
  members.every((m) => m.isTc) &&
  (!!team.importedFrom ||
    members.some(
      (m) => database.buildTcs.get(m.loadoutDatum.buildTcId)?.directStats
    ))

/**
 * Automatic ER measured again as Team optimize does on opening, for the pages beside it: how often
 * each Burst is used is part of the rotation's damage. True when that changed: the saved rotation
 * is then to be played again (`refreshSavedRotation`).
 */
export async function refreshAutomaticEnergy(
  database: Database,
  teamId: string,
  { i18n, gender }: { i18n: i18n; gender: GenderKey },
  cancelled: () => boolean = () => false,
  /** Whose plays are kept, for a `database` that is a copy of it */
  keptFor: Database = database
): Promise<boolean> {
  const inputs = () => {
    const team = database.teams.get(teamId)
    const written = savedPlayedRotationKey(database, teamId)
    if (!team?.teamOpt || !written) return undefined
    const { teamOpt } = team
    const members = teamOptMembers(database, teamId)
    if (
      teamOpt.energySource === 'manual' ||
      (!teamOpt.energySource && calculatedAsIs(database, team, members))
    )
      return undefined
    const own = simTeamOf(members, database)
    const key = energyPlayKey(written, own, team)
    return { teamOpt, written, members, own, key }
  }
  const start = inputs()
  if (!start || cancelled()) return false
  const worked =
    energyPlayed(keptFor, teamId, start.key) ??
    (await playEnergy(
      start.key,
      {
        database,
        teamId,
        members: start.members,
        gender,
        names: memberNamesOf(start.members, i18n, gender),
        team: start.own,
        fixed: handSetCadences(start.teamOpt.energyCalculator),
      },
      cancelled,
      keptFor
    ))
  const now = inputs()
  if (!worked?.energy || cancelled() || now?.key !== start.key) return false
  const { teamOpt, written, members, own } = now
  const keys = members.map((m) => m.characterKey)
  const next = {
    ...teamOpt,
    energySource: 'calculator' as const,
    energyCalculator: automaticEnergyCalculator(
      keys,
      teamOpt.energyCalculator,
      worked.rotationTime || (teamOpt.rotationTime ?? 20),
      teamOpt.onField ?? keys[0],
      own.constellations,
      worked.energy
    ),
    energyRotation: written,
  }
  if (
    cadencePrint(teamBurstEvery(next)) === cadencePrint(teamBurstEvery(teamOpt))
  )
    return false
  database.teams.initializeSettings(teamId, (team) => {
    team.teamOpt = next
  })
  return true
}
