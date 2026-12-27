import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamEnergyCritHit,
  TeamOpt,
  TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import type { NumNode, OptNode } from '@genshin-optimizer/gi/wr'
import { constant, customRead } from '@genshin-optimizer/gi/wr'
import { attackSegments } from './attackSegments'
import type { BuffSwitches, CountingBuffs, PlayContexts } from './buffSwitches'
import type { BuffContext } from './data'
import { buffContextKey, excludedKey } from './data'
import { critFormulas } from './favoniusCrit'
import type { BuffRef, TeamOptMember } from './members'
import { buffNumber } from './members'
import type { SharedTeam, TeamSource, TeamView } from './teamSources'
import { buffOff, reactionAttackNode, snapshotReader } from './teamSources'

type States = BuffContext['states']

/** The weapon or set an attack is an extra hit of (`weapon:<key>`, `artifact:<key>`) */
export function attackGear({ path }: Pick<TeamOptAttack, 'path'>) {
  const [kind, item] = path[0].split(':')
  return kind === 'weapon' || kind === 'artifact' ? item : undefined
}

const NONE: BuffContext['excluded'] = []

/** Every buff context these attacks are computed in: their hits', and those they captured */
export function attackContexts(
  attacks: TeamOpt['attacks'],
  each: (context: BuffContext) => void
) {
  // (many attacks have the same lists)
  const wanted = new Map<States, Set<BuffContext['excluded']>>()
  const want = (context: BuffContext) => {
    const { excluded, states } = context
    let own = wanted.get(states)
    if (!own) wanted.set(states, (own = new Set()))
    if (own.has(excluded)) return
    own.add(excluded)
    each(context)
  }
  want({ excluded: NONE, states: [] })
  for (const list of Object.values(attacks))
    for (const attack of list ?? []) {
      const { states = [] } = attack
      for (const { excluded } of attackSegments(attack))
        want({ excluded, states })
      for (const own of Object.values(attack.reactionContributorStates ?? {}))
        if (own) want({ excluded: NONE, states: own })
      if (attack.statSnapshots?.length) {
        want({ excluded: NONE, states })
        for (const { states } of attack.statSnapshots)
          want({ excluded: NONE, states })
      }
    }
}

/**
 * Adds every state that these attacks' buffs are in, each as a buff context of its own (by key):
 * all that a program has to know of them
 */
