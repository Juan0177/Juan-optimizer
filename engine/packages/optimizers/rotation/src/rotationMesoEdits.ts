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
import { fieldHits, visitHits } from './rotationEdits'
import { plungesOf } from './rotationKit'
import { repeatOf } from './rotationWordParts'

const isBurstWord = (word: string) => /^Q(?![a-z])/i.test(word)

/** Waits tuned by these much: seconds, or frames for a wait written in frames */
const WAIT_STEPS = [0.2, 0.5, 1]
const WAIT_FRAME_STEPS = [12, 30, 60]

const group = (times: number, words: readonly string[]) =>
  times === 1 ? [...words] : [`${times}[${words.join(' ')}]`]

/** A Normal Attack string one hit shorter ("N3": "N2"); none for "N1" */
const shorter = (word: string) => {
  const n = /^N([2-6])$/i.exec(word)
  return n ? `N${Number(n[1]) - 1}` : undefined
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
    const g = repeatOf(word)
    if (!g) return
    const { times, motif } = g
    if (times < 2 || motif.some((w) => repeatOf(w))) return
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
 * Two-action words a single edit can't make: a jump and its plunge where the team has a plunger's
 * buff, and a Charged Attack cut short in place of one and its dash ("CA D": "CA[cancel] D",
 * "CA[beacons=2] D")
 */
function atomicPairs(
  words: readonly string[],
  vocabulary: readonly string[],
  plunge: readonly string[] | undefined
): string[][] {
  const out: string[][] = []
  if (plunge && !words.includes(plunge[1]))
    for (let j = 1; j <= words.length; j++)
      if (fieldHits([words[j - 1]]) > 0)
        out.push([...words.slice(0, j), ...plunge, ...words.slice(j)])
  for (const cut of vocabulary)
    if (/^CA\[[^\]]+\] D$/.test(cut))
      words.forEach((word, j) => {
        if (word === 'CA' && words[j + 1] === 'D')
          out.push([
            ...words.slice(0, j),
            ...cut.split(' '),
            ...words.slice(j + 2),
          ])
      })
  return out
}

/** A wait written in a step a little longer or shorter */
export function tunedWaits(words: readonly string[]): string[][] {
  const out: string[][] = []
  words.forEach((word, j) => {
    const w = /^W(\d+(?:\.\d+)?|\.\d+)(f?)$/i.exec(word)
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
 * (`carry`) turn played as one of its templates plays it (`mainPartSuggestions`), groups' last
 * copies cut short, jump-plunges and cancelled Charged Attacks as one, and waits tuned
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
          (best < 0 || visitHits(s) > visitHits(steps[best]))
            ? i
            : best,
        -1
      )
    : -1
  const plunge =
    carry && plunges ? ['J', plungesOf(carry)[1] ?? 'P'] : undefined
  steps.forEach(({ characterKey, words }, i) => {
    if (!words.length) return
    const own = vocabulary[characterKey] ?? []
    if (kinds.attacks) {
      for (const next of splitTails(words)) out.push(withStep(i, next))
      if (i === carryStep)
        for (const next of atomicPairs(words, own, plunge))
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
