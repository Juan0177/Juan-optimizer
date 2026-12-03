import { objPathValue } from '@genshin-optimizer/common/util'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOpt,
  TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import type { Data, NumNode, OptNode } from '@genshin-optimizer/gi/wr'
import {
  assignReads,
  constant,
  constantFolder,
  data,
  dynamicData,
  greaterEq,
  input,
  max,
  mergeData,
  min,
  none,
  optimize,
  optimizeFolded,
  percent,
  prod,
  sum,
} from '@genshin-optimizer/gi/wr'
import type { BuffContext, TeamDataOverrides } from './data'
import { buffContextKey, getTeamDataSelect, getTeamDataWith } from './data'
import { teamRuleConditionals } from './ruleConditionals'

type Team = ReturnType<typeof uiDataForTeam>

/** Artifact variables stay in a folded formula; everything else is folded in */
const shouldFold = ({ path: [p] }: { path: readonly string[] }) => p !== 'dyn'

/** Attack nodes made once per attack and display (so the same node is folded once) */
type AttackNodes = WeakMap<object, Map<string, NumNode | undefined>>

/** A team calculation in one buff context */
interface TeamView {
  team: Team
  /**
   * `nodes`, read in `data` (a member's data in `team`; `{}` for nodes that carry their own),
   * folded for this context: only the artifact variables stay
   */
  fold: (nodes: NumNode[], data: Data) => NumNode[]
  nodes?: AttackNodes
}

/** Where a rotation's team calculations come from */
export interface TeamSource {
  /** A group of hits' team: its buffs off and in their states, `active` on the field */
  group: (context: BuffContext, active: CharacterKey) => TeamView | undefined
  /** A captured context's team: its states, nothing off */
  captured: (
    states: BuffContext['states'],
    active: CharacterKey
  ) => TeamView | undefined
  /** The rotation's formulas, once all are folded (absent: each fold's are final) */
  finish?: (nodes: OptNode[]) => OptNode[]
}

/** The optimized member's artifact stats become variables, also in the buffs it gives */
function withDynamic(team: Team, dyn: CharacterKey | undefined): Team {
  const own = dyn && team[dyn]?.target.data[0]
  if (own) Object.assign(own, mergeData([own, dynamicData]))
  return team
}

/** A team calculated elsewhere, as a view (folded on its own) */
export const viewOf = (team: Team): TeamView => ({
  team,
  fold: (nodes, data) => optimize(nodes, data, shouldFold) as NumNode[],
})

/**
 * The weapon and set effects nobody set, by rule (`teamRuleConditionals`), under `extra`, for the
 * members' own builds (a calculation that ignores them, KQM's, brings its own)
 */
export function withRules(
  database: ArtCharDatabase,
  teamId: string,
  attacks: TeamOpt['attacks'],
  ownBuild: boolean | undefined,
  extra: TeamDataOverrides['extraConditionals']
): TeamDataOverrides['extraConditionals'] {
  if (ownBuild === false) return extra
  const rules = teamRuleConditionals(database, teamId, attacks)
  if (!extra) return rules
  const merged: NonNullable<TeamDataOverrides['extraConditionals']> = {
    ...rules,
  }
  for (const [ck, values] of Object.entries(extra)) {
    const out: Record<string, unknown> = {
      ...(merged[ck as CharacterKey] ?? {}),
    }
    for (const [item, conds] of Object.entries(values ?? {}))
      out[item] = { ...(out[item] as object), ...(conds as object) }
    merged[ck as CharacterKey] = out as never
  }
  return merged
}