export function addBuffStates(
  states: Map<string, BuffContext>,
  attacks: TeamOpt['attacks']
) {
  const add = (context: BuffContext) =>
    states.set(buffContextKey(context), context)
  const added = new Set<object | number>()
  const isNew = (of: object | number) => !added.has(of) && !!added.add(of)
  add({ excluded: [], states: [] })
  attackContexts(attacks, ({ excluded, states }) => {
    if (isNew(excluded))
      for (const buff of excluded)
        if (isNew(buffNumber(buff))) add({ excluded: [buff], states: [] })
    if (isNew(states))
      for (const state of states)
        if (isNew(state)) add({ excluded: [], states: [state] })
  })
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

/** So many hits of an attack of the rotation (`attack`: its place in its member's list) */
export interface AttackHits {
  characterKey: CharacterKey
  attack: number
  hits: number
}

/** An attack's hits that get the same buffs */
interface PlannedHits {
  hits: number
  /** Which attacks' they are */
  of: AttackHits[]
  /** The number of the gear they are extra hits of */
  ownGear: number | undefined
  /** The plan, by which of its snapshots' buffs are off */
  planFor: (off: readonly BuffRef[]) => AttackPlan
  plan: AttackPlan
  /** The buffs of its snapshots that are off for it, and its plans by which of them count */
  offs: readonly BuffRef[]
  offGear: GearList
  plans: AttackPlan[]
  /** Its buff context (`PlannedPlay.contexts`) */
  context: number
  captured: CapturedContexts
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
  contexts: readonly number[]
}

export interface PlannedPlay {
  /** Its formulas, as steps of the program's tape */
  steps: number[]
  contexts: PlayContexts
  /** The context of a hit that gets no buffs */
  unbuffed: number
  /**
   * Each attack's hits with their formula, their buff context and those it captured, in a problem
   * where only some gear's buffs count
   */
  forProblem: (
    counts: CountingBuffs['counts'],
    each: (
      plan: AttackPlan,
      hits: number,
      context: number,
      captured: CapturedContexts,
      of: readonly AttackHits[]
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
  { playContexts, gearOf }: BuffSwitches,
  members: readonly TeamOptMember[],
  defaultActive: CharacterKey,
  attacks: TeamOpt['attacks'],
  stepOf: (formula: OptNode) => number,
  known: KnownFormulas
): PlannedPlay {
  const { steps, use } = usedSteps()
  const plans = new Map<string, AttackPlan>()
  const memberKeys = members.map((m) => m.characterKey)
  const all = playContexts()
  const contextOf = all.numberOf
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
  const capturedAs = (contexts: number[]) => {
    const key = contexts.join()
    let own = alike.get(key)
    if (!own) alike.set(key, (own = { id: alike.size, contexts }))
    return own
  }
  const planned = new Map<string, PlannedHits>()
  for (const { characterKey, teamChar } of members)
    for (const [index, attack] of (attacks[characterKey] ?? []).entries()) {
      const active =
        attack.onField && memberKeys.includes(attack.onField)
          ? attack.onField
          : defaultActive
      const own = shared.teamOn(active)?.[characterKey]?.target.data[0]
      if (!(attack.hits > 0) || !own) continue
      const item = attackGear(attack)
      const { states = [] } = attack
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
        contextOf({ excluded: NONE, states })
      )
      if (offs.length) planFor(offs)
      const plan = planFor([])
      const captured = capturedAs(contexts)
      // (hits alike are one with all of them)
      for (const { hits, excluded } of attackSegments(attack)) {
        const context = contextOf({ excluded, states })
        const key = [plan.id, excludedKey(offs), context, captured.id].join()
        const own = { characterKey, attack: index, hits }
        const same = planned.get(key)
        if (same) {
          same.hits += hits
          same.of.push(own)
        } else
          planned.set(key, {
            hits,
            of: [own],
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
          })
      }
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
  const planWith = (planned: PlannedHits, counts: Counts) => {
    const { offs, offGear, planFor, plans } = planned
    return (plans[wayOf(offGear, counts)] ??= planFor(
      offs.filter((_, i) => counts(offGear.gear[i]))
    ))
  }

  return {
    steps,
    contexts: all,
    unbuffed: contextOf({ excluded: NONE, states: [] }),
    forProblem(counts, each) {
      problem++
      for (const planned of list) {
        const { captured, context, hits, of, offs, ownGear, plan } = planned
        if (ownGear !== undefined && !counts(ownGear)) continue
        const own = offs.length ? planWith(planned, counts) : plan
        each(own, hits, context, captured, of)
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
  contexts: number[]
}

/** One hit of an attack: its formula, its parts and buff contexts (`CritPlan`) */
export interface HitPlan {
  formula: number
  parts: FormulaPart[]
  contexts: number[]
}

/**
 * One hit of each of these attacks as a formula, by member and attack (undefined: nothing to work
 * out), with all gear's buffs counted (`stepOf`, `known`: as in `planPlay`)
 */
export function planHits(
  shared: SharedTeam,
  { playContexts }: BuffSwitches,
  members: readonly TeamOptMember[],
  defaultActive: CharacterKey,
  attacks: TeamOpt['attacks'],
  stepOf: (formula: OptNode) => number,
  known: KnownFormulas
): {
  steps: number[]
  contexts: PlayContexts
  plans: Partial<Record<CharacterKey, (HitPlan | undefined)[]>>
} {
  const { steps, use } = usedSteps()
  const all = playContexts()
  const memberKeys = members.map((m) => m.characterKey)
  const plans: Partial<Record<CharacterKey, (HitPlan | undefined)[]>> = {}
  for (const { characterKey, teamChar } of members)
    plans[characterKey] = (attacks[characterKey] ?? []).map((attack) => {
      const active =
        attack.onField && memberKeys.includes(attack.onField)
          ? attack.onField
          : defaultActive
      if (!shared.teamOn(active)?.[characterKey]?.target.data[0])
        return undefined
      const { formula, captured, slotOf, offs } = openAttack(attack)
      const { hitMode } = teamChar
      const id = `${JSON.stringify([characterKey, active, hitMode, formula])}|${excludedKey(offs)}`
      let made = known.get(id)
      if (!made)
        known.set(
          id,
          (made = attackFormulas(
            shared,
            characterKey,
            active,
            withOff(formula, offs),
            hitMode,
            slotOf,
            stepOf
          ))
        )
      const { parts, formulas } = use(made)
      const [{ excluded }] = attackSegments({ ...attack, hits: 1 })
      const contexts = [
        { excluded, states: attack.states ?? [] },
        ...captured.map((states) => ({ excluded: NONE, states })),
      ].map(all.numberOf)
      return { formula: formulas[0], parts, contexts }
    })
  return { steps, contexts: all, plans }
}

/** What Favonius hits' CRIT chances are told by, as formulas (`stepOf`, `known`: as in `planPlay`) */
export function planCrits(
  shared: SharedTeam,
  { playContexts }: BuffSwitches,
  hits: Iterable<TeamEnergyCritHit>,
  stepOf: (formula: OptNode) => number,
  known: KnownFormulas
): { steps: number[]; contexts: PlayContexts; plans: CritPlan[] } {
  const { steps, use } = usedSteps()
  const all = playContexts()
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
      ...captured.map((states) => ({ excluded: NONE, states })),
    ].map(all.numberOf)
    plans.push({ hit, formulas, parts, contexts })
  }
  return { steps, contexts: all, plans }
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
