import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationMember } from './parse'
import { SEPARATOR } from './parse'
import {
  optionalBurstAlt,
  PARENTHESES,
  parentheticalAction,
  parseActions,
  SKILL_BURST_ALT,
} from './parseActions'
import { memberHead } from './rotationMembers'

/** What a piece of rotation text is, as the writer colours it */
export type RotationSpanKind =
  /** `SEPARATOR`: `->`, `→`, `>`, `,`, `;` (or full-width) or a new line */
  | 'separator'
  /** A member's name (its `characterKey`) */
  | 'member'
  | 'action'
  /** W1.5, W90f */
  | 'wait'
  /** (a note in parentheses), or an alternative after "/" */
  | 'note'
  /** Skipped by the parser: not an action, or a step naming no member */
  | 'unknown'

export interface RotationSpan {
  from: number
  to: number
  kind: RotationSpanKind
  characterKey?: CharacterKey
}

/**
 * The rotation text in pieces, read as `parseRotation` reads it: separators, each step's member
 * name, its actions (an unknown one marked), waits and notes. The spaces between are left out.
 */
export function rotationSpans(
  text: string,
  members: readonly RotationMember[]
): RotationSpan[] {
  const spans: RotationSpan[] = []
  const part = (from: number, to: number) => {
    const words = [...text.slice(from, to).matchAll(/\S+/g)].map((m) => ({
      word: m[0],
      from: from + (m.index ?? 0),
      to: from + (m.index ?? 0) + m[0].length,
    }))
    let depth = 0
    let key: CharacterKey | undefined
    /** Whether the step being read named a member */
    let named = false
    /** Words left of the name just matched */
    let inName = 0
    /** A repeated group's words ("4[N5 CD]"): its last word and how it reads */
    let group: { last: number; kind: RotationSpanKind } | undefined
    const tokens = words.map(({ word }) => word)
    const parentheses = [...text.slice(from, to).matchAll(PARENTHESES)]
    words.forEach((w, i) => {
      const opens = w.word.match(/\(/g)?.length ?? 0
      const closes = w.word.match(/\)/g)?.length ?? 0
      if (depth === 0 && inName <= 0 && !/^\(/.test(w.word)) {
        // the part's first words name its member; a later exact name starts a new step
        const name = memberHead(tokens.slice(i, i + 3), members, i > 0)
        if (name) {
          key = name.characterKey
          named = true
          inName = name.length
        } else if (i === 0) named = false
      }
      const parenthesesHere =
        named &&
        depth === 0 &&
        parentheses.find((m) => {
          const start = from + m.index
          return w.from <= start && start < w.to
        })
      if (
        parenthesesHere &&
        parentheticalAction(parenthesesHere[1], parenthesesHere[2], key)
      ) {
        const end = from + parenthesesHere.index + parenthesesHere[0].length
        group = {
          last: words.findIndex((word) => word.to >= end),
          kind: 'action',
        }
      }
      if (inName > 0) {
        spans.push({
          from: w.from,
          to: w.to,
          kind: 'member',
          characterKey: key,
        })
        inName--
      } else if (group && i <= group.last) {
        // A group written with spaces is read as one.
        spans.push({ from: w.from, to: w.to, kind: group.kind })
      } else if (depth > 0 || opens) {
        spans.push({ from: w.from, to: w.to, kind: 'note' })
      } else if (!named) {
        spans.push({ from: w.from, to: w.to, kind: 'unknown' })
      } else if (/^\[/.test(w.word) && !/^\[\s*[a-z_]+\s*=/i.test(w.word)) {
        // (a group, "[Q EEE]?/[N3 N3 N3]", written with spaces: read as one, to where its
        // brackets close)
        let open = 0
        let last = -1
        for (let j = i; j < words.length; j++) {
          open +=
            (words[j].word.match(/\[/g)?.length ?? 0) -
            (words[j].word.match(/\]/g)?.length ?? 0)
          if (open <= 0) {
            last = j
            break
          }
        }
        const joined = words
          .slice(i, last < 0 ? words.length : last + 1)
          .map((x) => x.word)
          .join(' ')
        const problems: string[] = []
        parseActions(joined, problems, '', key)
        group = {
          last: last < 0 ? words.length - 1 : last,
          kind: last < 0 || problems.length ? 'unknown' : 'action',
        }
        spans.push({ from: w.from, to: w.to, kind: group.kind })
      } else if (/^\d+\s*\[/.test(w.word) && !w.word.includes(']')) {
        const last = words.findIndex((x, j) => j > i && x.word.includes(']'))
        const joined = words
          .slice(i, last < 0 ? words.length : last + 1)
          .map((x) => x.word)
          .join(' ')
        const problems: string[] = []
        parseActions(joined, problems, '', key)
        group = {
          last: last < 0 ? words.length - 1 : last,
          kind: last < 0 || problems.length ? 'unknown' : 'action',
        }
        spans.push({ from: w.from, to: w.to, kind: group.kind })
      } else {
        // (an alternative: the first one is played, the rest is a note; an optional action's
        // alternative, "Q?/N3" or "EQ/E", is played too)
        const optionalAlt =
          !!optionalBurstAlt(w.word) || SKILL_BURST_ALT.test(w.word)
        const slash = optionalAlt ? -1 : w.word.indexOf('/')
        const played = slash > 0 ? w.word.slice(0, slash) : w.word
        const problems: string[] = []
        parseActions(played, problems, '', key)
        spans.push({
          from: w.from,
          to: w.from + played.length,
          kind: problems.length
            ? 'unknown'
            : /^(?:w|out)\s*[\d.]+f?$/i.test(played)
              ? 'wait'
              : 'action',
        })
        if (slash > 0)
          spans.push({ from: w.from + slash, to: w.to, kind: 'note' })
      }
      depth = Math.max(0, depth + opens - closes)
    })
  }
  let at = 0
  for (const m of text.matchAll(new RegExp(SEPARATOR.source, 'g'))) {
    const index = m.index ?? 0
    part(at, index)
    spans.push({ from: index, to: index + m[0].length, kind: 'separator' })
    at = index + m[0].length
  }
  part(at, text.length)
  return spans
}
