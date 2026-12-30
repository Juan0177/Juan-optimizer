import type { RotationAction } from './parse'

/** The most times one group is repeated ("4[N5CD]", "4N5CD") */
export const MAX_REPEAT = 20

/** The most actions one step plays, its repeats played out ("20[20[20[N1]]]" is a typo) */
export const MOST_STEP_ACTIONS = 200

/** What is wrong with a piece of a step's text; `skipped`: left out of play (else played otherwise) */
export interface SyntaxProblem {
  from: number
  to: number
  /** Without its member: `"Xx" is not an action (skipped)` */
  message: string
  skipped: boolean
}

interface Range {
  from: number
  to: number
}
export interface ActionNode extends Range {
  type: 'action'
  action: RotationAction
}
/** "4[N5 CD]", "4(N5 CD)", "4N5CD": `body` played `count` times */
export interface RepeatNode extends Range {
  type: 'repeat'
  count: number
  body: SyntaxNode[]
  bodyFrom: number
  bodyTo: number
}
/** "[N1 E]", a group "[Q EEE]?" or a ternary "[Q? EEE : N3]" */
export interface BracketNode extends Range {
  type: 'bracket'
  body: SyntaxNode[]
  /** A ternary's ":" branch */
  otherwise?: SyntaxNode[]
  colon?: number
  /** Played only when its first action is ("[Q EEE]?", a ternary) */
  group: boolean
  ternary: boolean
  /** How long its "?" waits for its first action, as written ("1" in "[Q EEE]?1") */
  patience?: string
  /** Its "]" */
  close: number
}
/** "A/B": "Q?/N3", "EQ/E", "[Q N1]?/[N2]", "(Q / N2 CA)" */
export interface AlternativeNode extends Range {
  type: 'alternative'
  first: SyntaxNode[]
  second: SyntaxNode[]
  slash: number
  /** Across a parenthesis' content ("(Q / N2 CA)"): its word keeps them */
  paren: boolean
  /** The "(" it owns, when its parentheses are its own (not a repeat's, "2(Q/N3)") */
  open?: number
  /** What follows "/" is only a note: the first is played ("N2/N3") */
  noted: boolean
}
export interface NoteNode extends Range {
  type: 'note'
}
/** Text left out (a problem says why) */
export interface ErrorNode extends Range {
  type: 'error'
}
export type SyntaxNode =
  | ActionNode
  | RepeatNode
  | BracketNode
  | AlternativeNode
  | NoteNode
  | ErrorNode

/** A step's actions as written (`nodes`, at their places in its text) and as played (`actions`) */
export interface StepSyntax {
  nodes: SyntaxNode[]
  actions: RotationAction[]
  problems: SyntaxProblem[]
}

