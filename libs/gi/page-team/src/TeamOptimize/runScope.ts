import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { keepOnField } from '@genshin-optimizer/gi/db'

const scopes = new WeakMap<ArtCharDatabase, number>()
let nextScope = 0

export function teamRunKey(database: ArtCharDatabase, teamId: string) {
  let scope = scopes.get(database)
  if (scope === undefined) {
    scope = nextScope++
    scopes.set(database, scope)
  }
  return `${scope}:${teamId}`
}

export function teamRoster(database: ArtCharDatabase, teamId: string) {
  return JSON.stringify(
    database.teams.get(teamId)?.loadoutData.map((datum) => {
      if (!datum) return undefined
      const build =
        datum.buildType === 'tc'
          ? database.buildTcs.get(datum.buildTcId)
          : undefined
      return [
        database.teamChars.get(datum.teamCharId)?.key,
        datum.teamCharId,
        ...(build?.directStats
          ? [
              datum.buildTcId,
              build.directStats,
              build.weapon,
              build.artifact.sets,
              build.character,
            ]
          : []),
      ]
    }) ?? []
  )
}

export function sameBuildRoster(
  builds: Record<string, unknown>,
  members: readonly string[]
) {
  const keys = Object.keys(builds)
  return (
    keys.length === members.length && members.every((key) => keys.includes(key))
  )
}

type Places = ([CharacterKey, ...unknown[]] | null)[]

const membersOf = (roster: string) =>
  (JSON.parse(roster) as Places).flatMap((m) => (m ? [m[0]] : []))

/** A line-up (`teamRoster`) that is the same in whatever order its members stand */
export const unorderedRoster = (roster: string) =>
  JSON.stringify(
    (JSON.parse(roster) as Places)
      .flatMap((m) => (m ? [JSON.stringify(m)] : []))
      .sort()
  )

/** Where each of `now`'s places was in `was`; undefined when they are not the same members */
function movedFrom(was: string, now: string) {
  if (was === now) return undefined
  try {
    const before = (JSON.parse(was) as Places).map(
      (m) => m && JSON.stringify(m)
    )
    const after = (JSON.parse(now) as Places).map((m) => m && JSON.stringify(m))
    const from = after.map((m) => (m ? before.indexOf(m) : -1))
    return before.filter(Boolean).length === after.filter(Boolean).length &&
      after.every((m, i) => !m || from[i] >= 0)
      ? from
      : undefined
  } catch {
    return undefined
  }
}

/** Whether two line-ups (`teamRoster`) have the same members, in whatever order */
export const sameRoster = (a: string, b: string) => a === b || !!movedFrom(a, b)

/**
 * A run with what it kept for each place of the team in the order the members have now: one moved
 * since is no other line-up
 */
export function runAsPlaced<
  R extends {
    roster?: string
    requirementsKey?: string
    inputsKey?: string
    teamOpt?: TeamOpt
  },
>(run: R, roster: string): R {
  const from = run.roster ? movedFrom(run.roster, roster) : undefined
  if (!run.roster || !from) return run
  const placed = (list: unknown[]) => from.map((i) => list[i] ?? null)
  const { requirementsKey, inputsKey, teamOpt } = run
  const inputs = inputsKey && JSON.parse(inputsKey)
  return {
    ...run,
    roster,
    ...(requirementsKey && {
      requirementsKey: JSON.stringify(placed(JSON.parse(requirementsKey))),
    }),
    ...(inputs && {
      inputsKey: JSON.stringify({ ...inputs, members: placed(inputs.members) }),
    }),
    ...(teamOpt && {
      teamOpt: keepOnField(teamOpt, membersOf(run.roster), membersOf(roster)),
    }),
  }
}
