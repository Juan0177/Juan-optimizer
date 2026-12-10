import type { RotationAction } from './parse'
import type {
  AlternativeNode,
  BracketNode,
  RepeatNode,
  SyntaxNode,
  SyntaxProblem,
} from './rotationNodes'
import { compactText, MAX_REPEAT, MOST_STEP_ACTIONS } from './rotationNodes'

/** Whether any action a Skill or Burst is in what `nodes` play */
export const decidesAny = (s: string, nodes: SyntaxNode[]) =>
  lower(scratch(s), nodes).some((a) => a.kind === 'skill' || a.kind === 'burst')

/** The alternative's "/" leaves its second part a note ("N2/N3") */
export function isNoted(s: string, node: AlternativeNode) {
  const last = node.first[node.first.length - 1]
  if (!last || last.type === 'alternative') return true
  if (last.type === 'bracket' || !node.second.length) return false
  const L = scratch(s)
  return classify(lower(L, node.first), lower(L, node.second)).kind === 'note'
}

export interface Lowering {
  s: string
  problems: SyntaxProblem[]
  ids: { next: number }
  /** Actions played so far, against `MOST_STEP_ACTIONS` */
  made: number
  capped: boolean
}

const scratch = (s: string): Lowering => ({
  s,
  problems: [],
  ids: { next: 0 },
  made: 0,
  capped: false,
})

function say(L: Lowering, node: { from: number; to: number }, message: string) {
  if (!L.problems.some((p) => p.from === node.from && p.message === message))
    L.problems.push({ from: node.from, to: node.to, message, skipped: false })
}

/** The actions the nodes play */
export function lower(
  L: Lowering,
  nodes: readonly SyntaxNode[]
): RotationAction[] {
  const out: RotationAction[] = []
  for (const node of nodes) {
    if (node.type === 'action') {
      out.push({ ...node.action })
      L.made++
    } else if (node.type === 'repeat') out.push(...lowerRepeat(L, node))
    else if (node.type === 'bracket')
      out.push(
        ...(node.group
          ? lowerGroup(
              L,
              node,
              undefined,
              compactText(L.s.slice(node.from, node.to))
            )
          : lower(L, node.body))
      )
    else if (node.type === 'alternative') out.push(...lowerAlternative(L, node))
  }
  return out
}

function lowerRepeat(L: Lowering, node: RepeatNode) {
  const written = compactText(L.s.slice(node.from, node.to))
  let count = node.count
  if (!(count >= 1 && count <= MAX_REPEAT)) {
    say(L, node, `"${written}": 1 to ${MAX_REPEAT} times (played once)`)
    count = 1
  }
  const out = lower(L, node.body)
  if (!out.length) {
    // (nothing said inside it yet: "2[]", "2[(note)]")
    if (!L.problems.some((p) => p.from >= node.from && p.from < node.to))
      say(L, node, `"${written}": nothing to repeat (left out)`)
    return out
  }
  if (count > 1 && L.made + out.length * (count - 1) > MOST_STEP_ACTIONS) {
    if (!L.capped)
      say(
        L,
        node,
        `"${written}": at most ${MOST_STEP_ACTIONS} actions in one step (played once)`
      )
    L.capped = true
    count = 1
  }
  // (each copy its own groups)
  for (let k = 1; k < count; k++) out.push(...lower(L, node.body))
  return out
}

export const decides = (a: RotationAction | undefined): a is RotationAction =>
  !!a &&
  a.group === undefined &&
  !a.otherwise?.length &&
  (a.kind === 'skill' ||
    a.kind === 'burst' ||
    (a.kind === 'dash' && !!a.optional))

/**
 * A group: its first action, played only when ready, and the rest only when it is (an inner
 * group's lead with this one's id, its own actions with theirs); else `otherwise`
 */
function lowerGroup(
  L: Lowering,
  node: BracketNode,
  otherwiseNodes: SyntaxNode[] | undefined,
  written: string
): RotationAction[] {
  const actions = lower(L, node.body)
  const [lead, ...rest] = actions
  // (a group's "?" makes its first action optional: a dash too, "[D N1]?/[CA]")
  if (
    !decides(lead && lead.kind === 'dash' ? { ...lead, optional: true } : lead)
  ) {
    say(
      L,
      node,
      `"${written}": a group starts with the Skill or Burst it waits for, as "[Q E E E]?" (played as written)`
    )
    return actions
  }
  const id = ++L.ids.next
  const from = otherwiseNodes ?? node.otherwise
  const otherwise = from ? lower(L, from) : undefined
  return [
    {
      ...lead,
      optional: true,
      group: id,
      text: written,
      leadText: lead.text,
      ...(otherwise?.length ? { otherwise } : {}),
    },
    ...rest.map((a) => (a.inGroup === undefined ? { ...a, inGroup: id } : a)),
  ]
}

