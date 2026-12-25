import type { IConditionalValues } from '@genshin-optimizer/engine/formulas'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  ICachedWeapon,
  StatFilters,
  TeamOpt,
  TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import { yieldTask } from '@genshin-optimizer/gi/solver'
import type { Data, NumNode, OptNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  prod,
  resetData,
  statFilterToNumNode,
} from '@genshin-optimizer/gi/wr'
import { attackSegments } from './attackSegments'
import type { BuffContext, CharacterOverride, TeamDataOverrides } from './data'
import { excludedKey, statesKey } from './data'
import type { BonusStats, BuffRef } from './members'
import { teamOptMembers } from './members'
import type { RotationVariables, TeamSource } from './teamSources'
import {
  contextSource,
  reactionAttackNode,
  sharedSource,
  snapshotReader,
  withRules,
} from './teamSources'

/** One attack's (or part of one attack's) damage per rotation */
export interface TeamOptTerm {
  characterKey: CharacterKey
  /** Index of the attack in its member's rotation */
  attack: number
  node: OptNode
}

export interface TeamOptConstraint {
  characterKey: CharacterKey
  /** Index of the constraint among the member's enabled ones */
  index: number
  /** Its stat's path in the member's data (as in its Optimize tab's requirements) */
  path: string[]
  value: OptNode
  min: number
}

export interface TeamRotationNodes {
  terms: TeamOptTerm[]
  constraints: TeamOptConstraint[]
}

/**
 * The team's rotation damage, attack by attack, and every member's stat constraints, as nodes.
 * With `dyn`, that member's artifact stats are variables (`dyn` reads, as in the optimizer; a list
 * of members': by `member|stat`) and everything else is folded in; without, every node is a
 * constant: the rotation's damage with the given builds.
 *
 * Each hit is computed with whoever is on the field during it as the active character (the
 * attack's `onField`, else `onField`, else the first member, as in the app), and with the
 * attack's buff states; the constraints with the default member on the field.
 */
export function teamRotationNodes(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  settings: TeamRotationSettings
): TeamRotationNodes | undefined {
  if (teamRotationEngine.shared)
    try {
      return rotationNodes(database, teamId, gender, settings, true)
    } catch (e) {
      // (a formula the shared calculation cannot hold: each context on its own, as before)
      teamRotationEngine.fallbacks++
      teamRotationEngine.lastError = e
    }
  return rotationNodes(database, teamId, gender, settings, false)
}

/**
 * `teamRotationNodes`, in slices of a few milliseconds with the page's other tasks between them (a
 * long rotation's formulas take a few hundred)
 */
export async function teamRotationNodesAsync(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  settings: TeamRotationSettings
): Promise<TeamRotationNodes | undefined> {
  const inSlices = async (shared: boolean) => {
    const steps = rotationNodeSteps(database, teamId, gender, settings, shared)
    let slice = performance.now()
    let step = steps.next()
    while (!step.done) {
      if (performance.now() - slice > 8) {
        await yieldTask()
        slice = performance.now()
      }
      step = steps.next()
    }
    return step.value
  }
  if (teamRotationEngine.shared)
    try {
      return await inSlices(true)
    } catch (e) {
      teamRotationEngine.fallbacks++
      teamRotationEngine.lastError = e
    }
  return inSlices(false)
}

/**
 * How `teamRotationNodes` computes: `shared` (one team calculation for all buff contexts, see
 * `sharedSource`) or one per context; `fallbacks` counts the times the shared one could not be
 * used.
 */
export const teamRotationEngine: {
  shared: boolean
  fallbacks: number
  lastError?: unknown
} = { shared: true, fallbacks: 0 }

