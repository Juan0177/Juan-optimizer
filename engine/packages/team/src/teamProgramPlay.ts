import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamEnergyCritHit,
  TeamOpt,
  TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import type { NumNode, OptNode } from '@genshin-optimizer/gi/wr'
import { constant, customRead } from '@genshin-optimizer/gi/wr'
import { attackSegments } from './attackSegments'
import type {
  BuffSwitches,
  CountingBuffs,
  PlannedContext,
} from './buffSwitches'
import type { BuffContext } from './data'
import { excludedKey } from './data'
import { critFormulas } from './favoniusCrit'
import type { BuffRef, TeamOptMember } from './members'
import type { SharedTeam, TeamSource, TeamView } from './teamSources'
import { buffOff, reactionAttackNode, snapshotReader } from './teamSources'

type States = BuffContext['states']

/** The weapon or set an attack is an extra hit of (`weapon:<key>`, `artifact:<key>`) */
export function attackGear({ path }: Pick<TeamOptAttack, 'path'>) {
  const [kind, item] = path[0].split(':')
  return kind === 'weapon' || kind === 'artifact' ? item : undefined
}

/** Every buff context these attacks are computed in: their hits', and those they captured */
export function attackContexts(
  attacks: TeamOpt['attacks'],
  want: (context: BuffContext) => void
) {
  want({ excluded: [], states: [] })
  for (const list of Object.values(attacks))
    for (const attack of list ?? []) {
      const { states = [] } = attack
      for (const { excluded } of attackSegments(attack))
        want({ excluded, states })
      for (const own of Object.values(attack.reactionContributorStates ?? {}))
        if (own) want({ excluded: [], states: own })
      if (attack.statSnapshots?.length) {
        want({ excluded: [], states })
        for (const { states } of attack.statSnapshots)
          want({ excluded: [], states })
      }
    }
}

/**
 * What an attack's formula takes from another buff context (a stat as it was at the cast, a
 * reaction's contributors): a formula of its own, filled in where the attack reads it
 */
export interface FormulaPart {
  /** Which of the play's formulas (`PlannedPlay.steps`) */
  step: number
  /** Which of the attack's contexts it is in: 0 its hits', then those it captured */
  slot: number
  /** It has parts itself (of those before it) */
  nested: boolean
}
/** An attack's formula */
export interface AttackPlan {
  id: number
  /** Which of the play's formulas */
  step: number
  parts: FormulaPart[]
}

/** A hit's formulas and what they take from its contexts (`step`: of the program's tape) */
interface PlannedFormulas {
  formulas: readonly number[]
  parts: readonly FormulaPart[]
}
/** A program's formulas by what they are of: the plays to come have most of them again */
export type KnownFormulas = Map<string, PlannedFormulas>

const PART = '\u00a4'
export const isPart = (name: string) => name.startsWith(PART)
const partRead = (i: number) => customRead(['dyn', `${PART}${i}`])

interface PlannedAttack {
  hits: number
  /** The number of the gear it is an extra hit of */
  ownGear: number | undefined
  /** The plan, by which of its snapshots' buffs are off */
  planFor: (off: readonly BuffRef[]) => AttackPlan
  plan: AttackPlan
  /** The buffs of its snapshots that are off for it, and its plans by which of them count */
  offs: readonly BuffRef[]
  offGear: GearList
  plans: AttackPlan[]
  /** The context of hits that get all their buffs */
  context: PlannedContext
  captured: CapturedContexts
  limits: NonNullable<TeamOptAttack['limits']>
  limitGear: GearList
  /** Its hits by the limited buffs they get, by which of those count */
  segments: { hits: number; context: PlannedContext }[][]
}

/** Some buffs' gear (by number), one object for those alike in a play */
interface GearList {
  gear: readonly number[]
  /** Which of it counts, as a number (`wayOf`), in the problem last asked for */
  way: number
  problem: number
  ways: Map<number | string, number>
}
/** Which of these count: a number that tells it (a text for very many of them) */
function countingOf(
  gear: readonly number[],
  counts: CountingBuffs['counts']
): number | string {
  let told = ''
  let bits = 0
  for (let i = 0; i < gear.length; i++) {
    if (i && i % 50 === 0) {
      told += `${bits},`
      bits = 0
    }
    bits = bits * 2 + (counts(gear[i]) ? 1 : 0)
  }
  return told ? told + bits : bits
}