/** Waits, Normal Attacks and OUT with their numbers, repeats with their brackets ("W 1.5": "W1.5") */
const joinNumbers = (text: string) =>
  text
    .replace(/(^|[^a-z])(wk|w|n|out) (?=[\d.])/gi, '$1$2')
    .replace(/(^|[\s[(])(\d+) ?([x×]?) ?(?=[[(])/g, '$1$2$3')

/** As written, spaced the parser's way ("[Q N1] ? / [N2]" → "[Q N1]?/[N2]", "W 1.5" → "W1.5") */
export function compactText(text: string) {
  const spaced = text
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\]\s+\?/g, ']?')
    .replace(/([[(])\s+/g, '$1')
    .replace(/\s+([\])])/g, '$1')
  // (a note's own words stay as written: "(out 2 s)")
  return (
    spaced.includes('(')
      ? spaced
          .split(/(\([^()]*\))/)
          .map((part, k) => (k % 2 ? part : joinNumbers(part)))
          .join('')
      : joinNumbers(spaced)
  ).trim()
}

/** Text from `from` to `to` with each of `nodes` in it as `shown` has it (gaps a note left: none) */
function region(
  s: string,
  from: number,
  to: number,
  nodes: readonly SyntaxNode[]
) {
  let out = ''
  let at = from
  for (const node of nodes) {
    if (node.from < at || node.to > to) continue
    const piece = shown(s, node)
    out += s.slice(at, node.from)
    // (what was left out between two words keeps them apart: "N1(note)2[N2]" is not N12)
    if (/[\p{L}\p{N}]$/u.test(out) && /^\d/.test(piece)) out += ' '
    out += piece
    at = node.to
  }
  return out + s.slice(at, to)
}

/** A node as a readout shows it: as played, notes and skipped words left out ('': nothing) */
function shown(s: string, node: SyntaxNode): string {
  switch (node.type) {
    case 'action':
      return s.slice(node.from, node.to)
    case 'note':
    case 'error':
      return ''
    case 'repeat': {
      const body = region(s, node.bodyFrom, node.bodyTo, node.body)
      return body.trim()
        ? `${s.slice(node.from, node.bodyFrom)}${body}${s.slice(node.bodyTo, node.to)}`
        : ''
    }
    case 'bracket': {
      const body = region(s, node.from + 1, node.colon ?? node.close, node.body)
      const otherwise =
        node.colon === undefined
          ? ''
          : region(s, node.colon + 1, node.close, node.otherwise ?? [])
      if (!body.trim()) return ''
      return `[${body}${otherwise.trim() ? ` : ${otherwise}` : ''}]${s.slice(node.close + 1, node.to)}`
    }
    case 'alternative': {
      const own = node.open !== undefined
      const first = region(
        s,
        own ? node.from + 1 : node.from,
        node.slash,
        node.first
      )
      const second = node.noted
        ? ''
        : region(s, node.slash + 1, own ? node.to - 1 : node.to, node.second)
      if (second.trim())
        return own ? `(${first}/${second})` : `${first}/${second}`
      // (no fallback shown: its Skill or Burst still only when ready, "Q / banana" plays Q?)
      const last = node.first[node.first.length - 1]
      const optional =
        !node.noted &&
        last?.type === 'action' &&
        ['skill', 'burst', 'dash'].includes(last.action.kind) &&
        !last.action.optional
      return optional ? `${first.trim()}?` : first
    }
  }
}

/**
 * The actions as a readout shows them, read back as played: notes, skipped words and what they
 * leave empty left out at any depth ("[Q (wait) N1]? banana E" → "[Q N1]? E", "Q/N2(x)CA" →
 * "Q/N2CA", "[Q N1]?/[banana] E" → "[Q N1]? E")
 */
export const shownText = (s: string, nodes: readonly SyntaxNode[]) =>
  compactText(region(s, 0, s.length, nodes))

/** A node as one word of a rotation search ("E", "4[N5 C D]", "[Q N1]?/[N2]"; notes: none) */
export function nodeWord(s: string, node: SyntaxNode): string | undefined {
  switch (node.type) {
    case 'action':
      return node.action.text
    case 'error':
      return s.slice(node.from, node.to)
    case 'note':
      return undefined
    case 'repeat': {
      const [only] = node.body
      const body =
        node.body.length === 1 && only.type === 'bracket' && !only.group
          ? only.body
          : node.body
      return `${node.count}[${body.flatMap((n) => nodeWord(s, n) ?? []).join(' ')}]`
    }
    case 'bracket':
      return node.group
        ? compactText(s.slice(node.from, node.to))
        : `[${node.body.flatMap((n) => nodeWord(s, n) ?? []).join(' ')}]`
    case 'alternative': {
      if (!node.paren) return compactText(s.slice(node.from, node.to))
      // ("(Q / N2 CA)" stays one: without its parentheses CA would not be in the fallback)
      const last =
        node.second[node.second.length - 1] ?? node.first[node.first.length - 1]
      const inner = compactText(s.slice(node.first[0].from, last.to))
      return inner.includes(' ') ? `(${inner})` : inner
    }
  }
}
