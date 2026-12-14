import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationCandidate } from './rotationCandidate'
import { candidateRank } from './rotationCandidate'
import {
  fieldAttacks,
  memberWords,
  type RotationEditKinds,
} from './rotationEdits'
import { anyBurst, burstUses, wordActions } from './rotationWordParts'

/** Rotations this close to the best one's rank are a tie: the simplest of them goes first */
const TIE = 0.0015

/** How a member uses its Burst in a rotation: every time, when ready ("Q?"), or not at all */
const burstMode = (words: readonly string[]) => {
  const bursts = burstUses(wordActions(words))
  if (!bursts.length) return '-'
  return bursts.every((b) => b.optional) ? 'Q?' : 'Q'
}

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

/**
 * The best `width` rotations of a pool (best first), at most `perPlan` of one plan (`planOf`);
 * with fewer plans than that takes, the rest of the best fill it
 */
export function diverseBeam(
  pool: readonly RotationCandidate[],
  width: number,
  perPlan: number,
  planOf: (c: RotationCandidate) => string
): RotationCandidate[] {
  const chosen: RotationCandidate[] = []
  const passed: RotationCandidate[] = []
  const count = new Map<string, number>()
  for (const c of pool) {
    if (chosen.length >= width) break
    const plan = planOf(c)
    const n = count.get(plan) ?? 0
    if (n >= perPlan) {
      passed.push(c)
      continue
    }
    count.set(plan, n + 1)
    chosen.push(c)
  }
  return [...chosen, ...passed.slice(0, width - chosen.length)]
}

/**
 * The best `count` of ranked rotations, one of each plan while there are that many (the rest of
 * the best after): the rotations that get builds of their own are different plans, not copies of
 * one
 */
export const plansFirst = (
  ranked: readonly RotationCandidate[],
  count: number,
  members: readonly RotationMember[]
) =>
  diverseBeam(ranked, count, 1, (c) =>
    rotationPlan(rotationWords(c.text, members))
  )

/** How much a rotation has to write: its steps, then its words */
const size = (steps: readonly RotationWordStep[]) =>
  steps.length * 1000 + steps.reduce((n, s) => n + s.words.length, 0)

/**
 * A ranked list with the simplest rotation of those tied with the best (within `TIE` of its rank)
 * first: fewer steps, then fewer words
 */
export function simplestFirst(
  ranked: readonly RotationCandidate[],
  stepsOf: (c: RotationCandidate) => readonly RotationWordStep[]
): RotationCandidate[] {
  if (ranked.length < 2) return [...ranked]
  const bar = candidateRank(ranked[0]) * (1 - TIE)
  let simplest = 0
  for (let i = 1; i < ranked.length && candidateRank(ranked[i]) >= bar; i++)
    if (size(stepsOf(ranked[i])) < size(stepsOf(ranked[simplest]))) simplest = i
  return simplest
    ? [ranked[simplest], ...ranked.filter((_, i) => i !== simplest)]
    : [...ranked]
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

/**
 * Whether `next` changes from `from` only in what a search may change (`kinds`): its order, visits,
 * Burst cadence, attacks and, member by member, its other actions
 */
export function withinKinds(
  from: readonly RotationWordStep[],
  next: readonly RotationWordStep[],
  kinds: RotationEditKinds
) {
  if (
    rotationChanges({ steps: from }, { steps: next }).some(
      (c) => c.kind !== 'er' && !kinds[c.kind]
    )
  )
    return false
  if (kinds.actions) return true
  const others = (steps: readonly RotationWordStep[]) =>
    [...new Set(steps.map((s) => s.characterKey))]
      .sort()
      .map((k) =>
        memberWords(steps, k)
          .filter((w) => !fieldAttacks([w]) && !anyBurst(wordActions([w])))
          .join(' ')
      )
      .join('|')
  return others(from) === others(next)
}
