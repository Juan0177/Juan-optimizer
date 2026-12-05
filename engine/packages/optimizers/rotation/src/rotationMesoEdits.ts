import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import {
  mainPartSuggestions,
  rotationWords,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationEditKinds } from './rotationEdits'
import { fieldHits } from './rotationEdits'

const GROUP = /^(\d+)\[(.*)\]$/

const isBurstWord = (word: string) => /^Q(?![a-z])/i.test(word)

/** The most times a search repeats a group */
const MOST_REPEATS = 20

/** A main DPS's combos a search tries in place of its repeated one, at the same hits */
const CARRY_MOTIFS = [
  ['N1', 'CA', 'D'],
  ['N2', 'CA', 'D'],
  ['N3', 'CA', 'D'],
  ['N4', 'D'],
  ['N5', 'D'],
]
const PLUNGE_MOTIF = ['J', 'HP']

/** Waits tuned by these much: seconds, or frames for a wait written in frames */
const WAIT_STEPS = [0.2, 0.5, 1]
const WAIT_FRAME_STEPS = [12, 30, 60]

const groupWords = (inner: string) => inner.split(/\s+/).filter(Boolean)

/**
 * About how long an action takes, seconds: only to repeat another combo about as long as the one
 * it replaces (the search tries once more and once less too)
 */
function roughSeconds(words: readonly string[]): number {
  let seconds = 0
  for (const word of words) {
    const g = GROUP.exec(word)
    if (g) seconds += Number(g[1]) * roughSeconds(groupWords(g[2]))
    else {
      const normal = /^N([1-6])/i.exec(word)
      seconds += normal
        ? 0.35 * Number(normal[1])
        : /^(CA|C\d*F?|[HL]?P)(?![a-z])/i.test(word)
          ? 0.8
          : /^J(?![a-z])/i.test(word)
            ? 0.5
            : /^D(?![a-z])/i.test(word)
              ? 0.35
              : 0
    }
  }
  return seconds
}

const group = (times: number, words: readonly string[]) =>
  times === 1 ? [...words] : [`${times}[${words.join(' ')}]`]

/** A Normal Attack string one hit shorter ("N3": "N2"); none for "N1" */
const shorter = (word: string) => {
  const n = /^N([2-6])$/i.exec(word)
  return n ? `N${Number(n[1]) - 1}` : undefined
}

/** A step's words with each run of a repeated motif written as a group ("N1 CA N1 CA": "2[N1 CA]") */
export function wrapRepeats(words: readonly string[]): string[][] {
  const out: string[][] = []
  for (let length = 1; length <= 4; length++)
    for (let at = 0; at + 2 * length <= words.length; at++) {
      const motif = words.slice(at, at + length)
      if (
        !motif.some((w) => fieldHits([w]) > 0) ||
        motif.some((w) => GROUP.test(w))
      )
        continue
      let times = 1
      while (
        words
          .slice(at + times * length, at + (times + 1) * length)
          .join(' ') === motif.join(' ')
      )
        times++
      if (times < 2) continue
      out.push([
        ...words.slice(0, at),
        `${times}[${motif.join(' ')}]`,
        ...words.slice(at + times * length),
      ])
      at += times * length - 1
    }
  return out
}

/**
 * A repeated group's last copy cut short: once less and its motif without its last word or with
 * its Normal Attack a hit shorter ("3[N3 CA]": "2[N3 CA] N3", "2[N3 CA] N2 CA"), and the group
 * with the motif's first Normal Attack a hit shorter after it ("3[N3 CA] N2") — a buff or
 * infusion that ends inside the last copy is then not wasted
 */
export function splitTails(words: readonly string[]): string[][] {
  const out: string[][] = []
  words.forEach((word, j) => {
    const g = GROUP.exec(word)
    if (!g) return
    const times = Number(g[1])
    const motif = groupWords(g[2])
    if (times < 2 || motif.some((w) => GROUP.test(w))) return
    const replace = (as: string[]) => {
      const next = [...words.slice(0, j), ...as, ...words.slice(j + 1)]
      if (next.join(' ') !== words.join(' ')) out.push(next)
    }
    const first = motif.findIndex((w) => shorter(w))
    const cutFirst =
      first < 0
        ? undefined
        : motif.map((w, i) => (i === first ? shorter(w)! : w))
    if (motif.length > 1)
      replace([...group(times - 1, motif), ...motif.slice(0, -1)])
    if (cutFirst) {
      replace([...group(times - 1, motif), ...cutFirst])
      replace([word, cutFirst[first]])
    }
  })
  return out
}

/**
 * The main DPS's combos the search tries in place of its repeated group: the usual motifs (and a
 * plunge when the team has a plunger's buff), each repeated about as long as the group
 * (`roughSeconds`) and once more or less, of the words its vocabulary has
 */
