import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationAction, RotationMember, WrittenPart } from './parse'
import {
  memberSteps,
  parseRotation,
  splitBlockText,
  writtenParts,
} from './parse'
import { blockInside, MAX_BLOCK_DEPTH } from './rotationBlocks'
import { stepSyntax } from './rotationSyntax'

/** What `rewriteRotation` makes of a rotation's steps */
export interface RotationRewrite {
  /**
   * A step's actions as they are to be (undefined: as written; none: the step is left out).
   * `gate`: the one of them that decides the block the step is in
   */
  step: (
    characterKey: CharacterKey,
    actions: string,
    gate?: RotationAction
  ) => string | undefined
  /** The part of a block that always plays, by its gate (undefined: the gate still decides) */
  part?: (
    characterKey: CharacterKey,
    gate: RotationAction
  ) => 'then' | 'else' | undefined
}

/**
 * A rotation with some steps' actions changed, inside blocks too. The rest of its text stays as it
 * is written, notes and line breaks too. Two visits of a member with nothing left between them
 * become one, and a loop back to a member that no longer plays goes to whoever plays first.
 */
export const rewriteRotation = (
  text: string,
  members: readonly RotationMember[],
  rewrite: RotationRewrite
): string => rewriteSteps(text, members, rewrite, 0)

/** The Skill, Burst or dash that decides a block, whose it is and which step of the block's */
interface BlockGate {
  characterKey: CharacterKey
  gate: RotationAction
  at: number
}

function blockGate(
  block: string,
  members: readonly RotationMember[]
): BlockGate | undefined {
  const { steps } = parseRotation(block, members)
  for (const [at, { characterKey, actions }] of steps.entries())
    for (const gate of actions)
      if (gate.blockLead !== undefined && gate.blocks?.length === 1)
        return { characterKey, gate, at }
  return undefined
}

/** The step a rotation loops back to: the last one naming a member, when it has no actions */
function loopBackAt(s: string, parts: readonly WrittenPart[]) {
  let at = parts.length - 1
  while (at >= 0 && (!parts[at].head || isBlock(s, parts[at]))) at--
  const head = parts[at]?.head
  return head &&
    !stepSyntax(s.slice(head.restFrom, parts[at].to)).actions.length
    ? at
    : -1
}

const blockOf = (s: string, { from, to, notesTo }: WrittenPart) =>
  blockInside(s.slice(notesTo ?? from, to))
const isBlock = (s: string, part: WrittenPart) => !!blockOf(s, part)

function rewriteSteps(
  text: string,
  members: readonly RotationMember[],
  rewrite: RotationRewrite,
  depth: number,
  /** The gate of the block they are in, and which of its steps has it */
  lead?: BlockGate
): string {
  if (depth >= MAX_BLOCK_DEPTH) return text
  const { s, parts } = writtenParts(text, members)
  const loopAt = depth ? -1 : loopBackAt(s, parts)
  let out = s.slice(0, parts[0]?.from)
  let before: CharacterKey | undefined
  let first: string | undefined
  let isEmpty = true
  let isGap = false
  const put = (next: string, at: number) => {
    out += (isEmpty ? '' : s.slice(parts[at - 1].to, parts[at].from)) + next
    isEmpty = false
    isGap = false
  }
  // (a block has several steps: those before it are counted as the parser reads them)
  let step = 0
  parts.forEach((part, at) => {
    const own = s.slice(part.from, part.to)
    const block = blockOf(s, part)
    const { head } = part
    if (block) {
      const next =
        'inside' in block
          ? s.slice(part.from, part.notesTo ?? part.from) +
            rewriteBlock(block.inside, members, rewrite, depth)
          : own
      step += parseRotation(own, members).steps.length
      before = undefined
      if (next.trim()) put(next, at)
      else isGap = true
      return
    }
    if (at === loopAt || !head) {
      if (at !== loopAt || !head) return put(own, at)
      const plays = memberSteps(out, members, head.characterKey).length > 0
      const name = plays ? head.name : first
      if (name)
        put(
          own.replace(head.name, () => name),
          at
        )
      return
    }
    const actions = s.slice(head.restFrom, part.to)
    const changed = rewrite.step(
      head.characterKey,
      actions,
      lead?.at === step ? lead.gate : undefined
    )
    step++
    if (changed !== undefined && !changed.trim()) {
      isGap = true
      return
    }
    const next = changed ?? actions
    if (isGap && before === head.characterKey && part.notesTo === undefined) {
      out += ` ${next}`
      isGap = false
      return
    }
    put(s.slice(part.from, head.restFrom) + next, at)
    before = head.characterKey
    first ??= head.name
  })
  return isEmpty ? '' : out + s.slice(parts[parts.length - 1].to)
}

/** A block with its steps rewritten, or the steps of the part that always plays in its place */
function rewriteBlock(
  inside: string,
  members: readonly RotationMember[],
  rewrite: RotationRewrite,
  depth: number
): string {
  const { prefix, parts } = splitBlockText(inside)
  const lead = blockGate(`{${inside}}`, members)
  const always = lead && rewrite.part?.(lead.characterKey, lead.gate)
  const read = (part: string | undefined, gate?: BlockGate) =>
    part === undefined
      ? ''
      : rewriteSteps(part, members, rewrite, depth + 1, gate)
  if (always)
    return (always === 'then' ? read(parts[0], lead) : read(parts[1])).trim()
  const next = parts.map((part, i) => read(part, i ? undefined : lead))
  return next.some((part) => part.trim()) ? `{${prefix}${next.join('|')}}` : ''
}
