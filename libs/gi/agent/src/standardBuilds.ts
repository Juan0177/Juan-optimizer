import type {
  KqmResult,
  KqmStep,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  KQM_WEAPON_LIST,
  kqmDefaultExcludedWeapons,
  kqmRunner,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { parseFrameData, parseTiming } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  GenderKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOpt,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import type { AgentNames } from './names'
import type { AskedTeam, WholeTeam } from './team'
import { keysOf, rotationNames } from './team'
import { scratchTeam } from './teamDatabase'

/** What the members' builds keep to: whatever was given of them */
function locksOf(team: AskedTeam): Partial<TeamOptKqm> {
  const each = <Value>(
    pick: (member: AskedTeam['members'][number]) => Value | undefined
  ) => {
    const found = team.members.flatMap((member) => {
      const value = pick(member)
      return value === undefined ? [] : [[member.characterKey, value] as const]
    })
    return found.length
      ? (Object.fromEntries(found) as Partial<Record<CharacterKey, Value>>)
      : undefined
  }
  const lockedWeapons = each(
    ({ build: { weapon } }) =>
      weapon && [{ key: weapon.key, refinement: weapon.refinement }]
  )
  const lockedSets = each(({ build: { sets } }) => {
    const keys = Object.entries(sets ?? {}).flatMap(([key, count]) =>
      count >= 2 ? [key as ArtifactSetKey] : []
    )
    return keys.length ? keys : undefined
  })
  const lockedMains = each(({ build: { mains } }) =>
    Object.keys(mains).length ? mains : undefined
  )
  return {
    ...(lockedWeapons && { lockedWeapons }),
    ...(lockedSets && { lockedSets }),
    ...(lockedMains && { lockedMains }),
  }
}

export interface StandardBuildsRun {
  result: KqmResult
  database: ArtCharDatabase
  teamId: string
  teamOpt: TeamOpt
}

/** Every weapon for `member`, limited banners' too; the others keep to KQM's list without those */
function everyWeaponFor(
  member: CharacterKey,
  keys: readonly CharacterKey[]
): Partial<TeamOptKqm> {
  const others = keys.filter((key) => key !== member)
  return {
    weaponList: KQM_WEAPON_LIST,
    excludedWeapons: [],
    excludedWeaponMembers: Object.fromEntries(
      kqmDefaultExcludedWeapons().map((weapon) => [weapon, others])
    ),
  }
}

/**
 * KQM-standard builds for a team's members, keeping to what is given of each (its weapon, its sets,
 * its main stats). `isQuick`: without every weapon and set ranked, a few percent less sure.
 * `everyWeaponOf`: the member whose weapons are ranked, those of limited banners too.
 */
export async function standardBuilds(
  team: WholeTeam,
  names: AgentNames,
  {
    gender,
    isQuick,
    everyWeaponOf,
    onStep,
    isCancelled,
  }: {
    gender: GenderKey
    isQuick?: boolean
    everyWeaponOf?: CharacterKey
    onStep?: (step: KqmStep) => void
    isCancelled?: () => boolean
  }
): Promise<StandardBuildsRun | undefined> {
  const { database, teamId } = scratchTeam(team, names, { builds: false })
  const saved = database.teams.get(teamId)!.teamOpt!
  const teamOpt: TeamOpt = {
    ...saved,
    kqm: {
      ...saved.kqm!,
      ...locksOf(team),
      ...(everyWeaponOf && everyWeaponFor(everyWeaponOf, keysOf(team))),
      energySource: 'calculator',
    },
  }
  const run = await kqmRunner(database).run({
    teamId,
    gender,
    teamOpt,
    ...(isQuick && { skipRankings: true }),
    ...(onStep && { onStep }),
    ...(isCancelled && { isCancelled }),
    rotation: {
      teamId,
      gender,
      names: rotationNames(team, names),
      teamOpt,
      text: team.rotation,
      opener: team.opener ?? '',
      timing: parseTiming(null),
      frameData: parseFrameData(null),
      database,
    },
  })
  return run?.result && { result: run.result, database, teamId, teamOpt }
}