function motifSwaps(
  words: readonly string[],
  vocabulary: readonly string[],
  plunges: boolean
): string[][] {
  const out: string[][] = []
  const motifs = [...CARRY_MOTIFS, ...(plunges ? [PLUNGE_MOTIF] : [])].filter(
    (m) =>
      m.every(
        (w) => vocabulary.includes(w) || (plunges && PLUNGE_MOTIF.includes(w))
      )
  )
  words.forEach((word, j) => {
    const g = GROUP.exec(word)
    if (!g) return
    const inner = groupWords(g[2])
    const seconds = roughSeconds([word])
    for (const motif of motifs) {
      if (motif.join(' ') === inner.join(' ')) continue
      const times = Math.max(1, Math.round(seconds / roughSeconds(motif)))
      for (const n of new Set([times - 1, times, times + 1]))
        if (n >= 1 && n <= MOST_REPEATS)
          out.push([
            ...words.slice(0, j),
            ...group(n, motif),
            ...words.slice(j + 1),
          ])
    }
  })
  return out
}

/**
 * Two-action words a single edit can't make: a jump and its plunge where the team has a plunger's
 * buff, and a cancelled Charged Attack in place of one and its dash ("CA D": "CA[cancel] D")
 */
function atomicPairs(
  words: readonly string[],
  vocabulary: readonly string[],
  plunges: boolean
): string[][] {
  const out: string[][] = []
  if (plunges && !words.includes('HP'))
    for (let j = 1; j <= words.length; j++)
      if (fieldHits([words[j - 1]]) > 0)
        out.push([...words.slice(0, j), ...PLUNGE_MOTIF, ...words.slice(j)])
  if (vocabulary.includes('CA[cancel] D'))
    words.forEach((word, j) => {
      if (word === 'CA' && words[j + 1] === 'D')
        out.push([
          ...words.slice(0, j),
          'CA[cancel]',
          'D',
          ...words.slice(j + 2),
        ])
    })
  return out
}

/** A wait written in a step a little longer or shorter */
export function tunedWaits(words: readonly string[]): string[][] {
  const out: string[][] = []
  words.forEach((word, j) => {
    const w = /^W(\d+(?:\.\d+)?)(f?)$/i.exec(word)
    if (!w) return
    const at = Number(w[1])
    const frames = !!w[2]
    for (const step of frames ? WAIT_FRAME_STEPS : WAIT_STEPS)
      for (const next of [at - step, at + step]) {
        if (frames ? next < 1 : next < 0.1) continue
        const text = frames
          ? `W${Math.round(next)}f`
          : `W${Math.round(next * 10) / 10}`
        out.push([...words.slice(0, j), text, ...words.slice(j + 1)])
      }
  })
  return out
}

/**
 * Compound changes a rotation's single edits can't make, in one step each: the main DPS's
 * (`carry`) turn played as one of its templates plays it (`mainPartSuggestions`) or with its
 * repeated combo swapped for another, repeats wrapped into groups and groups' last copies cut
 * short, jump-plunges and cancelled Charged Attacks as one, and waits tuned
 */
export function mesoEdits(
  steps: readonly RotationWordStep[],
  {
    carry,
    members,
    vocabulary,
    kinds,
    plunges,
  }: {
    carry: CharacterKey | undefined
    members: readonly RotationMember[]
    vocabulary: Partial<Record<CharacterKey, string[]>>
    kinds: RotationEditKinds
    /** The team has a plunger's buff (Xianyun's): a jump-plunge combo is worth trying */
    plunges: boolean
  }
): RotationWordStep[][] {
  const out: RotationWordStep[][] = []
  const withStep = (i: number, words: string[]) =>
    steps.map((s, j) => (j === i ? { ...s, words } : s))
  const carryStep = carry
    ? steps.reduce<number>(
        (best, s, i) =>
          s.characterKey === carry &&
          (best < 0 || fieldHits(s.words) > fieldHits(steps[best].words))
            ? i
            : best,
        -1
      )
    : -1
  steps.forEach(({ characterKey, words }, i) => {
    if (!words.length) return
    const own = vocabulary[characterKey] ?? []
    if (kinds.attacks) {
      for (const next of [...wrapRepeats(words), ...splitTails(words)])
        out.push(withStep(i, next))
      if (i === carryStep)
        for (const next of [
          ...motifSwaps(words, own, plunges),
          ...atomicPairs(words, own, plunges),
        ])
          out.push(withStep(i, next))
    }
    if (kinds.actions)
      for (const next of tunedWaits(words)) out.push(withStep(i, next))
  })
  if (kinds.attacks && carry && carryStep >= 0) {
    const { name, words } = steps[carryStep]
    // (a template's turn without the Burst this one has: the Burst kept, at its end)
    const bursts = words.filter(isBurstWord)
    for (const part of mainPartSuggestions(carry)) {
      const [parsed] = rotationWords(`${name} ${part}`, members)
      if (parsed?.characterKey !== carry || !parsed.words.length) continue
      out.push(
        withStep(
          carryStep,
          parsed.words.some(isBurstWord)
            ? parsed.words
            : [...parsed.words, ...bursts]
        )
      )
    }
  }
  return out
}
