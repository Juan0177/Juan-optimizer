import type { RotationMember, TimingEdit } from '@genshin-optimizer/engine/sim'
import { movedEdits, parseRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptEnergyCalculator } from '@genshin-optimizer/gi/db'
import type { BurstChoice, BurstChoices } from './burstRewrite'
import { BURST_CADENCES, cleanAlternative, rewriteBursts } from './burstRewrite'
import { burstUses } from './rotationWordParts'

/** How many rotations each member's Burst comes back in (0: it is never used) */
export type BurstEvery = Partial<Record<CharacterKey, number>>

/** A member who uses their Burst in a rotation */
export interface BurstMember {
  characterKey: CharacterKey
  name: string
  /** It is used every nth rotation */
  now: number
  /** What is written for the rotations without it ("Q/N4": "N4"; '': nothing) */
  instead: string
}

/** A rotation with members' Bursts used more or less often */
export interface BurstPlan {
  /** What tells it from the others ('': the rotation as it is) */
  key: string
  /** The members whose Bursts are changed */
  choices: BurstChoices
  text: string
  /** Their Burst cadences, for the ER calculator (`withScenarioBurstEvery`) */
  burstEvery: BurstEvery
  /** The rotation's own frame edits, at their actions' places in it */
  edits?: Record<number, TimingEdit>
}

/** A rotation as the tab plays it */
export interface PlannedRotation {
  text: string
  names: readonly RotationMember[]
  edits?: Record<number, TimingEdit>
  /** The Burst cadences a play measured or was set to (undefined: not played yet) */
  every?: BurstEvery
  /** Those set by hand on the ER calculator (`setBurstCadences`): played whatever its text says */
  set?: BurstEvery
}

const readRotations = new WeakMap<
  PlannedRotation,
  ReturnType<typeof parseRotation>
>()
/** A rotation as it is written, read once for all its plans */
function written(rotation: PlannedRotation) {
  let read = readRotations.get(rotation)
  if (!read) {
    read = parseRotation(rotation.text, rotation.names)
    readRotations.set(rotation, read)
  }
  return read
}

/** Each member's Bursts in a rotation, in the order they first play */
function burstsOf(text: string, names: readonly RotationMember[]) {
  const bursts = new Map<CharacterKey, ReturnType<typeof burstUses>>()
  for (const { characterKey, actions } of parseRotation(text, names).steps) {
    const own = burstUses(actions)
    if (own.length)
      bursts.set(characterKey, [...(bursts.get(characterKey) ?? []), ...own])
  }
  return bursts
}

/**
 * The cadence a rotation's play most likely measures, undefined where it has no Burst used only
 * when ready, or every Nth rotation, to measure one of: a member's only Burst comes as often as it
 * is written ("Q[every=3]"), or never skipped counts every 2nd rotation (`copyBurstCadence`); with
 * others beside it, every one
 */
export function likelyCadence(
  text: string,
  names: readonly RotationMember[]
): BurstEvery | undefined {
  const bursts = [...burstsOf(text, names)]
  if (!bursts.some(([, own]) => own.some((b) => b.optional || b.every)))
    return undefined
  return Object.fromEntries(
    bursts.flatMap(([k, own]) =>
      own.length === 1 && (own[0].every || own[0].optional)
        ? [[k, own[0].every ?? 2]]
        : []
    )
  )
}

/** The members who use their Burst in a rotation, and how often */
export function burstMembers({
  text,
  names,
  set,
  every = { ...likelyCadence(text, names), ...set },
}: PlannedRotation): BurstMember[] {
  return [...burstsOf(text, names)].map(([characterKey, own]) => ({
    characterKey,
    name:
      names.find((m) => m.characterKey === characterKey)?.name ?? characterKey,
    // (0 on the calculator is a Burst that needs no Energy: played as it is written)
    now: Math.max(1, Math.round(every?.[characterKey] ?? 1)),
    instead: own.find((b) => b.alt)?.alt ?? '',
  }))
}

/** What tells one member's change from another ("Furina:2", "Navia:0/N3 CA") */
const choiceKey = (
  characterKey: CharacterKey,
  { cadence, instead }: BurstChoice
) =>
  `${characterKey}:${cadence}${
    cadence === 1 || instead === undefined
      ? ''
      : `/${cleanAlternative(instead)}`
  }`

/** The plans that make each of a plan's changes alone (`BurstPlan.key`) */
export const singleKeys = ({ choices }: Pick<BurstPlan, 'choices'>) =>
  (Object.entries(choices) as [CharacterKey, BurstChoice][]).map(
    ([k, choice]) => choiceKey(k, choice)
  )

/** The rotation as it is, as a plan */
export const currentPlan = ({ text, edits }: PlannedRotation): BurstPlan => ({
  key: '',
  choices: {},
  text,
  burstEvery: {},
  edits,
})

/**
 * A rotation with `choices`; undefined when that leaves nothing to play or can't be played.
 * A choice that is what the member does now changes nothing and is left out.
 */
