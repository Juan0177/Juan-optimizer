import type { RotationAction } from '@genshin-optimizer/engine/sim'
import { nodeWord, stepSyntax } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'

// (bounded: a search reads the same words over and over)
const read = new Map<string, ReturnType<typeof stepSyntax>>()
const KEPT = 4096
/** Words read as their member's ("E[recast]" is Fischl's recall, "OUT0.8" Mizuki's) */
const syntax = (text: string, characterKey?: CharacterKey) => {
  const key = `${characterKey ?? ''}\u0000${text}`
  let found = read.get(key)
  if (!found) {
    if (read.size >= KEPT) read.clear()
    found = stepSyntax(text, characterKey)
    read.set(key, found)
  }
  return found
}

/** A word's own words as the parser reads them ("CA[cancel] D": "CA[cancel]", "D"; a group one) */
export const wordParts = (word: string, characterKey?: CharacterKey) =>
  syntax(word, characterKey).nodes.flatMap((n) => nodeWord(word, n) ?? [])

const CANCELLED = /\[(?:early_)?cancel(?:=1)?\]$/i
const CANCELS = /^[DJ](?![a-z])/i

/** A cancelled Charged Attack and the dash or jump that cancels it, one word ("CA[cancel] D") */
function withCancels(words: readonly string[]) {
  const out: string[] = []
  for (const word of words)
    if (CANCELS.test(word) && CANCELLED.test(out[out.length - 1] ?? ''))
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
  const { nodes } = syntax(word, characterKey)
  const [node] = nodes
  if (nodes.length !== 1 || node.type !== 'repeat') return undefined
  const [only] = node.body
  const body =
    node.body.length === 1 && only.type === 'bracket' && !only.group
      ? only.body
      : node.body
  const motif = withCancels(body.flatMap((n) => nodeWord(word, n) ?? []))
  return { times: node.count, motif, inner: motif.join(' ') }
}

/** What words play, as the parser reads them (repeats played out, groups' actions included) */
export const wordActions = (
  words: readonly string[],
  characterKey?: CharacterKey
): RotationAction[] => syntax(words.join(' '), characterKey).actions

/** A Burst among actions, their fallbacks' too ("E?/Q", "EQ/E") */
export const anyBurst = (actions: readonly RotationAction[]): boolean =>
  actions.some((a) => a.kind === 'burst' || anyBurst(a.otherwise ?? []))

/** The Bursts among actions and in their fallbacks, each optional or not (a fallback's is) */
export const burstUses = (
  actions: readonly RotationAction[],
  fallback = false
): { optional: boolean; alt?: string }[] =>
  actions.flatMap((a) => [
    ...(a.kind === 'burst'
      ? [
          {
            optional: fallback || !!a.optional,
            alt: a.otherwise?.map((x) => x.text).join(' ') || undefined,
          },
        ]
      : []),
    ...burstUses(a.otherwise ?? [], true),
  ])
