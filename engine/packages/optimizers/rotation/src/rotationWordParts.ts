import type { RotationAction } from '@genshin-optimizer/engine/sim'
import { nodeWord, stepSyntax } from '@genshin-optimizer/engine/sim'

// (bounded: a search reads the same words over and over)
const read = new Map<string, ReturnType<typeof stepSyntax>>()
const KEPT = 4096
const syntax = (text: string) => {
  let found = read.get(text)
  if (!found) {
    if (read.size >= KEPT) read.clear()
    found = stepSyntax(text)
    read.set(text, found)
  }
  return found
}

/** A word's own words as the parser reads them ("CA[cancel] D": "CA[cancel]", "D"; a group one) */
export const wordParts = (word: string) =>
  syntax(word).nodes.flatMap((n) => nodeWord(word, n) ?? [])

/**
 * A repeat word ("3[N2 CA]", "3N2CA", "2[[Q N1]?/[N2]]"): how many times and its motif's words,
 * as the parser reads them (undefined: not one)
 */
export function repeatOf(word: string) {
  const { nodes } = syntax(word)
  const [node] = nodes
  if (nodes.length !== 1 || node.type !== 'repeat') return undefined
  const [only] = node.body
  const body =
    node.body.length === 1 && only.type === 'bracket' && !only.group
      ? only.body
      : node.body
  const motif = body.flatMap((n) => nodeWord(word, n) ?? [])
  return { times: node.count, motif, inner: motif.join(' ') }
}

/** What words play, as the parser reads them (repeats played out, groups' actions included) */
export const wordActions = (words: readonly string[]): RotationAction[] =>
  syntax(words.join(' ')).actions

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