/** One team calculation per buff context (each folded on its own) */
export function contextSource(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  overrides: TeamDataOverrides,
  dyn?: CharacterKey
): TeamSource {
  const view = (team: Team | undefined): TeamView | undefined =>
    team && {
      team: withDynamic(team, dyn),
      fold: (nodes, data) => optimize(nodes, data, shouldFold) as NumNode[],
    }
  const teams = new Map<string, ReturnType<typeof getTeamDataWith>>()
  const groups = new Map<string, TeamView | undefined>()
  const captured = new Map<string, TeamView | undefined>()
  return {
    group(context, active) {
      const key = buffContextKey(context)
      if (!teams.has(key))
        teams.set(
          key,
          getTeamDataWith(database, teamId, { ...overrides, ...context })
        )
      const teamData = teams.get(key)
      const id = `${key}@${active}`
      if (!groups.has(id))
        groups.set(
          id,
          view(
            teamData?.[active]
              ? uiDataForTeam(
                  // the member on the field first, as in the app (its data is the team's
                  // "active" one)
                  { [active]: teamData[active], ...teamData },
                  gender,
                  active
                )
              : undefined
          )
        )
      return groups.get(id)
    },
    captured(states, active) {
      const key = JSON.stringify([states, active])
      if (!captured.has(key)) {
        const team = getTeamDataWith(database, teamId, {
          ...overrides,
          states,
          excluded: [],
        })
        captured.set(
          key,
          view(
            team?.[active]
              ? uiDataForTeam(
                  { [active]: team[active], ...team },
                  gender,
                  active
                )
              : undefined
          )
        )
      }
      return captured.get(key)
    },
  }
}

/**
 * One team calculation for every buff context (`getTeamDataSelect`: a conditional that differs
 * between contexts is a switch), folded with one memory, so what the contexts and the attacks
 * share is computed once; each context's own comes from its switches' values. The same
 * formulas as `contextSource`, for a fraction of the work when a rotation has many contexts.
 */
export function sharedSource(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  overrides: TeamDataOverrides,
  dyn: CharacterKey | undefined,
  contexts: readonly BuffContext[],
  /** `buffContextKey`, as the caller has them already (the same keys) */
  contextKey: (context: BuffContext) => string = buffContextKey
): TeamSource | undefined {
  const select = getTeamDataSelect(database, teamId, overrides, contexts)
  if (!select) return undefined
  const fold = constantFolder(shouldFold)
  const nodes: AttackNodes = new WeakMap()
  const holds = new WeakMap<OptNode, boolean>()
  const teams = new Map<CharacterKey, Team | undefined>()
  const views = new Map<string, TeamView | undefined>()
  const keys = new WeakMap<object, string>()
  const keyOf = (context: BuffContext, by: object) => {
    let key = keys.get(by)
    if (key === undefined) {
      key = contextKey(context)
      keys.set(by, key)
    }
    return key
  }
  const view = (context: BuffContext, active: CharacterKey, by: object) => {
    const key = keyOf(context, by)
    const id = `${key}@${active}`
    if (!views.has(id)) {
      const values = select.values(key)
      if (!values) throw new Error(`Buff context not prepared: ${key}`)
      if (!teams.has(active)) {
        const { teamData } = select
        teams.set(
          active,
          teamData[active]
            ? withDynamic(
                uiDataForTeam(
                  { [active]: teamData[active], ...teamData },
                  gender,
                  active
                ),
                dyn
              )
            : undefined
        )
      }
      const team = teams.get(active)
      // a switch's read: under `dyn`, its key marked (see `getTeamDataSelect`)
      const value = (read: { path: readonly string[] }) =>
        read.path[0] === 'dyn' && read.path[1].charCodeAt(0) === 0xa7
          ? values[read.path[1]]
          : undefined
      views.set(
        id,
        team && {
          team,
          nodes,
          // (folded with every context's version, then this context's taken; simplified at the
          // end, all the rotation's formulas at once)
          fold: (ns, data) =>
            assignReads(fold(ns, data), value, holds) as NumNode[],
        }
      )
    }
    return views.get(id)
  }
  return {
    group: (context, active) => view(context, active, context),
    captured: (states, active) =>
      view({ states, excluded: [] }, active, states),
    // (simplified, not put in one canonical order: what takes the formulas does its own
    // sharing: KQM's `mergeIdentical`, Team optimize's `optimize` of their sum)
    finish: (all) => optimizeFolded(all, {}, false),
  }
}