export function burstPlan(
  rotation: PlannedRotation,
  members: readonly BurstMember[],
  choices: BurstChoices
): BurstPlan | undefined {
  const { text, names, edits } = rotation
  // (in the members' order: a plan has one key)
  const changed: BurstChoices = Object.fromEntries(
    members.flatMap(({ characterKey, now, instead }) => {
      const choice = choices[characterKey]
      if (!choice) return []
      const own =
        choice.instead === undefined ||
        cleanAlternative(choice.instead) === cleanAlternative(instead)
      return choice.cadence === now && (own || now === 1)
        ? []
        : [[characterKey, own ? { cadence: choice.cadence } : choice]]
    })
  )
  const key = singleKeys({ choices: changed }).join(' ')
  if (!key) return currentPlan(rotation)
  const next = rewriteBursts(text, names, changed)
  const from = written(rotation)
  const to = parseRotation(next, names)
  if (!to.steps.some((s) => s.actions.length)) return undefined
  if (to.warnings.length > from.warnings.length) return undefined
  return {
    key,
    choices: changed,
    text: next,
    burstEvery: Object.fromEntries(
      Object.entries(changed).map(([k, c]) => [k, c.cadence])
    ),
    edits: edits && movedEdits(from, to, edits),
  }
}

/**
 * What is played with a plan, as a key: its text, the cadences that does not say by itself (every
 * 2nd rotation or rarer; those it leaves alone are as they were set), and its frames
 */
export const playedPlan = (
  { set }: Pick<PlannedRotation, 'set'>,
  { text, burstEvery, edits }: Pick<BurstPlan, 'text' | 'burstEvery' | 'edits'>
): string =>
  JSON.stringify([
    text,
    Object.entries({ ...set, ...burstEvery })
      .filter(([, every]) => (every ?? 1) > 1)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
    edits ?? {},
  ])

/**
 * What can be changed of a member's Burst: how often it is used, and, with something else played in
 * its place than is written (`instead`), that alone
 */
function choicesOf(member: BurstMember, instead: string | undefined) {
  const { now } = member
  const own =
    now > 1 &&
    instead !== undefined &&
    cleanAlternative(instead) !== cleanAlternative(member.instead)
  return BURST_CADENCES.filter((cadence) => cadence !== now || own).map(
    (cadence): BurstChoice => ({ cadence, instead })
  )
}

/**
 * Every combination of the members' Burst cadences, one at a time (a team has hundreds): the
 * rotation as it is, then by how many members they change. `instead`: what a member plays in its
 * Burst's place (its written one)
 */
export function* eachBurstPlan(
  rotation: PlannedRotation,
  members: readonly BurstMember[],
  instead: Partial<Record<CharacterKey, string>> = {}
): Generator<BurstPlan> {
  let combinations: BurstChoices[] = [{}]
  for (const member of members) {
    const { characterKey } = member
    const choices = choicesOf(member, instead[characterKey])
    combinations = [
      ...combinations,
      ...combinations.flatMap((own) =>
        choices.map((choice) => ({ ...own, [characterKey]: choice }))
      ),
    ]
  }
  const changes = (choices: BurstChoices) => Object.keys(choices).length
  combinations.sort((a, b) => changes(a) - changes(b))
  const seen = new Set<string>()
  for (const choices of combinations) {
    const plan = burstPlan(rotation, members, choices)
    if (!plan) continue
    // (a cadence that plays the same as another is that one: a Burst only in a Skill's group)
    const played = playedPlan(rotation, plan)
    if (seen.has(played)) continue
    seen.add(played)
    yield plan
  }
}

/** `eachBurstPlan`, all of them */
export const burstCombinations = (
  ...args: Parameters<typeof eachBurstPlan>
): BurstPlan[] => [...eachBurstPlan(...args)]

/** The Burst cadences set by hand on an ER calculator (its Burst chips') */
export const setBurstCadences = (
  calculator: TeamOptEnergyCalculator | undefined
): BurstEvery =>
  Object.fromEntries(
    Object.entries(calculator?.members ?? {}).flatMap(([k, m]) =>
      m?.edited?.includes('burstEvery') ? [[k, m.burstEvery]] : []
    )
  )

/**
 * An ER calculator with members' Burst cadences set by hand (`edited`), as their Burst chips set
 * them. Without `pinAll`, one its rotation's text says by itself is not: every rotation, and never
 */
export function withScenarioBurstEvery(
  calculator: TeamOptEnergyCalculator,
  burstEvery: BurstEvery,
  pinAll = true
): TeamOptEnergyCalculator {
  const members = { ...calculator.members }
  for (const [k, cadence] of Object.entries(burstEvery) as [
    CharacterKey,
    number | undefined,
  ][]) {
    const member = members[k]
    if (cadence === undefined || !member) continue
    const edited = new Set(member.edited ?? [])
    if (pinAll || cadence > 1) edited.add('burstEvery')
    else edited.delete('burstEvery')
    members[k] = {
      ...member,
      burstEvery: cadence,
      edited: edited.size ? [...edited] : undefined,
    }
  }
  return { ...calculator, members }
}
