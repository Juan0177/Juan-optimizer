import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import { oneStrings } from './rotationKit'
import {
  actionWords,
  hasVisit,
  visitText,
  wordActions,
} from './rotationWordParts'

/*
 * How a search writes the visits it makes: what plays the same reads the same, however it came to it
 */

/** The most times the parser repeats a group, and the most words one has here */
const MOST_REPEATS = 20
const MOST_MOTIF = 8
/**
 * What a group's brackets count as, in words, and what one that starts with no attack does more:
 * "E N1 CA E 2[N1 CA]" reads better than "2[E N1 CA] N1 CA"
 */
const BRACKETS = 0.5
const NO_COMBO = 1.1

const FIELD = new Set(['normal', 'charged', 'plunge'])
const attacks = (word: string) =>
  wordActions([word]).some((a) => FIELD.has(a.kind))

// (bounded: a search writes the same visits over and over)
const written = new Map<string, readonly string[]>()
const KEPT = 8192

const WAIT = /^(W|OUT)(\d+(?:\.\d+)?|\.\d+)(f?)$/i

/** Waits in a row as one ("W4.5 W0.5": "W5", "OUT0.8 OUT0.8": "OUT1.6"), of seconds or of frames */
function oneWaits(words: readonly string[]): string[] {
  const out: string[] = []
  for (const word of words) {
    const wait = WAIT.exec(word)
    const last = wait && WAIT.exec(out[out.length - 1] ?? '')
    if (last && last[1] === wait[1] && last[3] === wait[3])
      out[out.length - 1] =
        `${wait[1]}${Math.round((+last[2] + +wait[2]) * 100) / 100}${wait[3]}`
    else out.push(word)
  }
  return out
}

/**
 * Words written the shortest way, repeated combos as groups ("N3 CA N3 CA E N3 CA":
 * "2[N3 CA] E N3 CA"), none in another: what plays the same reads the same, however a search came
 * to it
 */
export function wrapped(words: readonly string[]): string[] {
  const all = oneWaits(actionWords(words))
  const key = all.join(' ')
  const known = written.get(key)
  if (known) return [...known]
  const count = all.length
  const cost = new Array<number>(count + 1).fill(0)
  const group = new Array<{ length: number; times: number } | undefined>(count)
  // (how many words from here on are the same as those a motif's length further on)
  const alike = Array.from({ length: MOST_MOTIF + 1 }, () => 0)
  // (where the second copy of the first combo repeated from here on ends: a group with that among
  // its copies, "2[E N1 CA N1 CA]", would hold another)
  let repeated = Number.POSITIVE_INFINITY
  for (let at = count - 1; at >= 0; at--) {
    cost[at] = 1 + cost[at + 1]
    for (let length = 1; length <= MOST_MOTIF; length++) {
      alike[length] = all[at] === all[at + length] ? alike[length] + 1 : 0
      const most = Math.min(
        MOST_REPEATS,
        1 + Math.floor(alike[length] / length)
      )
      if (
        most < 2 ||
        at + 2 * length >= repeated ||
        !all.slice(at, at + length).some(attacks)
      )
        continue
      repeated = Math.min(repeated, at + 2 * length)
      const asGroup = length + BRACKETS + (attacks(all[at]) ? 0 : NO_COMBO)
      for (let times = most; times > 1; times--) {
        const own = asGroup + cost[at + times * length]
        if (own > cost[at] || (own === cost[at] && group[at])) continue
        cost[at] = own
        group[at] = { length, times }
      }
    }
  }
  const out: string[] = []
  for (let at = 0; at < count; ) {
    const { length, times } = group[at] ?? { length: 1, times: 1 }
    const motif = all.slice(at, at + length).join(' ')
    out.push(times > 1 ? `${times}[${motif}]` : motif)
    at += times * length
  }
  if (written.size >= KEPT) written.clear()
  written.set(key, out)
  return [...out]
}

// (bounded: a search makes the same visits over and over)
const visits = new Map<string, readonly string[]>()

/** Steps with each visit that is none of `before`'s written so */
export const wrappedVisits = (
  steps: readonly RotationWordStep[],
  before: readonly RotationWordStep[]
): RotationWordStep[] =>
  steps.map((step) => {
    if (hasVisit(before, step)) return step
    const text = visitText(step)
    let words = visits.get(text)
    if (!words) {
      if (visits.size >= KEPT) visits.clear()
      words = wrapped(oneStrings(step.words, step.characterKey))
      visits.set(text, words)
    }
    return { ...step, words: [...words] }
  })