/** An attack's node with its own hit mode, reaction, infusion and bonus stats */
function attackNode(
  display: Data['display'],
  attack: TeamOptAttack,
  globalHitMode: string,
  snapshotAdjustments: Partial<Record<string, NumNode>> = {},
  cache?: AttackNodes
): NumNode | undefined {
  // (an attack without snapshots is the same node whatever buffs its hits get)
  if (cache && display && !Object.keys(snapshotAdjustments).length) {
    let nodes = cache.get(display)
    if (!nodes) {
      nodes = new Map()
      cache.set(display, nodes)
    }
    const key = JSON.stringify([
      attack.path,
      attack.hitMode === 'global' ? globalHitMode : attack.hitMode,
      attack.reaction,
      attack.infusionAura,
      attack.bonusStats,
      attack.talentMultiplier,
      attack.healing,
    ])
    if (!nodes.has(key))
      nodes.set(key, attackNode(display, attack, globalHitMode))
    return nodes.get(key)
  }
  let node = objPathValue(display ?? {}, attack.path) as NumNode | undefined
  if (
    attack.path.join('.') === 'artifact:OceanHuedClam.heal' &&
    attack.healing?.length
  ) {
    const healing = attack.healing.map(({ path, count }) => {
      const heal = objPathValue(display ?? {}, path) as NumNode | undefined
      return heal?.operation ? prod(heal, count) : constant(0)
    })
    node = greaterEq(
      input.artSet.OceanHuedClam,
      4,
      prod(0.9, min(30000, sum(...healing)), input.enemy.physical_resMulti_)
    )
  }
  if (!node?.operation) return undefined
  const hitMode = attack.hitMode === 'global' ? globalHitMode : attack.hitMode
  return data(node, {
    premod: Object.fromEntries(
      [
        ...new Set([
          ...Object.keys(attack.bonusStats ?? {}),
          ...Object.keys(snapshotAdjustments),
        ]),
      ].map((key) => [
        key,
        sum(
          key.endsWith('_')
            ? percent(
                (attack.bonusStats?.[key as keyof typeof attack.bonusStats] ??
                  0) / 100
              )
            : constant(
                attack.bonusStats?.[key as keyof typeof attack.bonusStats] ?? 0
              ),
          snapshotAdjustments[key] ?? constant(0)
        ),
      ])
    ),
    hit: {
      hitMode: constant(hitMode),
      talentMulti: constant(attack.talentMultiplier ?? 1),
      simReaction: attack.reaction ? constant(attack.reaction) : none,
    },
    // undefined, not `none`: team infusions read the smallest string, and 'none' < 'pyro' would
    // wipe a Pyro team infusion (Bennett C6)
    infusion: {
      team: attack.infusionAura ? constant(attack.infusionAura) : undefined,
    },
  })
}

/** Native special reactions rank the rolled contributions, rather than their averages.
 * Enumerate at most 16 independent crit outcomes. Each contributor is folded in its own
 * context first, retaining artifact variables for whichever member is being optimized.
 */
