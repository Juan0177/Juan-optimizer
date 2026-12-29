import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationMove } from './rotationCandidate'
import {
  countAdjacentSameMember,
  hasBurst,
  memberWords,
  visitWord,
} from './rotationEdits'
import { pressesApart } from './rotationKit'
import type { RotationParts } from './rotationStarts'
import { combosAfter, looped, MOST_REPEATS, mainTurn } from './rotationStarts'
import {
  actionWords,
  isCancel,
  repeatOf,
  roughSeconds,
  wordSort,
} from './rotationWordParts'
import { wrapped } from './rotationWriting'

/*
 * The rotations a whole visit to the field away, which no change of single words reaches
 */

type Visits = readonly RotationWordStep[]

/** What a change makes of a rotation's visits, its loop back aside */
interface VisitMove {
  sort: string
  /** Whose visit it changes */
  whose: CharacterKey
  visits: Visits
}

/** A visit's words in two */
type Halves = [head: string[], tail: string[]]

/** A repeated group this many times more or fewer (once more or less is an edit of its own) */
const REPEAT_STEPS = [-4, -3, -2, 2, 3, 4]
/** Sorts of words a turn attacks with */
const ATTACKS = /^(N|CA|P|D)$/
/** Places the main DPS's turn may be broken off at, at most: evenly spread over it */
const MOST_BREAKS = 6

/** A list with other items (or none) in place of the one at `at` */
const instead = <T>(list: readonly T[], at: number, ...items: T[]): T[] => [
  ...list.slice(0, at),
  ...items,
  ...list.slice(at + 1),
]

const withWords = (visits: Visits, at: number, words: readonly string[]) =>
  instead(visits, at, { ...visits[at], words: [...words] })

const cutAt = (words: readonly string[], cut: number): Halves => [
  words.slice(0, cut),
  words.slice(cut),
]

/** How many Skills and Bursts a visit starts with */
const leadLength = (words: readonly string[]) => {
  const at = words.findIndex((word) => !visitWord(word))
  return at < 0 ? words.length : at
}

/** A visit in two with a Skill or Burst in each, every way ("E N1 Q": "E" and "N1 Q", …) */
const halves = (words: readonly string[]) =>
  words
    .map((_, cut) => cutAt(words, cut))
    .filter((parts) => parts.every((part) => part.some(visitWord)))

/** A turn in two where one of its combos ends, a few ways ("E 2[N3 D]": "E N3" and "N3 D") */
function brokenOff(words: readonly string[]): Halves[] {
  const actions = actionWords(words)
  const sorts = actions.map(wordSort)
  const goesOn = (i: number) =>
    sorts[i] === 'P' ||
    (sorts[i] === 'D' && sorts[i + 1] !== 'P') ||
    (sorts[i] === 'CA' && sorts[i - 1] === 'N')
  const ends = [...actions.keys()].filter((i) => i > 0 && !goesOn(i))
  const every = Math.ceil(ends.length / MOST_BREAKS)
  return ends
    .filter((_, i) => i % every === 0)
    .map((end) => {
      const [head, tail] = cutAt(actions, end)
      // (the swap cancels the last attack as its dash did)
      if (isCancel(head[head.length - 1])) head.pop()
      return [wrapped(head), wrapped(tail)]
    })
}

/** Whether a member has a Burst in another of its visits: one more would wait out its cooldown */
const burstsElsewhere = (visits: Visits, at: number) =>
  hasBurst(memberWords(instead(visits, at), visits[at].characterKey))

/** A support's visit as another of its visits, the main DPS's turn as another of its turns */
function otherVisits(
  visits: Visits,
  turn: number,
  { main, visits: usual, turns, skilled }: RotationParts
): VisitMove[] {
  return visits.flatMap(({ characterKey, words }, i) => {
    const isTurn = i === turn
    const others = isTurn
      ? [...turns, ...skilled.map(([first]) => first)]
      : characterKey === main
        ? []
        : (usual.get(characterKey) ?? [])
    const mayBurst = !burstsElsewhere(visits, i)
    return others
      .filter(
        (other) =>
          other.words.join(' ') !== words.join(' ') &&
          (mayBurst || !hasBurst(other.words))
      )
      .map((other) => ({
        sort: isTurn ? 'turn' : 'visit',
        whose: characterKey,
        visits: withWords(visits, i, other.words),
      }))
  })
}

