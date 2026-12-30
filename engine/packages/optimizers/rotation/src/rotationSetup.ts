import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationCandidate } from './rotationCandidate'
import { CHECKED_OFFSETS } from './rotationClimb'
import type { FightStart, OpenerPlay } from './rotationFirst'
import {
  firstRotationStarts,
  isSkillSetup,
  learningCost,
  missingSkills,
  SETUP_COST,
  SETUP_WORD,
  withoutLoopBack,
  wordsIn,
} from './rotationFirst'
import type { PlayedAtSwaps, RotationObjective } from './rotationPlayed'
import { playedAtSwaps } from './rotationPlayed'
import type { ErPrice } from './rotationSearchEr'
import type { RotationSearchPlayer } from './rotationSearchPool'
import { joined, mainTurn } from './rotationStarts'
import { rotationWorth } from './rotationWorth'

/** The rotations a fight's beginning is judged by */
const BEGINNING = 2
/**
 * What it lowers the pace by counts so many times: that is what rotations are told apart by, and
 * from another start one takes some rounds more to come to the same pace…
 */
const LOWERS = 3
/** …and more than this is too much whatever it gains */
const MOST_LOWERED = 0.02
/** With builds found for it its pace may be better than with those it is tried with by so much */
const MISJUDGED = 0.015
/** One that gains a fight this much is tried with another that does too… */
const GAINS = 0.002
/** …the best few of them */
const TOGETHER = 3
/** The most promising ones are played at every swap time */
const CHECKED = 6
/** One is worth it where it adds this much to a fight beyond what learning it costs */
const WORTH_IT = 0.001

/** Whether what is played before a rotation is only a setup: its DPS has nothing of how it begins */
export const isSetUpApart = ({ counted, zeroEnergy, fromStart }: FightStart) =>
  !counted && !zeroEnergy && !fromStart

export interface SetupSearch {
  text: string
  members: readonly RotationMember[]
  main: CharacterKey
  start: FightStart
  /** What is played before it now, and its play with that */
  opener?: OpenerPlay
  base: PlayedAtSwaps
  player: Pick<RotationSearchPlayer, 'play'>
  /** How long a fight lasts (s): how it begins counts for its share of that */
  fightSeconds: number
  objective?: RotationObjective
  prices?: Partial<Record<CharacterKey, ErPrice>>
  funded?: Partial<Record<CharacterKey, number>>
  /** Setups tried too: another rotation's */
  like?: readonly string[]
  /** Also looks for those only its pace gains by */
  thorough?: boolean
}

/** What may be set up before a rotation (none: nothing), and its play with that */
export interface Setup {
  opener?: OpenerPlay
  play: RotationCandidate
  /** Its pace with it, as a share of its pace as it begins now */
  pace: number
  /** Whether a fight is better for it at such a pace: with builds found for each it is another */
  isWorth: (pace: number) => boolean
}

