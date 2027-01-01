/**
 * What a character is in the known teams: some are played for their damage, others they help. The
 * pages show each role by itself, and tools/seo-builds/teams.mjs computes what constellations add in
 * the best team of each.
 */
import type { Upgrades } from './facts'
import type { Team, TeamMember } from './teams.mts'

/** Whoever a team is built around is its DPS when they do this much of the damage (%) */
const CARRIES = 20
/** …and anyone else when they clearly do most of it: a sub-DPS can do about half */
const MOST = 52
/** Who usually does this much of it besides the DPS is there for it */
const SUB_DPS = 20
/** The DPS role comes first, unless its best team does less than this share of the best they help in */
const KNOWN_FOR = 0.6

export interface OwnTeam {
  team: Team
  member: TeamMember
}
export type RoleId = 'dps' | 'support'
export interface TeamRole {
  id: RoleId
  kind: 'DPS' | 'sub-DPS' | 'driver' | 'support'
  /** most DPS first */
  teams: OwnTeam[]
}

export const teamsOf = (name: string, teams: readonly Team[]): OwnTeam[] =>
  teams.flatMap((team) => {
    const member = team.members.find((m) => m.character === name)
    return member ? [{ team, member }] : []
  })

const isBuiltAround = ({ team, member }: OwnTeam) =>
  team.mainDps === member.character
const isDps = (own: OwnTeam) =>
  own.member.sharePercent >= (isBuiltAround(own) ? CARRIES : MOST)

const median = (values: number[]) =>
  values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!

/** Less of a difference than this is from rounding */
const SAME = 0.0005

/** Whether the numbers by constellation are for this team as it is now */
export function hasNumbersFor(
  { team, member }: OwnTeam,
  upgrades: Upgrades | undefined
) {
  if (!upgrades) return false
  const { members, free } = upgrades
  return (
    members.join() === team.members.map((m) => m.character).join() &&
    Math.abs(free[member.constellation]! / team.dps - 1) < SAME
  )
}

/** `teams`: all there are, most DPS first. The role they are known for comes first */
export function rolesIn(name: string, teams: readonly Team[]): TeamRole[] {
  const own = teamsOf(name, teams)
  const dps = own.filter(isDps)
  // (a team of their own where others do the damage makes no supporter of a DPS)
  if (own.every(isBuiltAround))
    return own.length
      ? [
          dps.length
            ? { id: 'dps', kind: 'DPS', teams: own }
            : { id: 'support', kind: 'driver', teams: own },
        ]
      : []
  const helps = own.filter((each) => !isDps(each))
  const shares = helps.map(({ member }) => member.sharePercent)
  const roles: TeamRole[] = [
    { id: 'dps', kind: 'DPS', teams: dps },
    {
      id: 'support',
      kind: median(shares) >= SUB_DPS ? 'sub-DPS' : 'support',
      teams: helps,
    },
  ]
  const [first, second] = roles.map(({ teams: [best] }) => best?.team.dps ?? 0)
  return (first! < KNOWN_FOR * second! ? roles.reverse() : roles).filter(
    ({ teams }) => teams.length
  )
}
