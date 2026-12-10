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

/** As written, spaced the parser's way ("[Q N1] ? / [N2]" → "[Q N1]?/[N2]", "W 1.5" → "W1.5") */
export const compactText = (text: string) =>
  text
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\]\s+\?/g, ']?')
    .replace(/([[(])\s+/g, '$1')
    .replace(/\s+([\])])/g, '$1')
    .replace(/(^|[^a-z])(wk|w|n|out) (?=[\d.])/gi, '$1$2')
    .replace(/(^|[\s[(])(\d+) ?([x×]?) ?(?=[[(])/g, '$1$2$3')
    .trim()

/**
 * The actions as a readout shows them: as written, notes and skipped words left out at any depth
 * ("[Q (wait) N1]? banana E" → "[Q N1]? E")
 */
export function shownText(s: string, nodes: readonly SyntaxNode[]) {
  const out = s.split('')
  const blank = (list: readonly SyntaxNode[]) => {
    for (const n of list) {
      if (n.type === 'note' || n.type === 'error')
        for (let i = n.from; i < n.to; i++) out[i] = ' '
      else if (n.type === 'repeat') blank(n.body)
      else if (n.type === 'bracket') {
        blank(n.body)
        blank(n.otherwise ?? [])
      } else if (n.type === 'alternative') {
        blank(n.first)
        if (!n.noted) blank(n.second)
      }
    }
  }
  blank(nodes)
  return compactText(
    out
      .join('')
      .replace(/\[\s*\]\??/g, ' ')
      .replace(/\(\s*\)/g, ' ')
  )
}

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
