import { type GcsimExpr, parseGcsimExpr } from './gcsimScript'
import type { RotationAction, RotationBlockRef, RotationStep } from './parse'
import { compactText } from './rotationNodes'
import { closings, quoteEnd } from './rotationSyntax'

/** Blocks nested inside each other at most (guards against stack overflow and O(N·D) blowup) */
export const MAX_BLOCK_DEPTH = 32

/** A step as read, with its actions as written (a block's: one per step inside it) */
export interface ReadStep {
  step: RotationStep
  text: string
}

/** "{…}" (notes before it left out): its inside, `from` where; `unclosed` when no "}" ends it */
export function blockInside(
  text: string
): { inside: string; from: number } | { unclosed: true } | undefined {
  const t = text.trim()
  if (t[0] !== '{') return undefined
  const close = closings(t)
  if (close[0] !== t.length - 1) return { unclosed: true }
  return { inside: t.slice(1, -1), from: text.indexOf('{') + 1 }
}

/** Where a block's inside has "|" outside brackets and quoted strings */
export function blockBars(inside: string) {
  const close = closings(inside)
  const bars: number[] = []
  for (let j = 0; j < inside.length; j++) {
    const ch = inside[j]
    if (ch === '"') {
      const q = quoteEnd(inside, j)
      if (q > j) j = q
    } else if ((ch === '(' || ch === '[' || ch === '{') && close[j] > j)
      j = close[j]
    else if (ch === '|') bars.push(j)
  }
  return bars
}

/** A block's parts: before its first "|" outside brackets, and after it (to a second "|") */
function branches(inside: string) {
  const bars = blockBars(inside)
  if (!bars.length) return { first: inside, extra: false }
  return {
    first: inside.slice(0, bars[0]),
    second: inside.slice(bars[0] + 1, bars[1] ?? inside.length),
    extra: bars.length > 1,
  }
}

/** Where a block's "if …:" / "while …:" ends (after its ":"; none: no such header) */
export function blockHeaderEnd(inside: string): number | undefined {
  const m = /^\s*(if|while)\s+/.exec(inside)
  if (!m) return undefined
  const close = closings(inside)
  for (let j = m[0].length; j < inside.length; j++) {
    const ch = inside[j]
    if (ch === '"') {
      const q = quoteEnd(inside, j)
      if (q > j) j = q
    } else if ((ch === '(' || ch === '[' || ch === '{') && close[j] > j)
      j = close[j]
    else if (ch === ':') return j + 1
  }
  return undefined
}

/**
 * "if …:" / "while …:" before a block's steps: its gcsim condition and the rest (a condition that
 * does not read: `problem`, the block played as written)
 */
function header(inside: string):
  | {
      body: string
      problem?: string
      cond?: GcsimExpr
      condText?: string
      loop?: boolean
    }
  | undefined {
  const m = /^\s*(if|while)\s+/.exec(inside)
  if (!m) return undefined
  const end = blockHeaderEnd(inside)
  if (end === undefined)
    return {
      body: inside.slice(m[0].length),
      problem: `"${m[1]} …" needs ":" after its condition (played as written)`,
    }
  const condText = inside.slice(m[0].length, end - 1).trim()
  const cond = parseGcsimExpr(condText)
  return {
    body: inside.slice(end),
    ...(cond
      ? { cond, condText, loop: m[1] === 'while' }
      : {
          problem: `"${condText}" is not a gcsim condition (played as written)`,
        }),
  }
}

const decidesBlock = (a: RotationAction) =>
  !a.blocks?.length &&
  a.group === undefined &&
  a.inGroup === undefined &&
  !!a.optional &&
  (a.kind === 'skill' || a.kind === 'burst' || a.kind === 'dash')

/**
 * "{Xiangling Q? -> Bennett E | Bennett N1}": the steps of both parts, read by `read` (`from`:
 * where the part starts in `inside`), each action tagged with the block and its part; decided by its
 * condition ("{if .airborne: …}", "{while …: …}") or else by the first "?" Skill, Burst or dash of
 * the first part (not one in a group or an inner block), its gate
 */
export function readBlock(
  inside: string,
  read: (text: string, from: number) => ReadStep[],
  ids: { next: number },
  warn: (message: string) => void
): ReadStep[] {
  const compact = compactText(inside)
  const written = `{${compact.length > 60 ? `${compact.slice(0, 57)}…` : compact}}`
  const head = header(inside)
  if (head?.problem) warn(`"${written}": ${head.problem}`)
  const parts = branches(head?.body ?? inside)
  if (parts.extra)
    warn(
      `"${written}": one "|" in a block (the rest after a second "|" left out)`
    )
  if (head?.loop && parts.second !== undefined)
    warn(`"${written}": a "while" block has no "|" part (left out)`)
  const id = ++ids.next
  const bodyFrom = inside.length - (head?.body ?? inside).length
  const thenSteps = read(parts.first, bodyFrom)
  const elseSteps =
    parts.second?.trim() && !head?.loop
      ? read(parts.second, bodyFrom + parts.first.length + 1)
      : []
  const cond = head?.cond
  const lead = cond
    ? undefined
    : thenSteps.flatMap((r) => r.step.actions).find(decidesBlock)
  if (!cond && !lead) {
    if (!head?.problem && (thenSteps.length || !inside.includes('{')))
      warn(
        `"${written}": a block is decided by a Skill or Burst written with "?" before its "|", as "{Xiangling Q? -> Bennett E | Bennett N1}", or by a condition, "{if .airborne: …}" (played as written${elseSteps.length ? ', its "|" part left out' : ''})`
      )
    return thenSteps
  }
  if (lead) lead.blockLead = id
  const tag = (branch: RotationBlockRef['branch']) => {
    const ref: RotationBlockRef = {
      id,
      branch,
      ...(cond && { cond, condText: head?.condText }),
      ...(head?.loop && { loop: true }),
    }
    const action = (a: RotationAction): RotationAction => ({
      ...a,
      blocks: [ref, ...(a.blocks ?? [])],
      ...(a.otherwise && { otherwise: a.otherwise.map(action) }),
    })
    return (r: ReadStep): ReadStep => ({
      ...r,
      step: { ...r.step, actions: r.step.actions.map(action) },
    })
  }
  return [...thenSteps.map(tag('then')), ...elseSteps.map(tag('else'))]
}
