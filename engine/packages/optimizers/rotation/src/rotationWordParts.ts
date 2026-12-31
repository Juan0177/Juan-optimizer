import type {
  RotationAction,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { nodeWord, stepSyntax } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'

/** A word (or a visit's words) as the parser reads it, and what is made of that, once asked for */
interface Read extends ReturnType<typeof stepSyntax> {
  parts?: readonly string[]
  plays?: string
  repeat?: { times: number; motif: readonly string[]; inner: string } | null
}
// (bounded: a search reads the same words over and over)
const read = new Map<CharacterKey | undefined, Map<string, Read>>()
const KEPT = 8192
/** Words read as their member's ("E[recast]" is Fischl's recall, "OUT0.8" Mizuki's) */
const syntax = (text: string, characterKey?: CharacterKey) => {
  let own = read.get(characterKey)
  if (!own) read.set(characterKey, (own = new Map()))
  let found = own.get(text)
  if (!found) {
    if (own.size >= KEPT) own.clear()
    found = stepSyntax(text, characterKey)
    own.set(text, found)
  }
  return found
}

/** A figure of a visit, worked out once: a changed rotation has most visits of the one before */
export function perVisit<T>(work: (step: RotationWordStep) => T) {
  const kept = new WeakMap<RotationWordStep, T>()
  return (step: RotationWordStep): T => {
    if (!kept.has(step)) kept.set(step, work(step))
    return kept.get(step)!
  }
}

/** A visit as text: whose it is and its words */
export const visitText = perVisit(
  ({ characterKey, words }) => `${characterKey} ${words.join(' ')}`
)

/** Whether a rotation has this visit */
export function hasVisit(
  steps: readonly RotationWordStep[],
  visit: RotationWordStep
) {
  if (steps.includes(visit)) return true
  const text = visitText(visit)
  return steps.some((own) => visitText(own) === text)
}

/** A word's own words as the parser reads them ("CA[cancel] D": "CA[cancel]", "D"; a group one) */
export function wordParts(
  word: string,
  characterKey?: CharacterKey
): readonly string[] {
  const own = syntax(word, characterKey)
  own.parts ??= own.nodes.flatMap((n) => nodeWord(word, n) ?? [])
  return own.parts
}

const CANCELLED = /\[(?:(?:early_)?cancel(?:=1)?|beacons=\d+)\]$/i

/** Whether a word is a dash or a jump */
export const isCancel = (word: string) => /^[DJ](?![a-z])/i.test(word)

/** A Charged Attack cut short and the dash or jump that does it, one word ("CA[cancel] D") */
function withCancels(words: readonly string[]) {
  const out: string[] = []
  for (const word of words)
    if (isCancel(word) && CANCELLED.test(out[out.length - 1] ?? ''))
      out[out.length - 1] += ` ${word}`
    else out.push(word)
  return out
}

/**
 * A repeat word ("3[N2 CA]", "3N2CA", "2[[Q N1]?/[N2]]"): how many times and its motif's words,
 * as the parser reads them, a cancel kept with its dash ("2[CA[cancel] D]": "CA[cancel] D")
 * (undefined: not one)
 */
export function repeatOf(word: string, characterKey?: CharacterKey) {
  const own = syntax(word, characterKey)
  if (own.repeat === undefined) own.repeat = readRepeat(word, own.nodes)
  return own.repeat ?? undefined
}

function readRepeat(word: string, nodes: Read['nodes']): Read['repeat'] {
  const [node] = nodes
  if (nodes.length !== 1 || node.type !== 'repeat') return null
  const [only] = node.body
  const body =
    node.body.length === 1 && only.type === 'bracket' && !only.group
      ? only.body
      : node.body
  const motif = withCancels(body.flatMap((n) => nodeWord(word, n) ?? []))
  return { times: node.count, motif, inner: motif.join(' ') }
}

/** Words with their repeats played out: "CA CA" and "2[CA]" read the same */
export const playedOut = (words: readonly string[]): string[] =>
  words.flatMap((word) => {
    const repeat = repeatOf(word)
    if (!repeat) return [word]
    const motif = playedOut(repeat.motif)
    return Array.from({ length: repeat.times }, () => motif).flat()
  })

/** …and one word an action ("N1 CA": "N1", "CA") */
export const actionWords = (words: readonly string[]): string[] =>
  withCancels(
    playedOut(words).flatMap((word) =>
      /\s/.test(word) ? wordParts(word) : [word]
    )
  )

/** What a word plays, to tell sorts of changes apart */
const WORD_SORTS: readonly [RegExp, string][] = [
  [/^Q[^/]*\//i, 'filler'],
  [/^N\d/i, 'N'],
  [/^(CA|C\d*F?)(?![a-z])/i, 'CA'],
  [/^[th]?E(?![a-z])/i, 'E'],
  [/^Q(?![a-z])/i, 'Q'],
  [/^(J )?[HL]?P(?![a-z])/i, 'P'],
  [/^[DJ](?![a-z])/i, 'D'],
  [/^W\d/i, 'W'],
]
export const wordSort = (word: string) =>
  repeatOf(word)
    ? 'group'
    : (WORD_SORTS.find(([start]) => start.test(word))?.[1] ?? 'other')

/** About how long an action takes, seconds, by the start of its word */
const ROUGH_SECONDS: readonly [RegExp, number][] = [
  [/^(CA|C\d*F?|[HL]?P)(?![a-z])/i, 0.8],
  [/^J(?![a-z])/i, 0.5],
  [/^D(?![a-z])/i, 0.35],
  [/^[th]?E(?![a-z])/i, 0.8],
  [/^Q(?![a-z])/i, 1.6],
]

/**
 * About how long words take, seconds: only to write a turn about as long as another, or to repeat
 * a combo about as long as the one it replaces (a search tries once more and once less too)
 */
export function roughSeconds(words: readonly string[]): number {
  let seconds = 0
  for (const word of words) {
    const repeat = repeatOf(word)
    const normal = /^N([1-6])/i.exec(word)
    seconds += repeat
      ? repeat.times * roughSeconds(repeat.motif)
      : normal
        ? 0.35 * Number(normal[1])
        : (ROUGH_SECONDS.find(([start]) => start.test(word))?.[1] ?? 0)
  }
  return seconds
}

/** What words play, as the parser reads them (repeats played out, groups' actions included) */
export const wordActions = (
  words: readonly string[],
  characterKey?: CharacterKey
): RotationAction[] => syntax(words.join(' '), characterKey).actions

/** Words without those that play what one before them does ("CA", "C" and "C1": one Charged Attack) */
export function distinctWords(
  words: readonly string[],
  characterKey: CharacterKey
): string[] {
  const seen = new Set<string>()
  return words.filter((word) => {
    const plays = playOf(word, characterKey)
    return !seen.has(plays) && seen.add(plays)
  })
}

/** What a word plays, however it is written */
export function playOf(word: string, characterKey: CharacterKey): string {
  const own = syntax(word, characterKey)
  own.plays ??= JSON.stringify(own.actions, (key, value) =>
    key === 'text' || (key === 'spins' && value === 1) ? undefined : value
  )
  return own.plays
}

/** A Burst among actions, their fallbacks' too ("E?/Q", "EQ/E") */
export const anyBurst = (actions: readonly RotationAction[]): boolean =>
  actions.some((a) => a.kind === 'burst' || anyBurst(a.otherwise ?? []))

/** The Bursts among actions and in their fallbacks, each optional or not (a fallback's is) */
export const burstUses = (
  actions: readonly RotationAction[],
  fallback = false
): { optional: boolean; every?: number; alt?: string }[] =>
  actions.flatMap((a) => [
    ...(a.kind === 'burst'
      ? [
          {
            optional: fallback || !!a.optional,
            every: a.every,
            alt: a.otherwise?.map((x) => x.text).join(' ') || undefined,
          },
        ]
      : []),
    ...burstUses(a.otherwise ?? [], true),
  ])