function lowerAlternative(
  L: Lowering,
  node: AlternativeNode
): RotationAction[] {
  const written = compactText(L.s.slice(node.from, node.to))
  const last = node.first[node.first.length - 1]
  if (last?.type === 'bracket') {
    const before = lower(L, node.first.slice(0, -1))
    const otherwise = last.ternary && last.otherwise ? undefined : node.second
    return [...before, ...lowerGroup(L, last, otherwise, written)]
  }
  const first = lower(L, node.first)
  if (node.noted || !node.second.length) return first
  const { kind, before, lead, otherwise, after } = classify(
    first,
    lower(L, node.second)
  )
  if (kind === 'note' || !lead) return first
  return [
    ...before,
    {
      ...lead,
      optional: true,
      text: otherwise.length
        ? `${lead.text}/${otherwise.map((a) => a.text).join(' ')}`
        : /\?$/.test(lead.text)
          ? lead.text
          : `${lead.text}?`,
      ...(otherwise.length ? { otherwise } : {}),
    },
    ...after,
  ]
}

/** Two actions alike apart from how they are written ("tE" and "E") */
function same(a: RotationAction, b: RotationAction) {
  if (a.group !== undefined || b.group !== undefined) return false
  if (a.otherwise?.length || b.otherwise?.length) return false
  const keys = [
    'kind',
    'count',
    'from',
    'stacks',
    'recast',
    'beams',
    'bullets',
    'spins',
    'final',
    'cancel',
    'weakspot',
    'height',
    'collision',
    'movement',
    'walk',
    'outOfRange',
  ] as const
  return keys.every((k) => a[k] === b[k]) && !!a.hold === !!b.hold
}

/**
 * "A/B" as one Skill or Burst with a fallback: the actions both share at the start and end play
 * as written, and what differs is a Skill or Burst only B has ("E/EQ": optional), or one action of
 * A's (that one optional, B's difference its fallback: "EQ/EN4", "QE/E", "tEQ/E"; A only that one:
 * all of B, "Q?/N3", "E?/N2E"). Without any shared, the last of A ("N1Q?/N2"). Anything else is A,
 * B a note ("N2/N3").
 */
function classify(a: RotationAction[], b: RotationAction[]) {
  let p = 0
  while (p < a.length && p < b.length && same(a[p], b[p])) p++
  let q = 0
  while (
    q < a.length - p &&
    q < b.length - p &&
    same(a[a.length - 1 - q], b[b.length - 1 - q])
  )
    q++
  const onlyA = a.slice(p, a.length - q)
  const onlyB = b.slice(p, b.length - q)
  const before = a.slice(0, p)
  const after = a.slice(a.length - q)
  if (
    !onlyA.length &&
    onlyB.length === 1 &&
    decides(onlyB[0]) &&
    onlyB[0].kind !== 'dash'
  )
    return {
      kind: 'with' as const,
      before,
      lead: onlyB[0],
      otherwise: [],
      after,
    }
  // ("Q/N3", "E?/N2E": one Skill or Burst, all of B its fallback)
  if (a.length === 1 && decides(a[0]))
    return {
      kind: 'fallback' as const,
      before: [],
      lead: a[0],
      otherwise: b,
      after: [],
    }
  if (onlyA.length === 1 && decides(onlyA[0]))
    return {
      kind: 'fallback' as const,
      before,
      lead: onlyA[0],
      otherwise: onlyB,
      after,
    }
  if (!p && !q && a.length > 1 && decides(a[a.length - 1]))
    return {
      kind: 'fallback' as const,
      before: a.slice(0, -1),
      lead: a[a.length - 1],
      otherwise: b,
      after: [],
    }
  return {
    kind: 'note' as const,
    before: a,
    lead: undefined,
    otherwise: [],
    after: [],
  }
}