/** The buff contexts an attack captured, one object for those alike in a play */
export interface CapturedContexts {
  id: number
  contexts: readonly PlannedContext[]
}

export interface PlannedPlay {
  /** Its formulas, as steps of the program's tape */
  steps: number[]
  /** The context of a hit that gets no buffs */
  unbuffed: PlannedContext
  /**
   * Each attack's hits with their formula, their buff context and those it captured, in a problem
   * where only some gear's buffs count
   */
  forProblem: (
    counts: CountingBuffs['counts'],
    each: (
      plan: AttackPlan,
      hits: number,
      context: PlannedContext,
      captured: CapturedContexts
    ) => void
  ) => void
}

/**
 * An attack without its hits and its buffs' states: those that differ in them alone have one
 * formula, with a slot for each context they captured
 */
function openAttack(attack: TeamOptAttack) {
  const {
    hits: _hits,
    states: _states,
    limits: _limits,
    statSnapshots = [],
    reactionContributorStates,
    ...rest
  } = attack
  const captured: States[] = []
  const slotOf = new Map<States, number>()
  const slot = (states: States) => {
    const placeholder: BuffContext['states'] = []
    captured.push(states)
    slotOf.set(placeholder, captured.length)
    return placeholder as never
  }
  const formula: TeamOptAttack = {
    ...rest,
    hits: 1,
    ...(statSnapshots.length && {
      statSnapshots: statSnapshots.map((s) => ({
        ...s,
        states: slot(s.states),
      })),
    }),
    ...(reactionContributorStates && {
      reactionContributorStates: Object.fromEntries(
        Object.entries(reactionContributorStates).map(([ck, own]) => [
          ck,
          own && slot(own),
        ])
      ),
    }),
  }
  return {
    formula,
    captured,
    slotOf,
    /** The buffs of its snapshots that are off for it */
    offs: statSnapshots.flatMap(({ buff }) =>
      buff && buffOff(attack, buff) ? [buff] : []
    ),
  }
}

/** `formula` (`openAttack`) with these of its snapshots' buffs off */
const withOff = (
  formula: TeamOptAttack,
  off: readonly BuffRef[]
): TeamOptAttack =>
  off.length
    ? {
        ...formula,
        limits: off.map(({ owner, path }) => ({
          owner,
          path: [...path],
          hits: 0,
        })) as NonNullable<TeamOptAttack['limits']>,
      }
    : formula

/**
 * `attacks` as formulas (`stepOf`: their number in the program's tape; `known`: the program's
 * attacks so far)
 */
