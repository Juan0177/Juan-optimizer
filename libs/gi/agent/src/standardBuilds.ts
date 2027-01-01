import type {
  KqmLevel,
  KqmResult,
  KqmStep,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  KQM_LEVEL,
  kqmLevels,
  kqmRunner,
} from '@genshin-optimizer/engine/optimizers/kqm'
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
import type { KqmFigures } from './catalog/types'
import { rounded } from './describe'
import { tabRotation } from './fight'
import { fillSettings } from './fill'
import type { AgentNames } from './names'
import type { AskedTeam, WholeTeam } from './team'
import { filledBuild, isWhole, keysOf, rotationNames } from './team'
import { scratchTeam } from './teamDatabase'

/** What the members' builds keep to: whatever was given of them, and the levels they are made for */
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
  const levels = each(({ level }) => {
    const most = Math.max(...kqmLevels.filter((one) => one <= level))
    return most > KQM_LEVEL
      ? (most as Exclude<KqmLevel, typeof KQM_LEVEL>)
      : undefined
  })
  const isTalent9 = team.members.every(({ talent }) =>
    Object.values(talent).every((level) => level <= 9)
  )
  return {
    ...(lockedWeapons && { lockedWeapons }),
    ...(lockedSets && { lockedSets }),
    ...(lockedMains && { lockedMains }),
    ...(levels && { levels }),
    ...(isTalent9 && { talents: 9 }),
  }
}

export interface StandardBuildsRun {
  result: KqmResult
  database: ArtCharDatabase
  teamId: string
  /** What it was run with, and what the rotation changed of that */
  teamOpt: TeamOpt
}

export interface StandardBuildsOptions {
  gender: GenderKey
  /** Without every weapon and set ranked: a few percent less sure */
  isQuick?: boolean
  /** The member whose weapons are ranked, those of limited banners too */
  everyWeaponOf?: CharacterKey
  /** Who is to have their signature weapon, at this refinement (0: is not to have it) */
  signature?: Partial<Record<CharacterKey, number>>
  onStep?: (step: KqmStep) => void
  isCancelled?: () => boolean
}

/** The rotation's length a run's builds were found with, s */
export const runSeconds = ({ result, teamOpt }: StandardBuildsRun) =>
  result.played?.rotationTime ?? teamOpt.rotationTime ?? 20

export const runDps = (run: StandardBuildsRun) =>
  run.result.after.total / runSeconds(run)

/** What the KQM tab shows for the run, its members in this order */
export function runFigures(
  run: StandardBuildsRun,
  keys: readonly CharacterKey[]
): KqmFigures {
  const { total, members } = run.result.after
  const seconds = runSeconds(run)
  return {
    dps: rounded(runDps(run)),
    rotationSeconds: seconds,
    damagePerRotation: rounded(total),
    members: keys.map((key) => {
      const damage = members[key] ?? 0
      return {
        dps: rounded(damage / seconds),
        damagePerRotation: rounded(damage),
        sharePercent: rounded((100 * damage) / (total || 1), 1),
      }
    }),
  }
}

/** Who can't have the Energy Recharge their Bursts need */
export const shortOfEnergy = ({
  after,
  energyRecharge,
}: Pick<KqmResult, 'after' | 'energyRecharge'>) =>
  (Object.keys(after.members) as CharacterKey[]).filter((key) => {
    const energy = energyRecharge[key]
    return (
      !!after.unmet[key]?.length ||
      (!!energy && energy.value + 1e-6 < energy.minimum)
    )
  })

/** A team in a database of its own, set to get KQM-standard builds that keep to what is given of each */
export function standardTeam(
  team: AskedTeam,
  names: AgentNames,
  {
    everyWeaponOf,
    signature,
  }: Pick<StandardBuildsOptions, 'everyWeaponOf' | 'signature'> = {}
) {
  const { database, teamId } = scratchTeam(team, names, { builds: false })
  const saved = database.teams.get(teamId)!.teamOpt!
  const teamOpt: TeamOpt = {
    ...saved,
    kqm: {
      ...saved.kqm!,
      ...locksOf(team),
      ...fillSettings(team.fill ?? {}, keysOf(team), everyWeaponOf),
      ...(signature && { signature }),
      energySource: 'calculator',
    },
  }
  return { database, teamId, teamOpt }
}

/**
 * KQM-standard builds for a team's members, keeping to what is given of each (its weapon, its sets,
 * its main stats)
 */
export async function standardBuilds(
  team: WholeTeam,
  names: AgentNames,
  { gender, isQuick, onStep, isCancelled, ...choices }: StandardBuildsOptions
): Promise<StandardBuildsRun | undefined> {
  const standard = standardTeam(team, names, choices)
  const { database, teamId, teamOpt } = standard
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
      ...tabRotation(team),
      database,
    },
  })
  return (
    run?.result && { ...standard, result: run.result, teamOpt: run.teamOpt }
  )
}

/** A team with each build that is not whole completed with the KQM-standard one found */
export const withStandardBuilds = <Team extends AskedTeam>(
  team: Team,
  { builds }: Pick<KqmResult, 'builds'>
): Team => ({
  ...team,
  members: team.members.map((member) => {
    const found = builds[member.characterKey]
    return found && !isWhole(member.build)
      ? {
          ...member,
          build: filledBuild(member.build, member.characterKey, found),
        }
      : member
  }),
})

/** For a tool that finds everyone's builds again: a player's own pieces have no part in them */
export const withStandardSubstats = (team: AskedTeam): AskedTeam => ({
  ...team,
  members: team.members.map((member) => {
    const { substats: _, pieces: _own, stats: _totals, ...build } = member.build
    return { ...member, build }
  }),
})
