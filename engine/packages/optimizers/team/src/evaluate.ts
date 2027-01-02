import type { IConditionalValues } from '@genshin-optimizer/engine/formulas'
import type {
  BonusStats,
  CharacterOverride,
  TeamDataOverrides,
} from '@genshin-optimizer/engine/team'
import {
  constValue,
  sharedParts,
  teamOptMembers,
  teamRotationNodes,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import { artMaxLevel } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  ICachedWeapon,
  StatFilters,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { graphValues, kqmFormulaIR } from '@genshin-optimizer/gi/solver'
import { getMainStatValue } from '@genshin-optimizer/gi/util'
import type { Data, OptNode } from '@genshin-optimizer/gi/wr'
import type { SharedDamage, TeamOptEvaluation } from './solveTypes'

type ArtValues = Readonly<Record<string, number>>
/** The stats read so far, by the level main stats count at (a stored artifact never changes) */
const artValues = new Map<number, WeakMap<ICachedArtifact, ArtValues>>()

/** An artifact's stats as the solver sees them (see `compactArtifacts`) */
export function teamOptArtValues(
  art: ICachedArtifact,
  mainStatAssumptionLevel: number
): ArtValues {
  let known = artValues.get(mainStatAssumptionLevel)
  if (!known) artValues.set(mainStatAssumptionLevel, (known = new WeakMap()))
  let values = known.get(art)
  if (!values)
    known.set(art, (values = readArtValues(art, mainStatAssumptionLevel)))
  return values
}
function readArtValues(
  art: ICachedArtifact,
  mainStatAssumptionLevel: number
): ArtValues {
  const values: Record<string, number> = {
    [art.setKey]: 1,
    [art.mainStatKey]: getMainStatValue(
      art.mainStatKey,
      art.rarity,
      Math.max(
        Math.min(mainStatAssumptionLevel, artMaxLevel[art.rarity]),
        art.level
      )
    ),
  }
  for (const { key, accurateValue } of art.substats)
    if (key)
      values[key] = key.endsWith('_') ? accurateValue / 100 : accurateValue
  return values
}

/** Formulas of a build's stats, for a build now and then: walked, not compiled */
export function nodesEvaluator(
  nodes: OptNode[],
  mainStatAssumptionLevel: number
): (arts: readonly (ICachedArtifact | undefined)[]) => Float64Array {
  const graph = kqmFormulaIR(nodes)
  const valuesAt = graphValues(graph)
  const places = new Map(graph.columns.map((stat, i) => [stat, i]))
  return (arts) => {
    const stats = new Float64Array(places.size)
    for (const art of arts) {
      if (!art) continue
      const values = teamOptArtValues(art, mainStatAssumptionLevel)
      for (const stat in values) {
        const place = places.get(stat)
        if (place !== undefined) stats[place] += values[stat]
      }
    }
    return valuesAt(stats)
  }
}

export const evaluateNodes = (
  nodes: OptNode[],
  arts: readonly ICachedArtifact[],
  mainStatAssumptionLevel: number
) => nodesEvaluator(nodes, mainStatAssumptionLevel)(arts)

/** The rotation's damage with the given builds (missing members: their loadout's build) */
export function evaluateTeamRotation(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  {
    arts,
    attacks,
    mainStatAssumptionLevel = 0,
    statFilters = {},
    weapons,
    extraConditionals,
    onField,
    bonusStats,
    ownBonusStats,
    characters,
    conditionalOverrides,
    teamConditional,
    enemyOverride,
  }: {
    /** Builds of the members: real artifacts or data (missing: their loadout's) */
    arts: Partial<Record<CharacterKey, ICachedArtifact[] | Data>>
    attacks: TeamOpt['attacks']
    mainStatAssumptionLevel?: number
    statFilters?: Partial<Record<CharacterKey, StatFilters>>
    weapons?: Partial<Record<CharacterKey, ICachedWeapon>>
    extraConditionals?: Partial<Record<CharacterKey, IConditionalValues>>
    /** Who is on the field, unless an attack says otherwise (default: the first member) */
    onField?: CharacterKey
    /** Extra bonus stats per member (`teamOptBonusStats`) */
    bonusStats?: Partial<Record<CharacterKey, BonusStats>>
    /** Whether the members' own bonus stats count (`teamOptExtraBuffs`) */
    ownBonusStats?: boolean
    /** Members with another level, ascension or talent levels */
    characters?: Partial<Record<CharacterKey, CharacterOverride>>
    /** Conditionals over the members' own (`TeamDataOverrides.conditionalOverrides`) */
    conditionalOverrides?: Partial<
      Record<CharacterKey, Record<string, Record<string, string>>>
    >
    /** The team's switches instead of its own (`TeamDataOverrides.teamConditional`) */
    teamConditional?: TeamDataOverrides['teamConditional']
    /** The enemy's stats over the team's own (another RES, as a boss's fight changes it) */
    enemyOverride?: Partial<Record<string, number>>
  }
): TeamOptEvaluation | undefined {
  const nodes = teamRotationNodes(database, teamId, gender, {
    conditionalOverrides,
    teamConditional,
    arts,
    attacks,
    mainStatAssumptionLevel,
    statFilters,
    weapons,
    extraConditionals,
    onField,
    bonusStats,
    ownBonusStats,
    characters,
    enemyOverride,
  })
  if (!nodes) return undefined
  return evaluateTeamNodes(database, teamId, attacks, nodes)
}

/**
 * `evaluateTeamRotation` from the team's formulas already built (`teamRotationNodes`): constants,
 * or with `amountOf` each
 */
export function evaluateTeamNodes(
  database: ArtCharDatabase,
  teamId: string,
  attacks: TeamOpt['attacks'],
  nodes: NonNullable<ReturnType<typeof teamRotationNodes>>,
  amountOf: (node: OptNode) => number = constValue
): TeamOptEvaluation {
  const result: TeamOptEvaluation = {
    total: 0,
    members: {},
    attacks: {},
    unmet: {},
  }
  for (const { characterKey } of teamOptMembers(database, teamId)) {
    result.members[characterKey] = 0
    result.attacks[characterKey] = (attacks[characterKey] ?? []).map(() => 0)
  }
  const credit = (
    to: Partial<Record<CharacterKey, number>>,
    key: CharacterKey,
    value: number
  ) => {
    to[key] = (to[key] ?? 0) + value
  }
  for (const { characterKey, attack, node, shared } of nodes.terms) {
    const value = amountOf(node) || 0
    result.total += value
    const perAttack = (result.attacks[characterKey] ??= [])
    perAttack[attack] = (perAttack[attack] ?? 0) + value
    const parts = sharedParts(
      (shared?.contributions ?? []).map(({ base, crit, chance }) => ({
        base: amountOf(base),
        crit: amountOf(crit),
        chance: amountOf(chance),
      }))
    )
    const whole = parts.reduce((all, part) => all + part, 0)
    if (!(whole > 0)) {
      credit(result.members, characterKey, value)
      continue
    }
    const byAttack = ((result.shared ??= {})[characterKey] ??= {})
    byAttack[attack] ??= {}
    shared!.contributions.forEach(({ characterKey: from }, i) => {
      const part = (value * parts[i]) / whole
      credit(result.members, from, part)
      credit(byAttack[attack], from, part)
    })
  }
  for (const { characterKey, index, path, value, min } of nodes.constraints) {
    const reached = amountOf(value)
    if (reached >= min) continue
    ;(result.unmet[characterKey] ??= []).push(index)
    ;((result.shortfalls ??= {})[characterKey] ??= []).push({
      path,
      value: reached,
      min,
    })
  }
  return result
}

/** What the attacks that `key` triggers deal, a shared reaction's whole damage among them */
export const triggeredDamage = (
  { attacks }: Pick<TeamOptEvaluation, 'attacks'>,
  key: CharacterKey
) => (attacks[key] ?? []).reduce((all, damage) => all + damage, 0)

/**
 * What makes up `key`'s damage (`TeamOptEvaluation.members`): its own attacks, and its part of every
 * shared reaction it contributes to (`trigger`, `attack`: whose attack it is, and which)
 */
export function damageParts(
  { attacks, shared }: Pick<TeamOptEvaluation, 'attacks' | 'shared'>,
  key: CharacterKey
): { trigger: CharacterKey; attack: number; damage: number }[] {
  return (Object.entries(attacks) as [CharacterKey, number[]][]).flatMap(
    ([trigger, damages]) =>
      damages.flatMap((damage, attack) => {
        const by = shared?.[trigger]?.[attack]
        if (by ? by[key] === undefined : trigger !== key) return []
        return [{ trigger, attack, damage: by ? by[key]! : damage }]
      })
  )
}

/** Whether several members share a reaction of these attacks */
export const sharesReactions = (attacks: TeamOpt['attacks']) =>
  Object.values(attacks).some((list) =>
    list?.some((attack) => attack.reactionContributors?.length)
  )

/** `evaluation` with the shared reactions' damage by contributor as `own` has it, of the same team */
export function withShares(
  evaluation: TeamOptEvaluation,
  own: TeamOptEvaluation | undefined
): TeamOptEvaluation {
  if (!own?.shared || !(own.total > 0)) return evaluation
  const { members, shared } = scaled(own, evaluation.total / own.total)
  return { ...evaluation, members, shared }
}

/** An evaluation's damage times `scale` (its requirements as they are) */
export function scaled(
  evaluation: TeamOptEvaluation,
  scale: number
): TeamOptEvaluation {
  const times = <K extends string>(byKey: Partial<Record<K, number>>) =>
    Object.fromEntries(
      Object.entries(byKey).map(([k, v]) => [k, (v as number) * scale])
    ) as Partial<Record<K, number>>
  return {
    ...evaluation,
    total: evaluation.total * scale,
    members: times(evaluation.members),
    attacks: Object.fromEntries(
      Object.entries(evaluation.attacks).map(([k, list]) => [
        k,
        (list as number[] | undefined)?.map((v) => v * scale),
      ])
    ),
    ...(evaluation.shared && {
      shared: Object.fromEntries(
        Object.entries(evaluation.shared).map(([k, byAttack]) => [
          k,
          Object.fromEntries(
            Object.entries(byAttack).map(([i, by]) => [i, times(by)])
          ),
        ])
      ) as SharedDamage,
    }),
  }
}
