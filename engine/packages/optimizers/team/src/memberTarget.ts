import type { RunAttackState } from '@genshin-optimizer/engine/team'
import {
  teamOptCurrentWeapons,
  teamOptExtraBuffs,
  teamOptMembers,
  teamRotationNodes,
  teamStatFilters,
  withAttackStates,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import { constant, optimize, sum } from '@genshin-optimizer/gi/wr'
import type { evaluateTeamRotation } from './evaluate'

/**
 * Team optimize's rotation as its page evaluates it: the members' current builds, the team's
 * energy weapons lowering the members' Energy Recharge requirements
 */
export function teamOptCurrentSettings(
  database: ArtCharDatabase,
  teamId: string,
  teamOpt: TeamOpt,
  /** States every attack gets, as a run sets them (Wolf's Gravestone's uptime) */
  attackStates?: readonly RunAttackState[]
): Parameters<typeof evaluateTeamRotation>[3] {
  const members = teamOptMembers(database, teamId)
  return {
    arts: {},
    attacks: withAttackStates(teamOpt.attacks, attackStates),
    mainStatAssumptionLevel: teamOpt.assumeMaxMain ? 20 : 0,
    statFilters: teamStatFilters(
      Object.fromEntries(
        members.map((m) => [
          m.characterKey,
          database.optConfigs.get(m.teamChar.optConfigId)?.statFilters ?? {},
        ])
      ),
      teamOptCurrentWeapons(database, members),
      teamOpt
    ),
    onField: teamOpt.onField,
    ...teamOptExtraBuffs(
      teamOpt,
      members.map((m) => m.characterKey)
    ),
  }
}

/** A member's part of Team optimize's rotation, for the optimizers on its own page */
export interface MemberRotationTarget {
  /** The team's damage per rotation, with the member's artifact stats as `dyn` reads */
  team: OptNode
  /** The member's own hits' damage per rotation, likewise */
  member: OptNode
  /** The member's requirements as Team optimize sets them (Energy Recharge from the rotation) */
  constraints: { value: OptNode; min: number; path: string[] }[]
}

/**
 * The rotation's damage as a function of `characterKey`'s artifacts, the rest of the team
 * wearing its current builds: what a Team optimize run maximizes for that member
 */
export function memberRotationTarget(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  characterKey: CharacterKey,
  teamOpt: TeamOpt
): MemberRotationTarget | undefined {
  const settings = teamOptCurrentSettings(database, teamId, teamOpt)
  const nodes = teamRotationNodes(database, teamId, gender, {
    ...settings,
    dyn: characterKey,
  })
  if (!nodes) return undefined
  const total = (terms: typeof nodes.terms) =>
    terms.length ? sum(...terms.map((t) => t.node)) : constant(0)
  const own = nodes.constraints.filter((c) => c.characterKey === characterKey)
  const [team, member, ...values] = optimize(
    [
      total(nodes.terms),
      total(nodes.terms.filter((t) => t.characterKey === characterKey)),
      ...own.map((c) => c.value),
    ],
    {},
    ({ path: [p] }) => p !== 'dyn'
  )
  return {
    team,
    member,
    constraints: own.map(({ path, min }, i) => ({
      value: values[i],
      min,
      path,
    })),
  }
}