const average = (values: readonly number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length

/**
 * What a rotation plays after the main DPS's longest turn, and after the last: begun there, a fight
 * comes to that turn with the others' behind it
 */
const loopEnds = (
  loop: readonly RotationWordStep[],
  main: CharacterKey
): RotationWordStep[][] => {
  const visits = withoutLoopBack(loop)
  const last = visits.map((s) => s.characterKey).lastIndexOf(main)
  return [mainTurn(visits, main), last]
    .filter((at) => at >= 0)
    .map((at) => visits.slice(at + 1))
    .filter((end) => end.length)
}

const without = (
  steps: readonly RotationWordStep[],
  others: readonly RotationWordStep[]
) => steps.filter((s) => others.every((o) => o.characterKey !== s.characterKey))

/**
 * What to play before a rotation counted at the pace it keeps, its Energy full, the most promising
 * first. A rotation may go on from its own end when it starts over (a mark, a summon, a Bond of
 * Life, its supports' turns): its first time round is without that, which its DPS doesn't tell.
 * Each member's Skill is tried before it and the templates' setups, and its own end, alone and two
 * together: by how much less a fight is short of the pace for how it begins, and what that does to
 * the pace.
 */
export async function* setupsFor({
  text,
  members,
  main,
  start,
  opener,
  base,
  player,
  fightSeconds,
  objective,
  prices,
  funded,
  like = [],
  thorough,
}: SetupSearch): AsyncGenerator<Setup> {
  const loop = rotationWords(text, members)
  const wordsOf = (own: string) => withoutLoopBack(rotationWords(own, members))
  const textOf = (steps: readonly RotationWordStep[]) =>
    wordsRotationText(steps)
  const now = textOf(wordsOf(opener?.text ?? ''))
  const missing = missingSkills(loop)
  const tails = loopEnds(loop, main)
  const worth = rotationWorth(base.score, {
    prices,
    funded,
    needs: base.score.er,
  })
  const known = new Set(base.warnings)

  /** The share of a fight it is short of its pace by, for how it begins (what is before it too) */
  const shortBy = async (own: string, swapOffset = 0) => {
    const rotations = own ? BEGINNING + 1 : BEGINNING
    const score = await player.play({
      text,
      opener: { text: own, counted: !!own },
      swapOffset,
      samples: 1,
      rotations,
      least: Number.POSITIVE_INFINITY,
    })
    if (!score) return 1
    const share = Math.min(1, (score.time * rotations) / fightSeconds)
    return share * (1 - score.dps / base.score.dps)
  }
  const atOwn = async (own: string) => {
    const score = await player.play({ text, opener: { text: own }, samples: 1 })
    return score ? worth.dps(score) / worth.dps(base.score) : 0
  }
  /** What it does at its pace, as a share of what it does as it begins now */
  const paceOf = ({ score, play }: PlayedAtSwaps) => {
    const value = (s: typeof score) => worth.dps(s) / (s.objective ?? s.dps)
    return (
      (play.estimate * value(score)) / (base.play.estimate * value(base.score))
    )
  }
  /** What the loop ends with is known: what is played before that is to be learned on top of it */
  const costOf = (own: string) => {
    const steps = wordsOf(own)
    const tail = tails.find(
      (tail) => textOf(steps.slice(-tail.length)) === textOf(tail)
    )
    if (!tail) return learningCost(steps, loop)
    const known = joined([...without(missing, tail), ...tail])
    const more = wordsIn(steps) - wordsIn(known)
    return learningCost(known, loop) + SETUP_WORD * Math.max(0, more)
  }
  const worthOf = (own: string, short: number, pace = 1) =>
    (pace < 1 ? 1 - LOWERS * (1 - pace) : pace) *
    (1 - short) *
    (1 - (own === now ? 0 : costOf(own)))
  const atBest = (pace: number) => Math.max(pace, Math.min(1, pace + MISJUDGED))

  const shortNow = await shortBy(now)
  // (it begins about as it goes on: there is less to gain than one costs to learn)
  if (!thorough && shortNow <= SETUP_COST) return

  const tried = new Map<string, { short: number; pace?: number }>()
  const tryAll = async (setups: readonly (readonly RotationWordStep[])[]) => {
    const texts = [...new Set(setups.map(textOf))].filter(
      (own) => own !== now && !tried.has(own)
    )
    await Promise.all(
      texts.map(async (own) => {
        const [short, pace] = await Promise.all([
          shortBy(own),
          thorough ? atOwn(own) : undefined,
        ])
        tried.set(own, { short, pace })
      })
    )
  }
  const starts = firstRotationStarts(loop, start, members, like)
  const skills = [
    [],
    ...starts,
    // (what it always goes on from, last)
    ...(missing.length
      ? starts.map((own) => {
          const others = without(own, missing)
          return joined([...others, ...without(own, others)])
        })
      : []),
  ].filter(isSkillSetup)
  // (also after a Skill: where the main DPS's turn ends with the one it begins on, the others'
  // turns gain nothing without that)
  const ends = tails.flatMap((tail) =>
    skills.map((own) => {
      const first = [...without(own, tail), ...tail]
      return joined([...without(missing, first), ...first])
    })
  )
  const isEnd = new Set(ends.map(textOf))
  await tryAll([...skills, ...ends])
  const good = [...tried]
    .filter(([own, { short }]) => own && shortNow - short > GAINS)
    .sort(([, a], [, b]) => a.short - b.short)
    .slice(0, TOGETHER)
    .map(([own]) => wordsOf(own))
  await tryAll(
    good
      .filter((a) => !isEnd.has(textOf(a)))
      .flatMap((a) =>
        good.flatMap((b) => {
          const more = without(b, a)
          const both = joined([...a, ...more])
          const fits = isEnd.has(textOf(b))
            ? more.length === b.length
            : more.length && isSkillSetup(both)
          return fits ? [both] : []
        })
      )
  )
  const promising = [...tried]
    .map(([own, { short, pace = 1 }]) => ({
      own,
      short,
      worth: worthOf(own, short, atBest(pace)),
    }))
    .filter((one) => one.worth > 1 - shortNow + WORTH_IT)
    .sort((a, b) => b.worth - a.worth)
    .slice(0, CHECKED)
  const others = CHECKED_OFFSETS.filter((offset) => offset)
  const shortAt = async (own: string, short: number) =>
    average([
      short,
      ...(await Promise.all(others.map((offset) => shortBy(own, offset)))),
    ])
  let nowAt: Promise<number> | undefined
  for (const { own, short } of promising) {
    const setup = own ? { text: own, counted: false } : undefined
    const paced = await playedAtSwaps(
      player,
      { text, opener: setup ?? { text: '' } },
      objective
    )
    if (!paced?.warnings.every((w) => known.has(w))) continue
    nowAt ??= shortAt(now, shortNow)
    const [with_, as] = await Promise.all([shortAt(own, short), nowAt])
    const pace = paceOf(paced)
    const isWorth = (built: number) =>
      built > 1 - MOST_LOWERED && worthOf(own, with_, built) > 1 - as + WORTH_IT
    if (isWorth(atBest(pace)))
      yield { opener: setup, play: paced.play, pace, isWorth }
  }
}
