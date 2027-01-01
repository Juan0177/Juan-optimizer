import { objKeyMap } from '@genshin-optimizer/common/util'
import type {
  RunAttackState,
  TeamOptMember,
  TeamRotationSettings,
} from '@genshin-optimizer/engine/team'
import {
  hasTeamAttacks,
  memberPage,
  pagesRotation,
  sharedPartNode,
  sheetStatesByHand,
  teamOptCurrentWeapons,
  teamOptExtraBuffs,
  teamOptMembers,
  teamRotationNodes,
  teamStatFilters,
  withAttackStates,
  withStatesByHand,
} from '@genshin-optimizer/engine/team'
import type {
  ArtifactRarity,
  ArtifactSetKey,
  CharacterKey,
  GenderKey,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allSubstatKeys,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  BuildTc,
  ICachedArtifact,
  ICachedWeapon,
  TeamOpt,
  TeamOptAttack,
  TeamOptBuffState,
} from '@genshin-optimizer/gi/db'
import {
  initTeamOpt,
  teamRotationScope,
  wornSlots,
} from '@genshin-optimizer/gi/db'
import { getMainStatValue } from '@genshin-optimizer/gi/util'
import type { Data, OptNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  forEachNodes,
  optimize,
  precompute,
  prod,
  sum,
} from '@genshin-optimizer/gi/wr'
import type { evaluateTeamRotation } from './evaluate'

/**
 * Team optimize's rotation as its page evaluates it: the members' current builds, the team's
 * energy weapons lowering the members' Energy Recharge requirements. Their artifacts count at
 * their own levels: only a run's builds are counted as leveled (`TeamOpt.assumeMaxMain`)
 */
