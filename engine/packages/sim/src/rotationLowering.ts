import type { RotationAction } from './parse'
import type {
  AlternativeNode,
  BracketNode,
  RepeatNode,
  SyntaxNode,
  SyntaxProblem,
} from './rotationNodes'
import { compactText, MAX_REPEAT, MOST_STEP_ACTIONS } from './rotationNodes'
import { patienceOf, withoutMarks } from './rotationTokens'

/** Whether any action a Skill or Burst is in what `nodes` play */
export const decidesAny = (s: string, nodes: SyntaxNode[]) =>
  lower(scratch(s), nodes).some((a) => a.kind === 'skill' || a.kind === 'burst')

/**
 * How an alternative plays: `played`, or its "/" leaves its second part a note ("N2/N3"), or a
 * fallback the same as what it falls back from (`same`: "E/E")
 */
export function alternativeRead(
  s: string,
  node: AlternativeNode
): 'played' | 'note' | 'same' {
  const last = node.first[node.first.length - 1]
  if (!last || last.type === 'alternative') return 'note'
  if (last.type === 'bracket' || !node.second.length) return 'played'
  const L = scratch(s)
  const { kind } = classify(lower(L, node.first), lower(L, node.second))
  return kind === 'note' || kind === 'same' ? kind : 'played'
}

export interface Lowering {
  s: string
  problems: SyntaxProblem[]
  ids: { next: number }
  /** Actions played so far, against `MOST_STEP_ACTIONS` */
  made: number
  capped: boolean
  /** Where `s` starts in the rotation's text, when each Charged Attack's place is asked for */
  at?: number
  /** Each action played: the node it was written as */
  places?: Map<RotationAction, { from: number; to: number }>
}

/** `to`, a copy of `from`, written where `from` was */
function placed(L: Lowering, from: RotationAction, to: RotationAction) {
  const at = L.places?.get(from)
  if (at) L.places?.set(to, at)
  return to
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
      const action = { ...node.action }
      if (L.at !== undefined && action.kind === 'charged')
        action.at = L.at + node.from
      L.places?.set(action, node)
      out.push(action)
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
  const patience =
    patienceOf(node.patience ?? '', written, (message) =>
      say(L, node, message)
    ) || lead.patience
  const id = ++L.ids.next
  const from = otherwiseNodes ?? node.otherwise
  const otherwise = from ? lower(L, from) : undefined
  return [
    placed(L, lead, {
      ...lead,
      optional: true,
      group: id,
      ...(patience && { patience }),
      text: written,
      leadText: node.patience
        ? `${withoutMarks(lead.text)}?${node.patience}`
        : lead.text,
      ...(otherwise?.length ? { otherwise } : {}),
    }),
    ...rest.map((a) =>
      a.inGroup === undefined ? placed(L, a, { ...a, inGroup: id }) : a
    ),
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
  if (kind === 'note' || kind === 'same' || !lead) return first
  // (a group in the fallback is written whole by its first action: "E?/[Q N1]?/[N2]")
  const shown = otherwise.filter((a) => a.inGroup === undefined)
  return [
    ...before,
    placed(L, lead, {
      ...lead,
      optional: true,
      text: shown.length
        ? `${lead.text}/${shown.map((a) => a.text).join(' ')}`
        : lead.optional
          ? lead.text
          : `${lead.text}?`,
      ...(otherwise.length ? { otherwise } : {}),
    }),
    ...after,
  ]
}

/**
 * A cancelled Charged Attack ("CA[cancel]") followed by no dash or jump, in fallbacks too (gcsim's
 * charge[early_cancel=1]: only a dash or jump cancels it): said where it is written, played plain
 */
export function checkCancels(
  L: Lowering,
  actions: RotationAction[],
  after?: RotationAction
) {
  actions.forEach((action, i) => {
    // (after a group's first action: what follows the whole group)
    let j = i + 1
    const inside = new Set(action.group === undefined ? [] : [action.group])
    for (; j < actions.length && inside.has(actions[j].inGroup ?? -1); j++) {
      const group = actions[j].group
      if (group !== undefined) inside.add(group)
    }
    const next = actions[i + 1] ?? after
    if (action.otherwise) checkCancels(L, action.otherwise, actions[j] ?? after)
    if (!action.cancel) return
    if ((next?.kind === 'dash' || next?.kind === 'jump') && !next.optional)
      return
    delete action.cancel
    const at = L.places?.get(action)
    const message = `"${action.text}": a dash or jump cancels it, as "CA[cancel] D" (played as a plain Charged Attack)`
    if (
      at &&
      !L.problems.some((p) => p.from === at.from && p.message === message)
    )
      L.problems.push({ from: at.from, to: at.to, message, skipped: true })
  })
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
    'counter',
    'recast',
    'foresight',
    'beams',
    'bullets',
    'beacons',
    'spins',
    'final',
    'cancel',
    'weakspot',
    'ground',
    'height',
    'collision',
    'pickup',
    'movement',
    'walk',
    'outOfRange',
    'every',
  ] as const
  return keys.every((k) => a[k] === b[k]) && !!a.hold === !!b.hold
}

/**
 * "A/B" as one Skill or Burst with a fallback. A only that one, written "?": all of B its fallback
 * ("Q?/N3", "E?/N2E", "Q?/EQ"). Else the actions both share at the start and end play as written,
 * and what differs is a Skill or Burst only B has ("E/EQ": optional), or one action of A's (that
 * one optional, B's difference its fallback: "EQ/EN4", "QE/E", "tEQ/E"; A only that one: all of
 * B, "Q/N3"). Without any shared, the last of A ("N1Q?/N2"). One the same as its fallback is
 * `same` ("E/E", "tE/E": played as A); anything else is A, B a note ("N2/N3").
 */
function classify(a: RotationAction[], b: RotationAction[]) {
  if (a.length === 1 && decides(a[0])) {
    if (b.length === 1 && same(a[0], b[0]))
      return {
        kind: 'same' as const,
        before: a,
        lead: undefined,
        otherwise: [],
        after: [],
      }
    if (a[0].optional)
      return {
        kind: 'fallback' as const,
        before: [],
        lead: a[0],
        otherwise: b,
        after: [],
      }
  }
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