export function planPlay(
  shared: SharedTeam,
  { contextPool, gearOf }: BuffSwitches,
  members: readonly TeamOptMember[],
  defaultActive: CharacterKey,
  attacks: TeamOpt['attacks'],
  stepOf: (formula: OptNode) => number,
  known: KnownFormulas
): PlannedPlay {
  const { steps, use } = usedSteps()
  const plans = new Map<string, AttackPlan>()
  const memberKeys = members.map((m) => m.characterKey)
  const contextOf = contextPool()
  const gearLists = new Map<string, GearList>()
  const gearListOf = (buffs: readonly BuffRef[]) => {
    const gear = buffs.map(gearOf)
    const key = gear.join()
    let list = gearLists.get(key)
    if (!list) {
      list = { gear, way: 0, problem: 0, ways: new Map() }
      gearLists.set(key, list)
    }
    return list
  }
  const alike = new Map<string, CapturedContexts>()
  const capturedAs = (contexts: PlannedContext[]) => {
    const key = contexts.map((c) => c.id).join()
    let own = alike.get(key)
    if (!own) alike.set(key, (own = { id: alike.size, contexts }))
    return own
  }
  const planned = new Map<string, PlannedAttack>()
  for (const { characterKey, teamChar } of members)
    for (const attack of attacks[characterKey] ?? []) {
      const active =
        attack.onField && memberKeys.includes(attack.onField)
          ? attack.onField
          : defaultActive
      const own = shared.teamOn(active)?.[characterKey]?.target.data[0]
      if (!(attack.hits > 0) || !own) continue
      const item = attackGear(attack)
      const { hits, states = [], limits = [] } = attack
      const { formula, captured: around, slotOf, offs } = openAttack(attack)
      const signature = JSON.stringify([
        characterKey,
        active,
        teamChar.hitMode,
        formula,
      ])
      const planFor = (off: readonly BuffRef[]) => {
        const id = `${signature}|${excludedKey(off)}`
        let plan = plans.get(id)
        if (!plan) {
          let made = known.get(id)
          if (!made)
            known.set(
              id,
              (made = attackFormulas(
                shared,
                characterKey,
                active,
                withOff(formula, off),
                teamChar.hitMode,
                slotOf,
                stepOf
              ))
            )
          const { formulas, parts } = use(made)
          plan = { id: plans.size, step: formulas[0], parts }
          plans.set(id, plan)
        }
        return plan
      }
      const contexts = around.map((states) =>
        contextOf({ excluded: [], states })
      )
      if (offs.length) planFor(offs)
      const plan = planFor([])
      const context = contextOf({ excluded: [], states })
      const captured = capturedAs(contexts)
      // (attacks alike are one with all their hits, but for limits: those are on an attack's own)
      const key = limits.length
        ? `#${planned.size}`
        : [plan.id, excludedKey(offs), context.id, captured.id].join('|')
      const same = planned.get(key)
      if (same) same.hits += hits
      else
        planned.set(key, {
          hits,
          ownGear: item
            ? gearOf({ owner: characterKey, path: [item] })
            : undefined,
          planFor,
          plan,
          offs,
          offGear: gearListOf(offs),
          plans: [],
          context,
          captured,
          limits,
          limitGear: gearListOf(limits),
          segments: [],
        })
    }

  const list = [...planned.values()]
  type Counts = CountingBuffs['counts']
  let problem = 0
  /** Which of some gear counts in this problem: the same number for the same of them */
  const wayOf = (list: GearList, counts: Counts) => {
    if (list.problem === problem) return list.way
    const key = countingOf(list.gear, counts)
    let way = list.ways.get(key)
    if (way === undefined) list.ways.set(key, (way = list.ways.size))
    list.way = way
    list.problem = problem
    return way
  }
  const planWith = (attack: PlannedAttack, counts: Counts) => {
    const { offs, offGear, planFor, plans } = attack
    return (plans[wayOf(offGear, counts)] ??= planFor(
      offs.filter((_, i) => counts(offGear.gear[i]))
    ))
  }
  const segmentsWith = (attack: PlannedAttack, counts: Counts) => {
    const { hits, context, limits, limitGear, segments } = attack
    return (segments[wayOf(limitGear, counts)] ??= attackSegments({
      hits,
      limits: limits.filter((_, i) => counts(limitGear.gear[i])),
    }).map(({ hits, excluded }) => ({
      hits,
      context: contextOf({ excluded, states: context.states }),
    })))
  }

  return {
    steps,
    unbuffed: contextOf({ excluded: [], states: [] }),
    forProblem(counts, each) {
      problem++
      for (const attack of list) {
        const { captured, context, hits, limits, offs, ownGear } = attack
        if (ownGear !== undefined && !counts(ownGear)) continue
        const plan = offs.length ? planWith(attack, counts) : attack.plan
        if (!limits.length) each(plan, hits, context, captured)
        else
          for (const { hits, context } of segmentsWith(attack, counts))
            each(plan, hits, context, captured)
      }
    },
  }
}

/** The steps of the program's tape that a play uses, as they are used first */
function usedSteps() {
  const steps: number[] = []
  const at = new Map<number, number>()
  const place = (step: number) => {
    let i = at.get(step)
    if (i === undefined) at.set(step, (i = steps.push(step) - 1))
    return i
  }
  return {
    steps,
    /** These formulas by the play's own numbers */
    use({ formulas, parts }: PlannedFormulas) {
      const own = parts.map((part) => ({ ...part, step: place(part.step) }))
      return { formulas: formulas.map(place), parts: own }
    },
  }
}

/** A Favonius hit's formulas (`critFormulas`), their parts and buff contexts (as an attack's) */
export interface CritPlan {
  hit: TeamEnergyCritHit
  formulas: number[]
  parts: FormulaPart[]
  contexts: PlannedContext[]
}