export function teamOptCurrentSettings(
  database: ArtCharDatabase,
  teamId: string,
  teamOpt: TeamOpt,
  /** States every attack gets, as a run sets them (Wolf's Gravestone's uptime) */
  attackStates?: readonly RunAttackState[],
  /** Weapons of the members (missing: their own) */
  weapons?: Partial<Record<CharacterKey, ICachedWeapon>>
): Parameters<typeof evaluateTeamRotation>[3] {
  const members = teamOptMembers(database, teamId)
  return {
    arts: {},
    ...(weapons && { weapons }),
    attacks: withAttackStates(teamOpt.attacks, attackStates),
    statFilters: teamStatFilters(
      Object.fromEntries(
        members.map((m) => [
          m.characterKey,
          database.optConfigs.get(m.teamChar.optConfigId)?.statFilters ?? {},
        ])
      ),
      { ...teamOptCurrentWeapons(database, members), ...weapons },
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
  /** The member's own damage per rotation (`TeamOptEvaluation.members`), likewise */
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
  teamOpt: TeamOpt,
  attackStates?: readonly RunAttackState[],
  /** Over the team's own */
  overrides: Partial<TeamRotationSettings> = {}
): MemberRotationTarget | undefined {
  const nodes = teamRotationNodes(database, teamId, gender, {
    ...teamOptCurrentSettings(
      database,
      teamId,
      teamOpt,
      attackStates,
      overrides.weapons
    ),
    ...overrides,
    dyn: characterKey,
    shares: true,
  })
  if (!nodes) return undefined
  const total = (damage: OptNode[]) =>
    damage.length ? sum(...damage) : constant(0)
  const ownDamage = nodes.terms.flatMap(
    ({ characterKey: from, node, shared }) =>
      shared
        ? [
            prod(
              shared.hits,
              sharedPartNode(shared.contributions, characterKey)
            ),
          ]
        : from === characterKey
          ? [node]
          : []
  )
  const own = nodes.constraints.filter((c) => c.characterKey === characterKey)
  const [team, member, ...values] = optimize(
    [
      total(nodes.terms.map((t) => t.node)),
      total(ownDamage),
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

/** A member's gear without its substats: what decides which of them do something */
export interface BareGear {
  weapon?: ICachedWeapon
  sets: Partial<Record<ArtifactSetKey, number>>
  /** Its pieces' main stats */
  mains: readonly {
    key: MainStatKey
    rarity: ArtifactRarity
    level: number
  }[]
}

/** The substats that count for a member */
export interface MemberSubstats {
  keys: SubstatKey[]
  /** The most of a stat that does something, where only a requirement needs it (0.22: 22% ER) */
  limits: Partial<Record<SubstatKey, number>>
  /**
   * What for: the team's damage in its rotation, or in the one assumed for it (`assumeRotation`);
   * its own optimization target where that has nothing to count
   */
  by: 'team' | 'assumed' | 'target'
}

/**
 * The substats that do something for `characterKey` with `gear` (its own when absent): those the
 * team's damage reads, and those a requirement needs that the main stats do not meet alone. Its own
 * optimization target counts only for a team without a rotation (its own, or one assumed for it), or
 * where none of its substats change the team's damage. None without either.
 */
export function memberSubstats(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  characterKey: CharacterKey,
  gear?: BareGear
): MemberSubstats | undefined {
  const member = teamOptMembers(database, teamId).find(
    (m) => m.characterKey === characterKey
  )
  if (!member) return undefined
  const worn = gear ?? memberBareGear(database, member)
  const forTeam = substatsFor(database, teamId, gender, member, worn)
  const own = database.optConfigs.get(
    member.teamChar.optConfigId
  )?.optimizationTarget
  if (forTeam?.inDamage || !own || teamRotationScope(own))
    return forTeam?.substats
  const forTarget = substatsFor(database, teamId, gender, member, worn, own)
  return (forTarget?.inDamage ? forTarget : (forTeam ?? forTarget))?.substats
}

/**
 * `memberSubstats` for the team's damage, or for `own`, a target of the member's page; and whether
 * the damage reads any of them
 */
function substatsFor(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  member: TeamOptMember,
  { weapon, sets, mains }: BareGear,
  own?: string[]
): { substats: MemberSubstats; inDamage: boolean } | undefined {
  const { characterKey } = member
  const saved = database.teams.get(teamId)
  const teamOpt = {
    ...(saved?.teamOpt ?? initTeamOpt()),
    ...pagesRotation(database, teamId),
  }
  if (!own && !hasTeamAttacks(teamOpt)) return undefined
  const weapons = weapon && { [characterKey]: weapon }
  const target = own
    ? ownTarget(database, teamId, gender, member, own, teamOpt, weapons)
    : memberRotationTarget(
        database,
        teamId,
        gender,
        characterKey,
        teamOpt,
        undefined,
        { weapons }
      )
  if (!target) return undefined
  // (the formulas have every set's effect, for a search among all of them)
  const setCounts = objKeyMap(allArtifactSetKeys, (key) =>
    constant(sets[key] ?? 0)
  )
  const [damage, ...values] = optimize(
    [
      own ? target.member : target.team,
      ...target.constraints.map((c) => c.value),
    ],
    { dyn: setCounts } as Data,
    ({ path: [, key] }) => key in setCounts
  )
  const mainStats: Record<string, number> = {}
  for (const { key, rarity, level } of mains)
    mainStats[key] =
      (mainStats[key] ?? 0) + getMainStatValue(key, rarity, level)
  const inDamage = substatsRead(damage)
  const keys = new Set(inDamage)
  const most = new Map<SubstatKey, number>()
  const reached = values.length
    ? precompute(values, {}, ({ path }) => path[1], 1)
    : undefined
  const withMains = [...(reached?.([{ values: mainStats }]) ?? [])]
  values.forEach((value, i) => {
    const missing = target.constraints[i].min - withMains[i]
    if (missing < 1e-9) return
    const needed = substatsRead(value)
    for (const key of needed) {
      if (inDamage.includes(key)) continue
      // (it alone meets the requirement: no more of it does anything)
      const each =
        needed.length === 1
          ? reached!([
              { values: { ...mainStats, [key]: (mainStats[key] ?? 0) + 1 } },
            ])[i] - withMains[i]
          : 0
      most.set(
        key,
        Math.max(
          most.get(key) ?? 0,
          each > 0 ? missing / each : Number.POSITIVE_INFINITY
        )
      )
      keys.add(key)
    }
  })
  return {
    substats: {
      keys: allSubstatKeys.filter((key) => keys.has(key)),
      limits: Object.fromEntries(
        [...most].filter(([, max]) => Number.isFinite(max))
      ),
      by: own ? 'target' : hasTeamAttacks(saved?.teamOpt) ? 'team' : 'assumed',
    },
    inDamage: !!inDamage.length,
  }
}

/**
 * A member's own optimization target as its page counts it: the target's hits (a custom one's
 * parts, each as often as it weighs), with the buffs the page has on, or as `byHand` sets them
 */
function ownTargetSettings(
  database: ArtCharDatabase,
  teamId: string,
  { characterKey, teamChar }: TeamOptMember,
  path: readonly string[],
  byHand: readonly TeamOptBuffState[] = []
) {
  const { hitMode, reaction, infusionAura, customMultiTargets } = teamChar
  const hits: TeamOptAttack[] =
    path[0] === 'custom'
      ? (customMultiTargets[+path[1]]?.targets ?? []).map(
          ({ weight, ...target }) => ({ ...target, hits: weight })
        )
      : [
          {
            path: [...path],
            hits: 1,
            hitMode,
            reaction,
            infusionAura: infusionAura || undefined,
          },
        ]
  const page = memberPage(database, teamId, characterKey, byHand)
  const conditionals: Record<string, Record<string, Record<string, string>>> = {
    ...(page?.conditionals as object),
  }
  // (off is said: a rule or a member's own switch can have it on)
  for (const { owner, path, value } of sheetStatesByHand(
    byHand,
    teamOptMembers(database, teamId)
  )) {
    const [item, cond] = path
    const own = conditionals[owner]
    if (value || owner === 'team' || own?.[item]?.[cond]) continue
    conditionals[owner] = { ...own, [item]: { ...own?.[item], [cond]: '' } }
  }
  return {
    attacks: { [characterKey]: hits },
    onField: page?.onField ?? characterKey,
    conditionalOverrides:
      conditionals as TeamRotationSettings['conditionalOverrides'],
    teamConditional: page?.teamConditional,
  }
}

function ownTarget(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  member: TeamOptMember,
  path: string[],
  teamOpt: TeamOpt,
  weapons: TeamRotationSettings['weapons']
) {
  const { attacks, ...settings } = ownTargetSettings(
    database,
    teamId,
    member,
    path
  )
  return memberRotationTarget(
    database,
    teamId,
    gender,
    member.characterKey,
    { ...teamOpt, attacks },
    undefined,
    { weapons, ...settings }
  )
}

/**
 * What tells how much `characterKey`'s optimization target deals with `byHand` set for it:
 * `rotation` (as the team's damage is evaluated) for a target of the rotation's, else the target's
 * own hits. Undefined without a target, or without a rotation for one of its targets
 */
export function memberTargetSettings(
  database: ArtCharDatabase,
  teamId: string,
  characterKey: CharacterKey,
  byHand: readonly TeamOptBuffState[],
  rotation: ReturnType<typeof teamOptCurrentSettings> | undefined
):
  | (ReturnType<typeof teamOptCurrentSettings> &
      Pick<TeamRotationSettings, 'teamConditional'>)
  | undefined {
  const members = teamOptMembers(database, teamId)
  const member = members.find((m) => m.characterKey === characterKey)
  const path =
    member &&
    database.optConfigs.get(member.teamChar.optConfigId)?.optimizationTarget
  if (!path) return undefined
  if (teamRotationScope(path))
    return (
      rotation && {
        ...rotation,
        attacks: withStatesByHand(rotation.attacks, byHand, members),
      }
    )
  const { attacks, ...settings } = ownTargetSettings(
    database,
    teamId,
    member,
    path,
    byHand
  )
  const teamOpt = database.teams.get(teamId)?.teamOpt ?? initTeamOpt()
  return {
    ...teamOptCurrentSettings(database, teamId, { ...teamOpt, attacks }),
    ...settings,
  }
}

/** The substats `node` reads (`dyn`) */
function substatsRead(node: OptNode) {
  const read = new Set<string>()
  forEachNodes([node], (n) => n.operation === 'read' && read.add(n.path[1]))
  return allSubstatKeys.filter((key) => read.has(key))
}

/** The gear a member has now, without its substats */
export function memberBareGear(
  database: ArtCharDatabase,
  { isTc, loadoutDatum, artifactIds, weaponId }: TeamOptMember
): BareGear {
  const tc = isTc ? database.buildTcs.get(loadoutDatum.buildTcId) : undefined
  return tc
    ? tcBareGear(tc)
    : bareGear(
        Object.values(artifactIds).map((id) => database.arts.get(id)),
        database.weapons.get(weaponId)
      )
}

/** A theorycraft build as gear without its substats */
export const tcBareGear = ({
  weapon,
  artifact: { sets, slots },
}: BuildTc): BareGear => ({
  weapon: { id: '', location: '', lock: false, ...weapon },
  sets,
  mains: wornSlots(slots).map(({ statKey, rarity, level }) => ({
    key: statKey,
    rarity,
    level,
  })),
})

/** Artifacts and a weapon as gear without its substats */
export function bareGear(
  arts: readonly (ICachedArtifact | undefined)[],
  weapon: ICachedWeapon | undefined
): BareGear {
  const sets: BareGear['sets'] = {}
  const mains = arts.flatMap((art) => {
    if (!art) return []
    const { setKey, mainStatKey, rarity, level } = art
    sets[setKey] = (sets[setKey] ?? 0) + 1
    return [{ key: mainStatKey, rarity, level }]
  })
  return { weapon, sets, mains }
}
