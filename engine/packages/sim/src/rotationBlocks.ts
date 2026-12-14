import type { RotationAction, RotationBlockRef, RotationStep } from './parse'
import { compactText } from './rotationNodes'
import { closings } from './rotationSyntax'

/** A step as read, with its actions as written (a block's: one per step inside it) */
export interface ReadStep {
  step: RotationStep
  text: string
}

/** "{…}" (notes before it left out): its inside; `unclosed` when no "}" ends it */
export function blockInside(
  text: string
): { inside: string } | { unclosed: true } | undefined {
  const t = text.trim()
  if (t[0] !== '{') return undefined
  const close = closings(t)
  if (close[0] !== t.length - 1) return { unclosed: true }
  return { inside: t.slice(1, -1) }
}

/** Where a block's inside has "|" outside brackets */
export function blockBars(inside: string) {
  const close = closings(inside)
  const bars: number[] = []
  for (let j = 0; j < inside.length; j++) {
    const ch = inside[j]
    if ((ch === '(' || ch === '[' || ch === '{') && close[j] > j) j = close[j]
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

const decidesBlock = (a: RotationAction) =>
  !a.blocks?.length &&
  a.group === undefined &&
  a.inGroup === undefined &&
  !!a.optional &&
  (a.kind === 'skill' || a.kind === 'burst' || a.kind === 'dash')

/**
 * "{Xiangling Q? -> Bennett E | Bennett N1}": the steps of both parts, read by `read`, each action
 * tagged with the block and its part; the first "?" Skill, Burst or dash of the first part (not one
 * in a group or an inner block) is its gate
 */
export function readBlock(
  inside: string,
  read: (text: string) => ReadStep[],
  ids: { next: number },
  warn: (message: string) => void
): ReadStep[] {
  const parts = branches(inside)
  const written = `{${compactText(inside)}}`
  if (parts.extra)
    warn(
      `"${written}": one "|" in a block (the rest after a second "|" left out)`
    )
  const id = ++ids.next
  const thenSteps = read(parts.first)
  const elseSteps = parts.second?.trim() ? read(parts.second) : []
  const lead = thenSteps.flatMap((r) => r.step.actions).find(decidesBlock)
  if (!lead) {
    warn(
      `"${written}": a block is decided by a Skill or Burst written with "?" before its "|", as "{Xiangling Q? -> Bennett E | Bennett N1}" (played as written${elseSteps.length ? ', its "|" part left out' : ''})`
    )
    return thenSteps
  }
  lead.blockLead = id
  const tag = (branch: RotationBlockRef['branch']) => {
    const ref: RotationBlockRef = { id, branch }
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