/** What Favonius hits' CRIT chances are told by, as formulas (`stepOf`, `known`: as in `planPlay`) */
export function planCrits(
  shared: SharedTeam,
  { contextPool }: BuffSwitches,
  hits: Iterable<TeamEnergyCritHit>,
  stepOf: (formula: OptNode) => number,
  known: KnownFormulas
): { steps: number[]; plans: CritPlan[] } {
  const { steps, use } = usedSteps()
  const contextOf = contextPool()
  const plans: CritPlan[] = []
  for (const hit of hits) {
    const { attack } = hit
    const active = attack.onField ?? hit.characterKey
    if (!shared.teamOn(active)?.[hit.characterKey]) continue
    const { formula, captured, slotOf, offs } = openAttack(attack)
    const id = `${hit.characterKey}|${active}|${JSON.stringify(formula)}|${excludedKey(offs)}`
    let made = known.get(id)
    if (!made)
      known.set(
        id,
        (made = planFormulas(
          shared,
          active,
          slotOf,
          stepOf,
          (view, snapshotFor, source) =>
            critFormulas(
              { ...hit, attack: withOff(formula, offs) },
              view,
              'avgHit',
              snapshotFor,
              source
            ) as OptNode[]
        ))
      )
    const { parts, formulas } = use(made)
    const contexts = [
      {
        excluded: attackSegments({ ...attack, hits: 1 })[0].excluded,
        states: attack.states ?? [],
      },
      ...captured.map((states) => ({ excluded: [], states })),
    ].map(contextOf)
    plans.push({ hit, formulas, parts, contexts })
  }
  return { steps, plans }
}

/** An attack's formula and its parts */
function attackFormulas(
  shared: SharedTeam,
  characterKey: CharacterKey,
  active: CharacterKey,
  attack: TeamOptAttack,
  hitMode: string,
  slotOf: ReadonlyMap<States, number>,
  stepOf: (formula: OptNode) => number
): PlannedFormulas {
  return planFormulas(
    shared,
    active,
    slotOf,
    stepOf,
    (view, snapshotFor, source) => {
      const data = view.team[characterKey]!.target.data[0]
      const node = reactionAttackNode(
        view,
        characterKey,
        attack,
        hitMode,
        snapshotFor,
        source,
        undefined,
        active
      )
      return node ? shared.fold([node], data) : [constant(0) as OptNode]
    }
  )
}

/** The formulas of a hit, with what they take from its contexts (by `slotOf`) as their parts */
function planFormulas(
  shared: SharedTeam,
  active: CharacterKey,
  slotOf: ReadonlyMap<States, number>,
  stepOf: (formula: OptNode) => number,
  formulasIn: (
    view: TeamView,
    snapshotFor: ReturnType<typeof snapshotReader>,
    source: TeamSource
  ) => OptNode[]
): PlannedFormulas {
  const parts: FormulaPart[] = []
  const byKey = new Map<string, NumNode>()
  /** Formulas in one of the attack's contexts, each as a part of what is made with it */
  const viewIn = (slot: number, on: CharacterKey): TeamView | undefined => {
    const team = shared.teamOn(on)
    return (
      team && {
        team,
        nodes: shared.nodes,
        fold: (nodes, data) =>
          shared.fold(nodes, data).map((formula) => {
            if (formula.operation === 'const') return formula
            const step = stepOf(formula)
            const key = `${step}|${slot}`
            let read = byKey.get(key)
            if (!read) {
              read = partRead(parts.length)
              byKey.set(key, read)
              parts.push({ step, slot, nested: hasParts(formula) })
            }
            return read
          }),
      }
    )
  }
  const views = new Map<string, TeamView | undefined>()
  const view = (slot: number, on: CharacterKey) => {
    const key = `${slot}|${on}`
    if (!views.has(key)) views.set(key, viewIn(slot, on))
    return views.get(key)
  }
  const source: TeamSource = {
    group: () => view(0, active),
    captured: (states, on) => view(slotOf.get(states)!, on),
  }
  const formulas = formulasIn(view(0, active)!, snapshotReader(source), source)
  return { formulas: formulas.map(stepOf), parts }
}

const takesParts = new WeakMap<OptNode, boolean>()
/** Whether a formula takes parts of an attack */
function hasParts(formula: OptNode): boolean {
  let has = takesParts.get(formula)
  if (has === undefined) {
    has =
      formula.operation === 'read'
        ? isPart(formula.path[1])
        : formula.operation !== 'const' &&
          (formula.operands as OptNode[]).some(hasParts)
    takesParts.set(formula, has)
  }
  return has
}