export interface TeamRotationSettings {
  dyn?: RotationVariables
  /** Builds of the members (missing: their loadout's) */
  arts: Partial<Record<CharacterKey, ICachedArtifact[] | Data>>
  attacks: TeamOpt['attacks']
  mainStatAssumptionLevel?: number
  /** Constraints per member, as its optimizer stores them */
  statFilters?: Partial<Record<CharacterKey, StatFilters>>
  /** Weapons of the members (missing: their loadout's) */
  weapons?: Partial<Record<CharacterKey, ICachedWeapon>>
  /** Conditionals under the members' own (e.g. a new weapon's passive) */
  extraConditionals?: Partial<Record<CharacterKey, IConditionalValues>>
  /** Who is on the field during the hits, unless an attack says otherwise (default: the first member) */
  onField?: CharacterKey
  /** Extra bonus stats per member (`teamOptBonusStats`) */
  bonusStats?: Partial<Record<CharacterKey, BonusStats>>
  /** The enemy's stats over the team's own */
  enemyOverride?: Partial<Record<string, number>>
  /** Members with another level, ascension or talent levels */
  characters?: Partial<Record<CharacterKey, CharacterOverride>>
  /** Conditionals over the members' own (`TeamDataOverrides.conditionalOverrides`) */
  conditionalOverrides?: TeamDataOverrides['conditionalOverrides']
  /** Whether the members' own build settings count (`TeamDataOverrides.ownBuild`) */
  ownBuild?: boolean
  /** Whether the members' own bonus stats count (`TeamDataOverrides.ownBonusStats`) */
  ownBonusStats?: boolean
  /** Whether the members' own kit switches count (`TeamDataOverrides.ownKit`) */
  ownKit?: boolean
  /** The team's switches instead of its own (`TeamDataOverrides.teamConditional`) */
  teamConditional?: TeamDataOverrides['teamConditional']
  /** The enemy instead of the team's (`TeamDataOverrides.enemy`) */
  enemy?: TeamDataOverrides['enemy']
}

