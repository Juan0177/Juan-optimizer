import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationCandidate } from './rotationCandidate'
import {
  fieldAttacks,
  memberWords,
  type RotationEditKinds,
} from './rotationEdits'
import { setupFirst } from './rotationLoop'
import { anyBurst, burstUses, wordActions } from './rotationWordParts'

/** How a member uses its Burst in a rotation: every time, when ready ("Q?"), or not at all */
const burstMode = (words: readonly string[]) => {
  const bursts = burstUses(wordActions(words))
  if (!bursts.length) return '-'
  return bursts.every((b) => b.optional) ? 'Q?' : 'Q'
}

/** …one member in a whole rotation: builds for one of these are seldom the best for another */
export const burstModeOf = (
  steps: readonly RotationWordStep[],
  characterKey: CharacterKey
) => burstMode(memberWords(steps, characterKey))

/**
 * A rotation's shape: in how many visits its main DPS plays. The best of one shape is seldom a few
 * changes from the best of another, so a search keeps the best few of each
 */
export const shapeOf = (
  steps: readonly RotationWordStep[],
  main: CharacterKey
) => steps.filter((s) => s.characterKey === main && s.words.length).length

/**
 * A rotation's plan: who plays in what order, and how often each uses its Burst. Rotations of one
 * plan differ in their attacks and actions only: a search keeps a few of each plan so it does not
 * climb from one plan alone.
 */
export function rotationPlan(steps: readonly RotationWordStep[]) {
  const loops = !steps[steps.length - 1]?.words.length
  const movable = loops ? steps.slice(0, -1) : steps
  const order = movable.map((s) => s.characterKey).join('>')
  const bursts = [...new Set(movable.map((s) => s.characterKey))]
    .sort()
    .map((k) => `${k}:${burstMode(memberWords(steps, k))}`)
    .join(',')
  return `${order}|${bursts}`
}

/** A rotation's plan, whichever visit it is written from */
export const planKey = (
  steps: readonly RotationWordStep[],
  main: CharacterKey
) => rotationPlan(setupFirst(steps, main))

/**
 * The best `count` of ranked rotations, one of each plan while there are that many (the rest of
 * the best after): the rotations that get builds of their own are different plans, not copies of
 * one
 */
export function plansFirst(
  ranked: readonly RotationCandidate[],
  count: number,
  members: readonly RotationMember[]
): RotationCandidate[] {
  const plans = new Set<string>()
  const others: RotationCandidate[] = []
  const first = ranked.filter((candidate) => {
    const plan = rotationPlan(rotationWords(candidate.text, members))
    if (plans.has(plan)) others.push(candidate)
    const isNew = !plans.has(plan)
    plans.add(plan)
    return isNew
  })
  return [...first, ...others].slice(0, count)
}

/** This many of a shape go on before the best of all, unless they are this far behind */
const OF_ONE_SHAPE = 3
const SHAPES_BEHIND = 0.15

/** `plansFirst`, with the best few of each shape before the rest */
export function shapesFirst(
  ranked: readonly RotationCandidate[],
  count: number,
  members: readonly RotationMember[],
  main: CharacterKey
): RotationCandidate[] {
  const least = (ranked[0]?.estimate ?? 0) * (1 - SHAPES_BEHIND)
  const taken = new Map<number, number>()
  const others: RotationCandidate[] = []
  const first = plansFirst(ranked, ranked.length, members).filter((own) => {
    const shape = shapeOf(rotationWords(own.text, members), main)
    const before = taken.get(shape) ?? 0
    taken.set(shape, before + 1)
    const goesFirst = before < OF_ONE_SHAPE && own.estimate > least
    if (!goesFirst) others.push(own)
    return goesFirst
  })
  return [...first, ...others].slice(0, count)
}