/** A repeated combo a few times more or fewer */
const otherRepeats = (visits: Visits): VisitMove[] =>
  visits.flatMap(({ characterKey, words }, i) =>
    words.flatMap((word, j) => {
      const group = repeatOf(word)
      if (!group) return []
      return REPEAT_STEPS.map((more) => group.times + more)
        .filter((times) => times > 1 && times <= MOST_REPEATS)
        .map((times) => ({
          sort: 'repeats',
          whose: characterKey,
          visits: withWords(
            visits,
            i,
            instead(words, j, `${times}[${group.inner}]`)
          ),
        }))
    })
  )

/** The main DPS's turn with another lead, or with another combo after its own */
function otherTurns(
  visits: Visits,
  turn: number,
  parts: RotationParts
): VisitMove[] {
  const { main, leads } = parts
  const { words } = visits[turn]
  const [lead, combo] = cutAt(words, leadLength(words))
  const mayBurst = !burstsElsewhere(visits, turn)
  return [
    ...leads
      .filter((other) => mayBurst || !hasBurst(other.words))
      .map((other) => ({
        sort: 'lead',
        whose: main,
        visits: withWords(visits, turn, [...other.words, ...combo]),
      })),
    ...combosAfter(lead, parts).map((other) => ({
      sort: 'combo',
      whose: main,
      visits: withWords(visits, turn, [...lead, ...other.words]),
    })),
  ]
}

/**
 * A support on the field in the middle of the main DPS's turn: for its visit, for half of it, or
 * for its Skill once more
 */
function inTheTurn(
  visits: Visits,
  turn: number,
  { main }: RotationParts
): VisitMove[] {
  const breaks = brokenOff(visits[turn].words)
  return visits.flatMap((step, i) => {
    const { characterKey, words } = step
    if (characterKey === main) return []
    const skill = words.find((word) => wordSort(word) === 'E')
    const ways: { goes: string[]; stays: string[] }[] = [
      { goes: words, stays: [] },
      ...(skill ? [{ goes: [skill], stays: words }] : []),
      ...halves(words).flatMap(([head, tail]) => [
        { goes: head, stays: tail },
        { goes: tail, stays: head },
      ]),
    ]
    return ways.flatMap(({ goes, stays }) => {
      const others = stays.length
        ? withWords(visits, i, stays)
        : instead(visits, i)
      const at = others.indexOf(visits[turn])
      return breaks.map(([head, tail]) => ({
        sort: 'between',
        whose: characterKey,
        visits: instead(
          others,
          at,
          { ...visits[turn], words: head },
          { ...step, words: goes },
          { ...visits[turn], words: tail }
        ),
      }))
    })
  })
}

/**
 * A visit in two, one half of it anywhere else: a support's Skill sooner or its Burst later, the
 * main DPS's first Skill before the supports (its turn itself stays whole)
 */
function inTwo(visits: Visits, { main }: RotationParts): VisitMove[] {
  return visits.flatMap((step, i) => {
    const { characterKey, words } = step
    const isMain = characterKey === main
    const sort = isMain ? 'sooner' : 'split'
    const cuts = isMain
      ? words.slice(1, leadLength(words) + 1).map((_, k) => cutAt(words, k + 1))
      : halves(words)
    const places = [...visits.keys(), visits.length].filter(
      (at) => at !== i && at !== i + 1
    )
    return cuts.flatMap(([head, tail]) =>
      places.flatMap((at) => {
        const apart = (goes: string[], stays: string[]) => {
          const others = withWords(visits, i, stays)
          others.splice(at, 0, { ...step, words: goes })
          return { sort, whose: characterKey, visits: others }
        }
        return isMain
          ? [apart(head, tail)]
          : [apart(head, tail), apart(tail, head)]
      })
    )
  })
}

/** Two of a member's visits as one: where the later one is, a support's where the first is too */
function asOne(visits: Visits, { main }: RotationParts): VisitMove[] {
  return visits.flatMap(({ characterKey, words }, i) =>
    visits.flatMap((other, j) => {
      if (j <= i || other.characterKey !== characterKey) return []
      const both = [...words, ...other.words]
      const later = instead(withWords(visits, j, both), i)
      const sooner = instead(withWords(visits, i, both), j)
      return (characterKey === main ? [later] : [later, sooner]).map(
        (joined) => ({ sort: 'join', whose: characterKey, visits: joined })
      )
    })
  )
}

/**
 * A member's Skill pressed at the end of a visit and again when it is back, where its kit's second
 * press still counts then (`pressesApart`). Either press alone leaves the rotation worse off, so no
 * two changes in a row reach this.
 */