function rotationNodes(
  ...args: Parameters<typeof rotationNodeSteps>
): TeamRotationNodes | undefined {
  const steps = rotationNodeSteps(...args)
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

/** Stops after each part that takes long, for the caller to go on when it has time */
function* rotationNodeSteps(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  {
    dyn,
    arts,
    attacks,
    mainStatAssumptionLevel = 0,
    statFilters = {},
    weapons,
    extraConditionals,
    onField,
    bonusStats,
    characters,
    conditionalOverrides,
    enemyOverride,
    ownBuild,
    ownBonusStats,
    ownKit,
    teamConditional,
    enemy,
  }: TeamRotationSettings,
  shared: boolean
): Generator<void, TeamRotationNodes | undefined, void> {
  const members = teamOptMembers(database, teamId)
  const memberKeys = members.map((m) => m.characterKey)
  const defaultActive =
    onField && memberKeys.includes(onField) ? onField : memberKeys[0]
  if (!defaultActive) return undefined
  const variable = typeof dyn === 'string' ? [dyn] : (dyn ?? [])
  if (variable.some((key) => !memberKeys.includes(key))) return undefined

  type Item = {
    characterKey: CharacterKey
    attack: number
    hits: number
    def: TeamOptAttack
  }
  type BuffState = BuffRef & { value: string }
  // The hits of every attack, grouped by the buffs they get (one team calculation per group),
  // then by who is on the field (buffs for the active character go to them)
  const groups = new Map<
    string,
    {
      excluded: readonly BuffRef[]
      states: BuffState[]
      byActive: Map<CharacterKey, Item[]>
    }
  >()
  // (an attack's states are the same in each of its segments: their half of the key once)
  const statesKeys = new Map<readonly BuffState[], string>()
  const keyOf = (
    excluded: readonly BuffRef[],
    states: readonly BuffState[]
  ) => {
    let half = statesKeys.get(states)
    if (half === undefined) {
      half = statesKey(states)
      statesKeys.set(states, half)
    }
    return `${excludedKey(excluded)}#${half}`
  }
  const groupFor = (excluded: readonly BuffRef[], states: BuffState[]) => {
    const key = keyOf(excluded, states)
    let group = groups.get(key)
    if (!group) {
      group = { excluded, states, byActive: new Map() }
      groups.set(key, group)
    }
    return group
  }
  // the members' constraints are computed in the base group, with the default member on the field
  const base = groupFor([], [])
  base.byActive.set(defaultActive, [])
  for (const { characterKey } of members)
    (attacks[characterKey] ?? []).forEach((def, attack) => {
      const active =
        def.onField && memberKeys.includes(def.onField)
          ? def.onField
          : defaultActive
      for (const { hits, excluded } of attackSegments(def)) {
        const { byActive } = groupFor(excluded, def.states ?? [])
        const items = byActive.get(active) ?? []
        byActive.set(active, items)
        items.push({ characterKey, attack, hits, def })
      }
    })

  const overrides: TeamDataOverrides = {
    arts: {
      ...arts,
      ...Object.fromEntries(variable.map((key) => [key, []])),
    },
    mainStatAssumptionLevel,
    weapons,
    extraConditionals: withRules(
      database,
      teamId,
      attacks,
      ownBuild,
      extraConditionals
    ),
    bonusStats,
    characters,
    conditionalOverrides,
    enemyOverride,
    ownBuild,
    ownBonusStats,
    ownKit,
    teamConditional,
    enemy,
  }
  let source: TeamSource | undefined
  if (shared) {
    // every buff context the rotation is computed in: the groups', and the ones its attacks
    // captured (snapshots, reaction contributors)
    const contexts = new Map<string, BuffContext>()
    const want = (context: BuffContext) =>
      contexts.set(keyOf(context.excluded, context.states), context)
    for (const [key, { excluded, states }] of groups)
      contexts.set(key, { excluded, states })
    for (const { characterKey } of members)
      for (const def of attacks[characterKey] ?? []) {
        for (const states of Object.values(def.reactionContributorStates ?? {}))
          if (states) want({ excluded: [], states })
        if (def.statSnapshots?.length) {
          want({ excluded: [], states: def.states ?? [] })
          for (const { states } of def.statSnapshots)
            want({ excluded: [], states })
        }
      }
    source = sharedSource(
      database,
      teamId,
      gender,
      overrides,
      dyn,
      contexts,
      (context) => keyOf(context.excluded, context.states)
    )
    yield
  }
  source ??= contextSource(database, teamId, gender, overrides, dyn)
  let snapshotFor: ReturnType<typeof snapshotReader> | undefined =
    snapshotReader(source)
  const terms: TeamOptTerm[] = []
  const constraints: TeamOptConstraint[] = []
  for (const group of groups.values()) {
    for (const [active, items] of group.byActive) {
      const withConstraints = group === base && active === defaultActive
      if (!items.length && !withConstraints) continue
      const view = source.group(group, active)
      if (!view) continue
      const uiData = view.team
      if (variable.some((key) => !uiData[key]?.target.data[0])) return undefined
      // Every member's hits and requirements are folded together, each in its own data: the
      // teammates' parts they share (buffs, auras) are folded once, not once per member
      const batch: { node: NumNode; add: (node: OptNode) => void }[] = []
      for (const { characterKey, teamChar } of members) {
        const workerData = uiData[characterKey]?.target.data[0]
        if (!workerData) continue
        items.forEach((item) => {
          if (item.characterKey !== characterKey) return
          const { hits, def, attack } = item
          batch.push({
            node: resetData(
              prod(
                constant(hits),
                reactionAttackNode(
                  view,
                  characterKey,
                  def,
                  teamChar.hitMode,
                  snapshotFor!,
                  source!,
                  undefined,
                  active
                ) ?? constant(0)
              ) as NumNode,
              workerData
            ),
            add: (node) => terms.push({ characterKey, attack, node }),
          })
        })
        if (!withConstraints) continue
        const filters = statFilterToNumNode(
          workerData,
          statFilters[characterKey] ?? {}
        )
        filters.forEach(({ value, path, minimum }, index) =>
          batch.push({
            node: resetData(value, workerData),
            add: (node) =>
              constraints.push({
                characterKey,
                index,
                path,
                value: node,
                min: minimum,
              }),
          })
        )
      }
      if (batch.length)
        view
          .fold(
            batch.map((b) => b.node),
            {}
          )
          .forEach((node, i) => batch[i].add(node as OptNode))
      yield
    }
  }
  const finish = source.finish
  // Release `sharedSource` and its folder caches before `optimizeFolded` allocates the final graph.
  source = undefined
  snapshotFor = undefined
  groups.clear()
  if (finish) {
    const all = finish([
      ...terms.map((t) => t.node),
      ...constraints.map((c) => c.value),
    ])
    terms.forEach((t, i) => {
      t.node = all[i]
    })
    constraints.forEach((c, i) => {
      c.value = all[terms.length + i]
    })
  }
  return { terms, constraints }
}

/** The value of constant nodes (what `teamRotationNodes` returns without `dyn`) */
export const constValue = (node: OptNode) =>
  node.operation === 'const' ? (node.value as number) : Number.NaN

/**
 * One hit's damage of each run of an attack's hits `rotationDamage` has worked out, kept for one
 * team and one set of builds (its settings but the attacks): another set needs another cache
 */
export type RotationDamageCache = Map<string, number>

/**
 * The rotation's damage with the given builds, as `evaluateTeamNodes` totals `teamRotationNodes`,
 * with each run of an attack's hits worked out once per cache: a rotation search plays thousands
 * of rotations with the same builds, and their attacks are mostly the same ones
 */
export function rotationDamage(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  settings: TeamRotationSettings,
  cache: RotationDamageCache
):
  | {
      total: number
      members: Partial<Record<CharacterKey, number>>
      /** Each member's damage by talent (its attacks' first path key: normal, skill, burst…) */
      talents: Partial<Record<CharacterKey, Record<string, number>>>
      /** Each member's damage by attack, in the order of its attacks */
      attacks: Partial<Record<CharacterKey, number[]>>
    }
  | undefined {
  const memberKeys = teamOptMembers(database, teamId).map((m) => m.characterKey)
  const defaultActive =
    settings.onField && memberKeys.includes(settings.onField)
      ? settings.onField
      : memberKeys[0]
  if (!defaultActive) return undefined
  const runs: {
    characterKey: CharacterKey
    attack: number
    talent: string
    key: string
    hits: number
  }[] = []
  const missing = new Map<
    string,
    { characterKey: CharacterKey; attack: TeamOptAttack }
  >()
  for (const characterKey of memberKeys)
    for (const [attack, def] of (
      settings.attacks[characterKey] ?? []
    ).entries()) {
      const active =
        def.onField && memberKeys.includes(def.onField)
          ? def.onField
          : defaultActive
      // (the hits and limits only split the attack into runs, each its own buffs off)
      const { hits: _hits, limits: _limits, description: _d, ...rest } = def
      const attackKey = JSON.stringify([characterKey, active, rest])
      for (const { hits, excluded } of attackSegments(def)) {
        const key = `${attackKey}|${JSON.stringify(excluded)}`
        runs.push({ characterKey, attack, talent: def.path[0], key, hits })
        if (!cache.has(key) && !missing.has(key))
          missing.set(key, {
            characterKey,
            attack: {
              ...def,
              hits: 1,
              limits: excluded.map(({ owner, path }) => ({
                owner,
                path: [...path],
                hits: 0,
              })),
            },
          })
      }
    }
  if (missing.size) {
    const attacks: TeamOpt['attacks'] = {}
    const keys: Partial<Record<CharacterKey, string[]>> = {}
    for (const [key, { characterKey, attack }] of missing) {
      ;(attacks[characterKey] ??= []).push(attack)
      ;(keys[characterKey] ??= []).push(key)
    }
    const nodes = teamRotationNodes(database, teamId, gender, {
      ...settings,
      attacks,
      statFilters: {},
    })
    if (!nodes) return undefined
    for (const key of missing.keys()) cache.set(key, 0)
    for (const { characterKey, attack, node } of nodes.terms) {
      const key = keys[characterKey]![attack]
      cache.set(key, cache.get(key)! + (constValue(node) || 0))
    }
  }
  const members: Partial<Record<CharacterKey, number>> = {}
  const talents: Partial<Record<CharacterKey, Record<string, number>>> = {}
  const attacks: Partial<Record<CharacterKey, number[]>> = {}
  let total = 0
  for (const { characterKey, attack, talent, key, hits } of runs) {
    const damage = hits * cache.get(key)!
    total += damage
    members[characterKey] = (members[characterKey] ?? 0) + damage
    const own = (talents[characterKey] ??= {})
    own[talent] = (own[talent] ?? 0) + damage
    const byAttack = (attacks[characterKey] ??= [])
    byAttack[attack] = (byAttack[attack] ?? 0) + damage
  }
  return { total, members, talents, attacks }
}
