import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationMember } from './parse'
import { writtenParts } from './parse'
import {
  blockBars,
  blockHeaderEnd,
  blockInside,
  MAX_BLOCK_DEPTH,
} from './rotationBlocks'
import type { SyntaxNode } from './rotationSyntax'
import { stepSyntax } from './rotationSyntax'

/** What a piece of rotation text is, as the writer colours it */
export type RotationSpanKind =
  /** `SEPARATOR`: `->`, `→`, `>`, `,`, `;` (or full-width) or a new line */
  | 'separator'
  /** A member's name (its `characterKey`) */
  | 'member'
  | 'action'
  /** W1.5, W90f, WK, OUT0.8 */
  | 'wait'
  /** (a note in parentheses), or what follows "/" when only the first is played ("N2/N3") */
  | 'note'
  /** A block's "if …:" / "while …:", its gcsim condition */
  | 'condition'
  /**
   * Skipped by the parser: not an action, a step naming no member, actions before a member's name
   * or a setting it can't play ("CA[cancel]" with no dash after it)
   */
  | 'unknown'

export interface RotationSpan {
  from: number
  to: number
  kind: RotationSpanKind
  characterKey?: CharacterKey
}

/** The pieces of `nodes` (at `at` in the text): what each is, brackets and signs as actions */
function nodeSpans(
  s: string,
  at: number,
  nodes: readonly SyntaxNode[],
  out: RotationSpan[]
) {
  const piece = (from: number, to: number, kind: RotationSpanKind) => {
    if (to > from) out.push({ from: at + from, to: at + to, kind })
  }
  for (const node of nodes) {
    switch (node.type) {
      case 'action':
        piece(
          node.from,
          node.to,
          node.action.kind === 'wait' ? 'wait' : 'action'
        )
        break
      case 'error':
        piece(node.from, node.to, 'unknown')
        break
      case 'note':
        piece(node.from, node.to, 'note')
        break
      case 'repeat':
        piece(node.from, node.bodyFrom, 'action')
        nodeSpans(s, at, node.body, out)
        piece(node.bodyTo, node.to, 'action')
        break
      case 'bracket':
        piece(node.from, node.from + 1, 'action')
        nodeSpans(s, at, node.body, out)
        if (node.colon !== undefined) {
          piece(node.colon, node.colon + 1, 'action')
          nodeSpans(s, at, node.otherwise ?? [], out)
        }
        piece(node.close, node.to, 'action')
        break
      case 'alternative': {
        const parens = node.open !== undefined
        if (parens) piece(node.from, node.from + 1, 'action')
        nodeSpans(s, at, node.first, out)
        const end = parens ? node.to - 1 : node.to
        if (node.noted) piece(node.slash, end, 'note')
        else {
          piece(node.slash, node.slash + 1, 'action')
          nodeSpans(s, at, node.second, out)
        }
        if (parens) piece(end, node.to, 'action')
      }
    }
  }
}

/** Pieces split at spaces, and the touching ones of a kind joined: a word reads as one */
function joined(s: string, pieces: RotationSpan[]) {
  const out: RotationSpan[] = []
  for (const p of pieces.sort((a, b) => a.from - b.from))
    for (const m of s.slice(p.from, p.to).matchAll(/\S+/g)) {
      const from = p.from + (m.index ?? 0)
      const to = from + m[0].length
      const last = out[out.length - 1]
      // (never two over one character: the writer paints each once)
      if (last && from < last.to) {
        if (to > last.to) last.to = to
      } else if (last && last.to === from && last.kind === p.kind) last.to = to
      else out.push({ from, to, kind: p.kind })
    }
  return out
}

/**
 * The rotation text in pieces, read as `parseRotation` reads it (one reading: a piece is marked
 * unknown exactly when the parser skips it): separators, each step's member name, its actions,
 * waits and notes. The spaces between are left out.
 */
export function rotationSpans(
  text: string,
  members: readonly RotationMember[],
  depth = 0
): RotationSpan[] {
  const { s, parts, separators, places } = writtenParts(text, members)
  const spans: RotationSpan[] = separators.map((sep) => ({
    ...sep,
    kind: 'separator',
  }))
  for (const part of parts) {
    const head = part.head
    const pieces: RotationSpan[] = []
    // a block, "{A Q? -> B E | B N1}": its braces and "|" as separators, each part's steps as read
    const at = part.notesTo ?? part.from
    const block = blockInside(s.slice(at, part.to))
    if (block && 'inside' in block) {
      if (part.notesTo !== undefined)
        pieces.push({ from: part.from, to: part.notesTo, kind: 'note' })
      if (depth >= MAX_BLOCK_DEPTH) {
        pieces.push({ from: at, to: part.to, kind: 'unknown' })
        spans.push(...joined(s, pieces))
        continue
      }
      const open = at + s.slice(at, part.to).indexOf('{')
      const close = at + s.slice(at, part.to).lastIndexOf('}')
      // (its "if …:" / "while …:", then its parts' steps)
      const head = blockHeaderEnd(block.inside) ?? 0
      const isWhile = /^\s*while\s+/.test(block.inside)
      if (head)
        spans.push({ from: open + 1, to: open + 1 + head, kind: 'condition' })
      const bars = blockBars(block.inside.slice(head)).map(
        (b) => open + 1 + head + b
      )
      const maxBars = isWhile ? 0 : 1
      const validBars = bars.slice(0, maxBars)
      const cutAt = bars[maxBars] ?? close
      for (const sign of [open, ...validBars, close])
        spans.push({ from: sign, to: sign + 1, kind: 'separator' })
      const ends = [open + head, ...validBars, cutAt]
      for (let k = 0; k + 1 < ends.length; k++) {
        const from = ends[k] + 1
        for (const sp of rotationSpans(
          s.slice(from, ends[k + 1]),
          members,
          depth + 1
        ))
          spans.push({ ...sp, from: sp.from + from, to: sp.to + from })
      }
      if (cutAt < close)
        pieces.push({ from: cutAt, to: close, kind: 'unknown' })
      spans.push(...joined(s, pieces))
      continue
    }
    if (!head) {
      const syntax = stepSyntax(s.slice(part.from, part.to))
      const notes = syntax.nodes.every((n) => n.type === 'note')
      pieces.push({
        from: part.from,
        to: part.to,
        kind: notes ? 'note' : 'unknown',
      })
    } else {
      // (notes before the name: "(setup) Ben E Q"; actions there are left out)
      if (part.notesTo !== undefined)
        for (const node of stepSyntax(s.slice(part.from, part.notesTo)).nodes)
          pieces.push({
            from: part.from + node.from,
            to: part.from + node.to,
            kind: node.type === 'note' ? 'note' : 'unknown',
          })
      for (const word of head.words)
        spans.push({ ...word, kind: 'member', characterKey: head.characterKey })
      const rest = s.slice(head.restFrom, part.to)
      const syntax = stepSyntax(rest, head.characterKey)
      nodeSpans(rest, head.restFrom, syntax.nodes, pieces)
      const skipped = syntax.problems.filter((p) => p.skipped)
      for (const piece of skipped.length ? pieces : [])
        if (
          skipped.some(
            (p) =>
              head.restFrom + p.from <= piece.from &&
              piece.to <= head.restFrom + p.to
          )
        )
          piece.kind = 'unknown'
    }
    spans.push(...joined(s, pieces))
  }
  spans.sort((a, b) => a.from - b.from)
  // (invisible characters were left out of `s`: each span where the text has it)
  return places
    ? spans.map((sp) => ({
        ...sp,
        from: places[sp.from],
        to: places[sp.to - 1] + 1,
      }))
    : spans
}