function pressedApart(visits: Visits): VisitMove[] {
  return visits.flatMap((step, i) => {
    const { characterKey } = step
    const after = [...visits.slice(i + 1), ...visits.slice(0, i)]
    const back = after.find((other) => other.characterKey === characterKey)
    if (!back || !pressesApart(characterKey)) return []
    const others = ({ words }: RotationWordStep) =>
      words.filter((word) => wordSort(word) !== 'E')
    const pressed = new Map([
      [step, [...others(step), 'E']],
      [back, ['E', ...others(back)]],
    ])
    return [
      {
        sort: 'presses',
        whose: characterKey,
        visits: visits.map((visit) => ({
          ...visit,
          words: pressed.get(visit) ?? visit.words,
        })),
      },
    ]
  })
}

/**
 * The rotations a whole visit away: a support's played another way, the main DPS's turn as another
 * of its turns or with another lead or combo, a repeated combo a few times more or fewer, a
 * support's visit in the middle of the main DPS's turn, a visit in two, two of one member's as one,
 * a Skill's two presses in two visits
 */
export function partMoves(
  steps: readonly RotationWordStep[],
  parts: RotationParts
): RotationMove[] {
  const loops = !steps[steps.length - 1]?.words.length
  const visits = steps.slice(0, loops ? -1 : undefined)
  const turn = mainTurn(visits, parts.main)
  const most = countAdjacentSameMember(steps, loops)
  return [
    ...otherVisits(visits, turn, parts),
    ...otherRepeats(visits),
    ...(turn < 0
      ? []
      : [
          ...otherTurns(visits, turn, parts),
          ...inTheTurn(visits, turn, parts),
        ]),
    ...inTwo(visits, parts),
    ...asOne(visits, parts),
    ...pressedApart(visits),
  ]
    .map(({ sort, whose, visits: made }) => ({
      steps: loops ? looped(made) : [...made],
      sort,
      place: whose,
    }))
    .filter((move) => countAdjacentSameMember(move.steps, loops) <= most)
}

/** Whether a word only attacks, a repeated group all through */
const attacks = (word: string): boolean =>
  repeatOf(word)?.motif.every(attacks) ?? ATTACKS.test(wordSort(word))

/** Where a turn attacks, from where to where: its repeated groups, and between two other words */
function attacksIn(words: readonly string[]): [from: number, to: number][] {
  const spans = words.flatMap((word, at): [number, number][] =>
    repeatOf(word) ? [[at, at + 1]] : []
  )
  let from = 0
  for (const [at, word] of [...words, ''].entries()) {
    if (attacks(word)) continue
    if (at - from > 1) spans.push([from, at])
    from = at + 1
  }
  return spans
}

/**
 * The main DPS's turn with a repeated combo of it, or all it attacks with between two Skills, as a
 * combo of its kit's: for about as long and once less, and what is around that as it was. Its best
 * combo is seldom a few changes of words away
 */
export function comboMoves(
  steps: readonly RotationWordStep[],
  { main, combos, mixed }: RotationParts
): RotationMove[] {
  const turn = mainTurn(steps, main)
  if (turn < 0) return []
  const { words } = steps[turn]
  return attacksIn(words).flatMap(([from, to]) => {
    const own = words.slice(from, to)
    const seconds = roughSeconds(own)
    const inner = own.length === 1 ? repeatOf(own[0])?.inner : undefined
    return [...combos, ...mixed].flatMap((combo) => {
      const first = combo.words.slice(0, -1)
      const other = repeatOf(combo.words[combo.words.length - 1])
      if (!other || (!first.length && other.inner === inner)) return []
      const times = Math.round(
        (seconds - roughSeconds(first)) / roughSeconds(other.motif)
      )
      return [times, times - 1]
        .filter((n) => n > 0 && n <= MOST_REPEATS)
        .map((n) => ({
          sort: 'motif',
          place: main,
          steps: withWords(steps, turn, [
            ...words.slice(0, from),
            ...first,
            ...(n > 1 ? [`${n}[${other.inner}]`] : other.motif),
            ...words.slice(to),
          ]),
        }))
    })
  })
}

/**
 * A rotation with the main DPS's turn of another in place of its own: the whole of it, and only
 * what follows its Skill and Burst
 */
export function withTurnOf(
  steps: readonly RotationWordStep[],
  other: readonly RotationWordStep[],
  main: CharacterKey
): RotationWordStep[][] {
  const [at, from] = [mainTurn(steps, main), mainTurn(other, main)]
  if (at < 0 || from < 0) return []
  const [own, turn] = [steps[at].words, other[from].words]
  return [
    turn,
    [...own.slice(0, leadLength(own)), ...turn.slice(leadLength(turn))],
  ].map((words) => withWords(steps, at, words))
}
