import type {
  RotationAction,
  RotationMember,
  RotationTemplate,
  RotationTimingSettings,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import {
  firstRotations,
  openerCounted,
  rotationTemplates,
  rotationWords,
  wordsRotationText,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { rewriteBurstWord } from './burstRewrite'
import { memberWords } from './rotationEdits'
import { holdsSkill, readySkills, wholeSkills } from './rotationKit'
import { mergeRotations } from './rotationMerge'
import { joined } from './rotationStarts'
import { anyBurst, wordActions } from './rotationWordParts'

/*
 * What a fight plays before its rotation goes round: a Skill the rotation goes on from and nobody
 * plays in it (a summon each round only refreshes), and with no Energy at the start a first
 * rotation that does without its Bursts
 */

/**
 * An opener played instead of the setup's: its text, and whether it is counted as the first of the
 * rotations counted from the start (`RotationTimingSettings.countOpener`) rather than played before
 * them
 */
export interface OpenerPlay {
  text: string
  counted?: boolean
}

/** How a fight begins */
export interface FightStart {
  /** Its first rotation is the first of those counted, not played before them */
  counted: boolean
  zeroEnergy: boolean
  /** The ones counted are its first few, not the pace they keep */
  fromStart?: boolean
}

export const fightStart = (
  timing: RotationTimingSettings,
  zeroEnergy: boolean
): FightStart => ({
  counted: openerCounted(timing),
  zeroEnergy,
  fromStart: firstRotations(timing) !== undefined,
})

/** A tab's timing with an opener played as it is meant to: counted as the first rotation, or before */
export function openerTiming(
  timing: RotationTimingSettings,
  opener: OpenerPlay | undefined
): RotationTimingSettings {
  if (!opener || !!opener.counted === openerCounted(timing)) return timing
  const { countOpener: _, ...rest } = timing
  return opener.counted ? { ...rest, countOpener: true } : rest
}

/** A rotation's steps without its loop back (a last step with no words) */
export const withoutLoopBack = (steps: readonly RotationWordStep[]) =>
  steps[steps.length - 1]?.words.length ? [...steps] : steps.slice(0, -1)

/**
 * A rotation's first round in a fight that starts with no Energy: without its Bursts, but for those
 * `kept`, a visit that was only one left out. A Skill a Burst left out was to make ready goes too.
 */
export function withoutBursts(
  steps: readonly RotationWordStep[],
  kept: readonly CharacterKey[] = []
): RotationWordStep[] {
  const played = new Map<CharacterKey, string[]>()
  const team = [...new Set(steps.map((s) => s.characterKey))]
  return withoutLoopBack(steps).flatMap((step) => {
    const { characterKey } = step
    if (kept.includes(characterKey)) return [step]
    // (each Burst left out, in groups and fallbacks too, its own fallback in its place: "Q/N4" is N4)
    const eased = step.words.map((word) =>
      anyBurst(wordActions([word], characterKey))
        ? rewriteBurstWord(word, characterKey, { cadence: 0 })
        : [word]
    )
    const before = played.get(characterKey) ?? []
    const words =
      eased.some((own, i) => own[0] !== step.words[i]) &&
      playsSkill(wordActions(eased.flat(), characterKey))
        ? (readySkills(
            { characterKey, constellation: 0, team },
            before,
            eased.flat()
          ) ?? eased.flat())
        : eased.flat()
    played.set(characterKey, [...before, ...words])
    return words.length ? [{ ...step, words }] : []
  })
}

/** The members with a Burst in a rotation, in its order */
const burstMembers = (steps: readonly RotationWordStep[]) => [
  ...new Set(
    steps
      .filter((s) => anyBurst(wordActions(s.words, s.characterKey)))
      .map((s) => s.characterKey)
  ),
]

/** Every choice of some of them, the fewest first */
const choicesOf = <T>(all: readonly T[]): T[][] =>
  all
    .reduce<T[][]>(
      (sets, one) => [...sets, ...sets.map((s) => [...s, one])],
      [[]]
    )
    .sort((a, b) => a.length - b.length)

const playsSkill = (actions: readonly RotationAction[]): boolean =>
  actions.some((a) => a.kind === 'skill' || playsSkill(a.otherwise ?? []))

/** The Skill of each member who has none in the rotation: what it goes on from is there with it */
export const missingSkills = (
  steps: readonly RotationWordStep[]
): RotationWordStep[] =>
  [...new Map(steps.map((s) => [s.characterKey, s.name]))].flatMap(
    ([characterKey, name]) => {
      const words = memberWords(steps, characterKey)
      return words.length && !playsSkill(wordActions(words, characterKey))
        ? [{ characterKey, name, words: wholeSkills(characterKey, ['E']) }]
        : []
    }
  )

/** The rotation's own first time round, where its opener is one: with no Energy, or counted */
const firstRounds = (
  steps: readonly RotationWordStep[],
  { counted, zeroEnergy }: FightStart
) =>
  zeroEnergy
    ? choicesOf(burstMembers(steps)).map((kept) => withoutBursts(steps, kept))
    : [counted ? withoutLoopBack(steps) : []]

/**
 * A rotation's opener with nothing worked out yet: the Skills it goes on from (`missingSkills`),
 * then its first round where the opener is one. Undefined: it needs none beyond what the tab plays
 * with none written.
 */
export function automaticOpener(
  steps: readonly RotationWordStep[],
  start: FightStart
): OpenerPlay | undefined {
  const setup = missingSkills(steps)
  // (a first round without its Bursts that the tab adds itself is one of those counted)
  const isApart = start.zeroEnergy && start.fromStart && !start.counted
  if (!setup.length && !isApart) return undefined
  const [round] = firstRounds(steps, start)
  return {
    text: wordsRotationText(joined([...setup, ...round])),
    counted: start.counted,
  }
}

/**
 * The first rotation to write out where none was looked for: the automatic one, and with no Energy
 * at the start always one, so what its fight begins with is there to read
 */
export function plainOpener(
  steps: readonly RotationWordStep[],
  start: FightStart
): OpenerPlay | undefined {
  const automatic = automaticOpener(steps, start)
  if (automatic || !start.zeroEnergy) return automatic
  const round = withoutBursts(steps)
  return round.length
    ? { text: wordsRotationText(round), counted: start.counted }
    : undefined
}

export const wordsIn = (steps: readonly RotationWordStep[]) =>
  steps.reduce((sum, s) => sum + s.words.length, 0)

/** An opener no longer than this is a setup, a longer one a first rotation */
const SETUP_VISITS = 3
const SETUP_WORDS = 4
export const isSetup = (steps: readonly RotationWordStep[]) =>
  steps.length <= SETUP_VISITS && wordsIn(steps) <= SETUP_WORDS

/**
 * What is worth setting up before a rotation counted at the pace it keeps, its Energy full: no
 * Bursts (one used early only moves when the fight's first ones have to be charged)
 */
export const isSkillSetup = (steps: readonly RotationWordStep[]) =>
  isSetup(steps) && !burstMembers(steps).length

/** What the templates play before a rotation with these members: their setups, the usual first */
function templateSetups(
  members: readonly RotationMember[],
  templates: readonly RotationTemplate[]
): RotationWordStep[][] {
  const nameOf = new Map(members.map((m) => [m.characterKey, m.name]))
  return templates.flatMap(({ opener, members: own }) => {
    if (!opener) return []
    const steps = rotationWords(
      opener,
      own.map((k) => ({ characterKey: k, name: k }))
    ).filter((s) => s.words.length)
    if (!isSetup(steps)) return []
    const played = steps.flatMap((s) => {
      const name = nameOf.get(s.characterKey)
      return name === undefined ? [] : [{ ...s, name }]
    })
    return played.length ? [played] : []
  })
}

/**
 * The first rotations a search for one starts from: the automatic one, with no Energy also with
 * the Bursts of some or all members kept, those `given`, and each member's Skill (tapped and held)
 * and the templates' setups before it
 */
export function firstRotationStarts(
  steps: readonly RotationWordStep[],
  start: FightStart,
  members: readonly RotationMember[],
  given: readonly string[] = [],
  templates: readonly RotationTemplate[] = rotationTemplates
): RotationWordStep[][] {
  const rounds = firstRounds(steps, start)
  const setup = missingSkills(steps)
  const before = (
    visits: readonly RotationWordStep[],
    round: readonly RotationWordStep[] = rounds[0]
  ) => {
    const own = new Set(visits.map((s) => s.characterKey))
    return joined([
      ...setup.filter((s) => !own.has(s.characterKey)),
      ...visits,
      ...round,
    ])
  }
  const starts = [
    ...rounds.map((round) => before([], round)),
    rounds[0],
    ...given.map((text) => withoutLoopBack(rotationWords(text, members))),
    ...members.flatMap(({ characterKey, name }) =>
      ['E', ...(holdsSkill(characterKey) ? ['hE'] : [])].map((word) =>
        before([
          { characterKey, name, words: wholeSkills(characterKey, [word]) },
        ])
      )
    ),
    ...templateSetups(members, templates).map((visits) => before(visits)),
  ].filter((s) => s.length)
  return [...new Map(starts.map((s) => [wordsRotationText(s), s])).values()]
}

/**
 * The first rotation, with no Energy, of one that is a change of `other`: what `opener` makes of
 * that one's first round done to this one's. Undefined where both change the same thing.
 */
export function firstRotationLike(
  steps: readonly RotationWordStep[],
  other: readonly RotationWordStep[],
  opener: readonly RotationWordStep[]
): RotationWordStep[] | undefined {
  const kept = burstMembers(opener)
  return mergeRotations(
    withoutBursts(other, kept),
    withoutBursts(steps, kept),
    withoutLoopBack(opener)
  )
}

/** An opener read against its rotation */
export interface OpenerParts {
  /**
   * Only what is set up before the rotation; its first round as it is written, but for a setup and
   * Bursts left out; or a first round of its own
   */
  kind: 'setup' | 'round' | 'own'
  /** What is set up first */
  setup: RotationWordStep[]
  /** Whose Bursts its first round leaves out (`round`) */
  without: CharacterKey[]
  /** The whole of it */
  steps: RotationWordStep[]
}

export function openerParts(
  opener: readonly RotationWordStep[],
  rotation: readonly RotationWordStep[]
): OpenerParts {
  const steps = withoutLoopBack(opener)
  const text = wordsRotationText(steps)
  const bursts = burstMembers(rotation)
  for (const without of choicesOf(bursts)) {
    const round = without.length
      ? withoutBursts(
          rotation,
          bursts.filter((k) => !without.includes(k))
        )
      : withoutLoopBack(rotation)
    if (!round.length) continue
    const own = { kind: 'round' as const, without, steps }
    for (let at = 0; at <= steps.length - round.length; at++) {
      const setup = steps.slice(0, at)
      if (wordsRotationText(joined([...setup, ...round])) === text)
        return { ...own, setup }
    }
    // (a setup by whoever plays the round's first visit is one visit with it)
    const at = steps.length - round.length
    const first = steps[at]
    const extra =
      first?.characterKey === round[0].characterKey
        ? first.words.length - round[0].words.length
        : 0
    if (extra > 0) {
      const setup = [
        ...steps.slice(0, at),
        { ...first, words: first.words.slice(0, extra) },
      ]
      if (wordsRotationText(joined([...setup, ...round])) === text)
        return { ...own, setup }
    }
  }
  return isSetup(steps)
    ? { kind: 'setup', setup: steps, without: [], steps }
    : { kind: 'own', setup: [], without: [], steps }
}

/** What a first round asks of its player to learn, a share of the DPS it has to be worth */
const MORE_COST = 0.01
/** Played once before a rotation that goes on for a whole fight, it has to do more than that */
export const SETUP_COST = 0.02
export const SETUP_WORD = 0.002
const OWN_WORD = 0.0005

/** What more than the rotation itself costs its player, but for the Skills it goes on from */
export function learningCost(
  opener: readonly RotationWordStep[],
  rotation: readonly RotationWordStep[]
) {
  if (!wordsIn(opener)) return 0
  const { kind, setup, steps } = openerParts(opener, rotation)
  if (kind === 'own') return MORE_COST + OWN_WORD * wordsIn(steps)
  const more = wordsIn(setup) - missingSkills(rotation).length
  if (more <= 0) return 0
  return (kind === 'setup' ? SETUP_COST : MORE_COST) + SETUP_WORD * more
}