export function reactionAttackNode(
  view: TeamView,
  characterKey: CharacterKey,
  attack: TeamOptAttack,
  hitMode: string,
  snapshotFor: ReturnType<typeof snapshotReader>,
  source: TeamSource,
  collectRoll?: (damage: NumNode, probability: NumNode) => void,
  /** Who is on the field for an attack that does not say (its group's) */
  active?: CharacterKey
): NumNode | undefined {
  const current = view.team[characterKey]?.target.data[0]
  if (!current) return undefined
  if (!attack.reactionContributors?.length)
    return attackNode(
      current.display,
      attack,
      hitMode,
      snapshotFor(characterKey, attack, current, view),
      view.nodes
    )
  const nodeName = attack.path[1] ?? ''
  const variant = nodeName.startsWith('stellarswirl')
    ? 'stellarswirl'
    : nodeName === 'lunarcrystallize'
      ? 'lunarcrystallize'
      : 'lunarcharged'
  const element =
    variant === 'stellarswirl'
      ? nodeName.includes('vortex')
        ? 'cryo'
        : 'anemo'
      : variant === 'lunarcrystallize'
        ? 'geo'
        : 'electro'
  const contributions = attack.reactionContributors.flatMap((key) => {
    const capturedStates = attack.reactionContributorStates?.[key]
    const onField = attack.onField ?? active
    const from =
      capturedStates && onField
        ? source.captured(capturedStates, onField)
        : view
    const own = from?.team[key]?.target.data[0]
    if (!own || !from) return []
    const adjustment = snapshotFor(key, attack, own, from)
    const normal = attackNode(
      own.display,
      { ...attack, hitMode: 'hit' },
      hitMode,
      adjustment,
      from.nodes
    )
    const critical = attackNode(
      own.display,
      { ...attack, hitMode: 'critHit' },
      hitMode,
      adjustment,
      from.nodes
    )
    if (!normal || !critical) return []
    const cr = max(
      0,
      min(
        1,
        sum(
          input.total.critRate_,
          input.total[`${variant}_critRate_`],
          input.total[`${element}_critRate_`]
        )
      )
    )
    const [base, crit, chance] = from.fold([normal, critical, cr], own)
    return [{ base, crit, chance }]
  })
  if (!contributions.length) return constant(0)
  const ranked = (values: NumNode[]) => {
    const highest = max(...values)
    const pairs = values.flatMap((a, i) =>
      values.slice(i + 1).map((b) => min(a, b))
    )
    const second = pairs.length ? max(...pairs) : constant(0)
    return sum(
      prod(0.05, sum(...values)),
      prod(0.55, highest),
      prod(0.25, second)
    )
  }
  const mode = attack.hitMode === 'global' ? hitMode : attack.hitMode
  if (mode === 'hit') return ranked(contributions.map((c) => c.base))
  if (mode === 'critHit') return ranked(contributions.map((c) => c.crit))
  return sum(
    ...Array.from({ length: 1 << contributions.length }, (_, mask) => {
      const values = contributions.map((c, i) =>
        mask & (1 << i) ? c.crit : c.base
      )
      const probability = prod(
        ...contributions.map((c, i) =>
          mask & (1 << i) ? c.chance : sum(1, prod(-1, c.chance))
        )
      )
      const damage = ranked(values)
      collectRoll?.(damage, probability)
      return prod(probability, damage)
    })
  )
}

/** Fold the snapshot's context, while retaining artifact variables for the optimized member. */
export function snapshotReader(teams: TeamSource) {
  const dataOf = (view: TeamView | undefined, member: CharacterKey) => {
    const data = view?.team[member]?.target.data[0]
    return view && data ? { view, data } : undefined
  }
  return (
    characterKey: CharacterKey,
    attack: TeamOptAttack,
    /** The member's data in the hit's own team, and that team */
    current: Data,
    currentView: TeamView
  ): Partial<Record<string, NumNode>> => {
    const adjustments: Partial<Record<string, NumNode>> = {}
    for (const snapshot of attack.statSnapshots ?? []) {
      if (snapshot.recipient && snapshot.recipient !== characterKey) continue
      const source = snapshot.characterKey ?? characterKey
      // A captured total already contains the buff as it was at that earlier time.
      // Replace a captured component relative to that total's context, not the hit's
      // current context, or later source buffs can be counted twice.
      const totalSnapshot = attack.statSnapshots?.find(
        (s) =>
          s !== snapshot &&
          (!s.recipient || s.recipient === characterKey) &&
          s.stat === snapshot.stat &&
          (s.characterKey ?? characterKey) === characterKey &&
          s.path.join('.') === `total.${snapshot.stat}`
      )
      const captured = dataOf(
        teams.captured(snapshot.states, snapshot.onField),
        source
      )
      const currentSource = totalSnapshot
        ? dataOf(
            teams.captured(totalSnapshot.states, totalSnapshot.onField),
            source
          )
        : source === characterKey
          ? { view: currentView, data: current }
          : dataOf(
              teams.captured(
                attack.states ?? [],
                attack.onField ?? snapshot.onField
              ),
              source
            )
      const original =
        currentSource &&
        (objPathValue(currentSource.data, snapshot.path) as NumNode | undefined)
      const replacement =
        captured &&
        (objPathValue(captured.data, snapshot.path) as NumNode | undefined)
      if (
        !original?.operation ||
        !replacement?.operation ||
        !captured ||
        !currentSource
      )
        continue
      const before = currentSource.view.fold([original], currentSource.data)[0]
      const after = captured.view.fold([replacement], captured.data)[0]
      adjustments[snapshot.stat] = sum(
        adjustments[snapshot.stat] ?? constant(0),
        after,
        prod(-1, before)
      )
    }
    return adjustments
  }
}