/** What a rotation changes from another, for a player to read */
export type RotationChange =
  | { kind: 'order' }
  | { kind: 'visits'; characterKey: CharacterKey; from: number; to: number }
  | { kind: 'cadence'; characterKey: CharacterKey; from: string; to: string }
  | { kind: 'attacks'; characterKey: CharacterKey }
  | { kind: 'er'; characterKey: CharacterKey; from: number; to: number }

/**
 * What `next` changes from `from` (its steps and, played, its Energy Recharge needs): the members'
 * order, a member's visits, Burst cadence or attacks, and needs 5 points or more apart
 */
export function rotationChanges(
  from: { steps: readonly RotationWordStep[]; er?: RotationCandidate['er'] },
  next: { steps: readonly RotationWordStep[]; er?: RotationCandidate['er'] }
): RotationChange[] {
  const changes: RotationChange[] = []
  const firsts = (steps: readonly RotationWordStep[]) => {
    const loops = !steps[steps.length - 1]?.words.length
    const seen: CharacterKey[] = []
    for (const s of loops ? steps.slice(0, -1) : steps)
      if (!seen.includes(s.characterKey)) seen.push(s.characterKey)
    return seen
  }
  if (firsts(from.steps).join('>') !== firsts(next.steps).join('>'))
    changes.push({ kind: 'order' })
  const members = new Set([
    ...from.steps.map((s) => s.characterKey),
    ...next.steps.map((s) => s.characterKey),
  ])
  const visits = (steps: readonly RotationWordStep[], k: CharacterKey) =>
    steps.filter((s) => s.characterKey === k && s.words.length).length
  for (const k of members) {
    const [a, b] = [visits(from.steps, k), visits(next.steps, k)]
    if (a !== b)
      changes.push({ kind: 'visits', characterKey: k, from: a, to: b })
    const [was, now] = [
      burstMode(memberWords(from.steps, k)),
      burstMode(memberWords(next.steps, k)),
    ]
    if (was !== now)
      changes.push({ kind: 'cadence', characterKey: k, from: was, to: now })
    const attacks = (steps: readonly RotationWordStep[]) =>
      memberWords(steps, k)
        .filter((w) => fieldAttacks([w]) > 0)
        .join(' ')
    if (attacks(from.steps) !== attacks(next.steps))
      changes.push({ kind: 'attacks', characterKey: k })
  }
  for (const [k, need] of Object.entries(next.er ?? {}) as [
    CharacterKey,
    number,
  ][]) {
    const was = from.er?.[k]
    if (was !== undefined && Math.abs(need - was) >= 5)
      changes.push({ kind: 'er', characterKey: k, from: was, to: need })
  }
  return changes
}

/** Whether the shorter of two lists of words is the longer one with some left out */
function partOf(a: readonly string[], b: readonly string[]) {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  let at = 0
  for (const word of long) if (word === short[at]) at++
  return at === short.length
}

/**
 * Whether `next` changes from `from` only in what a search may change (`kinds`): its order, visits,
 * Burst cadence, attacks and, member by member, its other actions and when it plays them
 */
export function withinKinds(
  from: readonly RotationWordStep[],
  next: readonly RotationWordStep[],
  kinds: RotationEditKinds
) {
  const changes = rotationChanges({ steps: from }, { steps: next })
  if (changes.some((c) => c.kind !== 'er' && !kinds[c.kind])) return false
  if (kinds.actions) return true
  return [...new Set(from.map((s) => s.characterKey))].every((key) => {
    const changed = (kind: 'visits' | 'cadence') =>
      changes.some((c) => c.kind === kind && c.characterKey === key)
    const cadence = changed('cadence')
    const [was, now] = [from, next].map((steps) =>
      memberWords(steps, key).filter(
        (word) =>
          !(kinds.attacks && fieldAttacks([word])) &&
          !(cadence && anyBurst(wordActions([word])))
      )
    )
    return changed('visits')
      ? partOf(was, now)
      : was.join(' ') === now.join(' ')
  })
}
