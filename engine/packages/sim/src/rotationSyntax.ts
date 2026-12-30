import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { Lowering } from './rotationLowering'
import {
  alternativeRead,
  checkCancels,
  decides,
  decidesAny,
  lower,
} from './rotationLowering'
import type {
  AlternativeNode,
  BracketNode,
  RepeatNode,
  StepSyntax,
  SyntaxNode,
  SyntaxProblem,
} from './rotationNodes'
import { compactText } from './rotationNodes'
import { patienceEnd, readAction } from './rotationTokens'

export type { StepSyntax, SyntaxNode, SyntaxProblem } from './rotationNodes'
export {
  compactText,
  MAX_REPEAT,
  MOST_STEP_ACTIONS,
  nodeWord,
  shownText,
} from './rotationNodes'

/** Brackets inside brackets, at most */
const DEEPEST = 12

interface Context {
  s: string
  /** Each bracket's or parenthesis' other end (-1: unmatched) */
  close: Int32Array
  characterKey?: CharacterKey
  problems: SyntaxProblem[]
}

const SPACE = /\s/
const SPACED = /[^\S\n]/
/** A sign that is no part of the notation */
const STRAY = /[^\s\p{L}\p{N}[\]()/?:]/u
const REPEAT_BRACKET = /(\d+)[^\S\n]*(?:[x×][^\S\n]*)?(?=[[(])/y
const REPEAT_AHEAD = /^\d+[^\S\n]*(?:[x×][^\S\n]*)?[[(]/
/** A word ending in a wait, Normal Attack or OUT whose number may follow a space ("Q/W 1.5") */
const NUMBER_NEXT = /(?:^|[^\p{L}])(?:wk|w|n|out)$/iu
/** A wait or OUT a sign may be part of the number of ("OUT-0.5", "W1.5.5") */
const SIGNED = /(?:^|[^\p{L}])(?:wk|w|out)$/iu
const REPEAT_GLUED = /(\d+)(?=[a-z])/iy
/** "[movement=4]", "[recast]" and the like, written where no action is before it */
const SETTING_ONLY =
  /^\s*(?:(?:recast|cancel|early_cancel|weakspot|ground|collision|short|pyro|hydro|electro|cryo)\s*$|[a-z_]+\s*=)/i

/** Closing `"` of a double-quoted string at `at` on the same line (-1: unclosed) */
export function quoteEnd(s: string, at: number) {
  for (let j = at + 1; j < s.length && s[j] !== '\n'; j++) {
    if (s[j] === '\\' && j + 1 < s.length && s[j + 1] !== '\n') j++
    else if (s[j] === '"') return j
  }
  return -1
}

/**
 * Each "(" and "[" with its closing one, both ways (-1: none), in one pass; one left open inside
 * another stays unmatched ("(note [) -> …]": the "[" closes nothing after the note)
 */
export function closings(s: string) {
  const close = new Int32Array(s.length).fill(-1)
  const open: number[] = []
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '"') {
      const q = quoteEnd(s, i)
      if (q > i) i = q
      continue
    }
    if (c === '(' || c === '[' || c === '{') open.push(i)
    else if (c === ')' || c === ']' || c === '}') {
      const want = c === ')' ? '(' : c === ']' ? '[' : '{'
      let k = open.length - 1
      while (k >= 0 && s[open[k]] !== want) k--
      if (k < 0) continue
      const at = open[k]
      open.length = k
      close[at] = i
      close[i] = at
    }
  }
  return close
}

/**
 * A step's text read as one tree, then played out (`ids`: the rotation's group ids so far; `at`:
 * where the text starts, when each Charged Attack's place is asked for)
 */
export function stepSyntax(
  text: string,
  characterKey?: CharacterKey,
  ids: { next: number } = { next: 0 },
  at?: number
): StepSyntax {
  const c: Context = {
    s: text,
    close: closings(text),
    characterKey,
    problems: [],
  }
  const nodes = parseSequence(c, 0, text.length, 0)
  const lowering: Lowering = {
    s: text,
    problems: c.problems,
    ids,
    made: 0,
    capped: false,
    at,
    // (only a step with a cancel needs to know where each action was written)
    places: /cancel/i.test(text) ? new Map() : undefined,
  }
  const actions = lower(lowering, nodes)
  if (lowering.places) checkCancels(lowering, actions)
  return { nodes, actions, problems: c.problems }
}

/**
 * Where the word at `i` ends: the next space outside brackets (or `to`), past the number of a
 * wait, Normal Attack or OUT written after a space ("Q/W 1.5", "2N 3")
 */
function wordEnd(c: Context, i: number, to: number) {
  let j = i
  for (;;) {
    while (j < to && !SPACE.test(c.s[j])) {
      const ch = c.s[j]
      j =
        (ch === '[' || ch === '(') && c.close[j] > j && c.close[j] < to
          ? c.close[j] + 1
          : j + 1
    }
    let k = j
    while (k < to && SPACED.test(c.s[k])) k++
    // (not into a repeat: "down 2[N1 CA]" leaves the repeat be)
    if (
      k > j &&
      k < to &&
      /[\d.]/.test(c.s[k]) &&
      NUMBER_NEXT.test(c.s.slice(i, j)) &&
      !REPEAT_AHEAD.test(c.s.slice(k, to))
    )
      j = k
    else return j
  }
}

/** Where an alternative's second part, after the "/" at `slash`, ends */
function operandEnd(c: Context, slash: number, to: number) {
  let k = slash + 1
  while (k < to && SPACE.test(c.s[k])) k++
  if ((c.s[k] === '[' || c.s[k] === '(') && c.close[k] > k && c.close[k] < to)
    return c.close[k] + 1
  return wordEnd(c, k, to)
}

/** The first `ch` outside brackets in [from, to) (-1: none) */
function topLevel(c: Context, from: number, to: number, ch: string) {
  for (let j = from; j < to; j++) {
    const at = c.s[j]
    if ((at === '[' || at === '(') && c.close[j] > j && c.close[j] < to)
      j = c.close[j]
    else if (at === ch) return j
  }
  return -1
}

/** Problems found while `read` runs, apart: kept only if it says so */
function apart<T>(c: Context, read: () => T) {
  const saved = c.problems
  const problems: SyntaxProblem[] = []
  c.problems = problems
  try {
    return { value: read(), problems }
  } finally {
    c.problems = saved
  }
}

/** A step's actions in [from, to) */
function parseSequence(
  c: Context,
  from: number,
  to: number,
  depth: number
): SyntaxNode[] {
  const { s, close } = c
  const nodes: SyntaxNode[] = []
  if (depth > DEEPEST) {
    if (!s.slice(from, to).trim()) return nodes
    c.problems.push({
      from,
      to,
      message: `"${compactText(s.slice(from, from + 12))}…": too many brackets inside each other (skipped)`,
      skipped: true,
    })
    return [{ type: 'error', from, to }]
  }
  /** The word being read: its first node, where it starts */
  let wordStart = 0
  let wordFrom = from
  /** What a word left out whole never takes back: before it, closed or kept (a node, a place) */
  let keep = 0
  let keepAt = from
  let i = from
  const problem = (at: number, end: number, message: string, skipped = true) =>
    c.problems.push({ from: at, to: end, message, skipped })
  const skip = (end: number, message: string, closes = true) => {
    problem(i, end, message)
    nodes.push({ type: 'error', from: i, to: end })
    i = end
    if (closes) boundary()
  }
  // (what a bracket, a parenthesis or a stray sign closed stays: "E+foo" keeps the E, "[Q N1]?foo"
  // the group)
  const boundary = () => {
    keep = nodes.length
    keepAt = i
  }
  while (i < to) {
    let j = i
    while (j < to && SPACE.test(s[j])) j++
    if (j >= to) break
    // ("Q? / N3", "[Q N1] ?": a "/" or "?" after spaces still goes with the word before; after
    // what closed, a new word: "2[N1]Q/N1")
    if ((j > i || j === from || j === keepAt) && s[j] !== '/' && s[j] !== '?') {
      wordStart = nodes.length
      wordFrom = j
    }
    i = j
    const ch = s[i]
    if (ch === '/') {
      const first = nodes.splice(wordStart)
      if (first.some((n) => n.type === 'alternative')) {
        // ("[Q N1]?/[N2]/[N3]": one fallback, the rest of the word a note, not one more
        // alternative around it)
        const end = Math.max(operandEnd(c, i, to), wordEnd(c, i, to))
        nodes.push(...first)
        problem(
          first[0].from,
          end,
          `"${compactText(s.slice(first[0].from, end))}": one fallback after "/" (the rest left out)`,
          false
        )
        nodes.push({ type: 'note', from: i, to: end })
        i = end
        boundary()
        continue
      }
      const node = alternative(c, first, i, to, depth)
      if (!first.length) {
        // (the "/" with nothing before it: "/banana", "///")
        problem(
          i,
          node.to,
          `"${compactText(s.slice(i, node.to))}": nothing before "/" (skipped)`
        )
        nodes.push({ type: 'error', from: i, to: node.to })
      } else nodes.push(node)
      i = node.to
      boundary()
      continue
    }
    if (ch === '?') {
      const last = nodes[nodes.length - 1]
      if (last?.type === 'bracket' && last.to <= i) {
        // ("[Q N1]?": a group; a ternary's own "?" adds nothing)
        markGroup(s, last, i, to)
        i = last.to
        boundary()
      } else skip(i + 1, `"?" is not an action (skipped)`)
      continue
    }
    if (ch === '(') {
      const end = close[i]
      if (end < i || end >= to) {
        skip(to, `"${compactText(s.slice(i, to))}": no ")" closes it (skipped)`)
        continue
      }
      // "(Q/N3C)", "(Q / N2 CA)": a Skill or Burst with a fallback; anything else, a note
      nodes.push(
        parenAlternative(c, i, end, depth) ?? {
          type: 'note',
          from: i,
          to: end + 1,
        }
      )
      i = end + 1
      boundary()
      continue
    }
    if (ch === '[') {
      const end = close[i]
      if (end < i || end >= to)
        skip(i + 1, `"[" with no "]" to close it (skipped)`)
      else if (SETTING_ONLY.test(s.slice(i + 1, end)))
        skip(
          end + 1,
          `"${compactText(s.slice(i, end + 1))}" is not an action (skipped)`
        )
      else {
        nodes.push(bracket(c, i, end, depth))
        i = end + 1
        boundary()
      }
      continue
    }
    if (/\d/.test(ch)) {
      // ("4N5CD" only where a word starts; "E2[N1 CA]" and "2[N1]2[N2]" anywhere)
      const node = repeat(c, i, to, depth, i === wordFrom || i === keepAt)
      if (node) {
        nodes.push(node)
        i = node.to
        boundary()
        continue
      }
    }
    if (ch === ')' || ch === ']' || ch === ':') {
      skip(i + 1, `"${ch}" is not an action (skipped)`)
      continue
    }
    const read = readAction(s, i, to, close, c.characterKey)
    if (read) {
      for (const p of read.problems) problem(i, read.end, p.message, p.skipped)
      nodes.push(
        read.action
          ? { type: 'action', from: i, to: read.end, action: read.action }
          : { type: 'error', from: i, to: read.end }
      )
      i = read.end
      continue
    }
    if (/[\p{L}\p{N}]/u.test(ch)) {
      // a word that is not one is left out whole ("delay" is not a dash and a Skill)
      const end = wordEnd(c, i, to)
      const at = Math.max(wordFrom, keepAt)
      nodes.splice(Math.max(wordStart, keep))
      for (let k = c.problems.length - 1; k >= 0; k--)
        if (c.problems[k].from >= at && c.problems[k].from < end)
          c.problems.splice(k, 1)
      i = at
      skip(end, `"${s.slice(at, end)}" is not an action (skipped)`)
      continue
    }
    // stray signs ("E+Q", "E+5", "!!!"): left out, the actions around them kept; in a number,
    // the number's ("OUT1.2.3", "OUT-0.5": the whole word is no action)
    let end = i
    while (end < to && STRAY.test(s[end])) end++
    if (end === i) end += (s.codePointAt(i) ?? 0) > 0xffff ? 2 : 1
    const inNumber =
      /^[.\-–]+$/.test(s.slice(i, end)) &&
      /[\d.]/.test(s[end] ?? '') &&
      (/\d/.test(s[i - 1] ?? '') ||
        SIGNED.test(s.slice(Math.max(wordFrom, keepAt), i)))
    skip(end, `"${s.slice(i, end)}" is not an action (skipped)`, !inNumber)
  }
  return nodes
}

/** A bracket's "?" at `i` ("[Q N1]?", "[Q N1]?1"): a group */
function markGroup(s: string, node: BracketNode, i: number, to: number) {
  const end = patienceEnd(s, i + 1, to)
  node.group = true
  node.to = end
  if (end > i + 1) node.patience = s.slice(i + 1, end)
}

/**
 * "[…]" at `open`: a ternary when its first action is a Skill, Burst or dash written "?" ("[Q?
 * EEE : N3]", "[Q? EEE]"); a repeat's own brackets only with ":" ("2[Q? N1]" is "Q? N1" twice)
 */
function bracket(
  c: Context,
  open: number,
  end: number,
  depth: number,
  repeated = false
): BracketNode {
  const colon = topLevel(c, open + 1, end, ':')
  const body = parseSequence(c, open + 1, colon < 0 ? end : colon, depth + 1)
  const otherwise =
    colon < 0 ? undefined : parseSequence(c, colon + 1, end, depth + 1)
  const lead = body[0]
  const optionalLead =
    lead?.type === 'action' &&
    !!lead.action.optional &&
    ['skill', 'burst', 'dash'].includes(lead.action.kind)
  const ternary = optionalLead && (colon >= 0 || !repeated)
  if (colon >= 0 && !optionalLead)
    c.problems.push({
      from: open,
      to: end + 1,
      message: `"${compactText(c.s.slice(open, end + 1))}": a ternary starts with the Skill or Burst it waits for, written with "?", as "[Q? E : N2]" (played without its ":" part)`,
      skipped: false,
    })
  return {
    type: 'bracket',
    from: open,
    to: end + 1,
    body,
    ...(otherwise && { otherwise, colon }),
    group: ternary,
    ternary,
    close: end,
  }
}

/** A parenthesis' actions: "(N1 CA)", or one alternative across all of it, "(Q / N2 CA)" */
function parenBody(
  c: Context,
  from: number,
  to: number,
  depth: number
): SyntaxNode[] {
  const slash = topLevel(c, from, to, '/')
  if (slash < 0) return parseSequence(c, from, to, depth)
  const first = parseSequence(c, from, slash, depth)
  const second = parseSequence(c, slash + 1, to, depth)
  if (!first.length) return [...first, ...second]
  const node: AlternativeNode = {
    type: 'alternative',
    from,
    to,
    first,
    second,
    slash,
    paren: true,
    noted: false,
  }
  const read = alternativeRead(c.s, node)
  node.noted = read !== 'played'
  if (read === 'same') c.problems.push(sameFallback(c.s, node))
  return [node]
}

/** "(Q/N3C)": a parenthesis that is an alternative, read cleanly (undefined: a note) */
function parenAlternative(
  c: Context,
  open: number,
  end: number,
  depth: number
) {
  if (topLevel(c, open + 1, end, '/') < 0) return undefined
  const { value, problems } = apart(c, () =>
    parenBody(c, open + 1, end, depth + 1)
  )
  const [node] = value
  if (value.length !== 1 || node.type !== 'alternative') return undefined
  // (one Skill or Burst before "/" is plainly an alternative: what is wrong after it is said,
  // "(Q/typo)"; anything else with a problem is a note, "(wait / swap)")
  const [lead] = node.first
  const plain =
    node.first.length === 1 &&
    lead.type === 'action' &&
    decides(
      lead.action.kind === 'dash'
        ? lead.action
        : { ...lead.action, optional: true }
    )
  if (problems.length && !plain) return undefined
  if (!plain && (node.noted || !node.second.length)) return undefined
  c.problems.push(...problems)
  return { ...node, from: open, to: end + 1, open }
}

/** What follows "/" at `slash`: a bracket, a parenthesis or the rest of the word */
function alternative(
  c: Context,
  first: SyntaxNode[],
  slash: number,
  to: number,
  depth: number
): AlternativeNode {
  const { s, close } = c
  let k = slash + 1
  while (k < to && SPACE.test(s[k])) k++
  const { value, problems } = apart(c, () => {
    if (k >= to) return { nodes: [] as SyntaxNode[], end: slash + 1 }
    if (s[k] === '[' && close[k] > k && close[k] < to) {
      const node = bracket(c, k, close[k], depth)
      // (a group as the fallback, with its own: "[Q N1]?/[E N2]?/[N3]")
      let q = close[k] + 1
      while (q < to && SPACE.test(s[q])) q++
      if (s[q] !== '?' && !node.ternary)
        return { nodes: [node], end: close[k] + 1 }
      if (s[q] === '?') markGroup(s, node, q, to)
      let next = node.to
      while (next < to && SPACE.test(s[next])) next++
      if (s[next] !== '/' || depth >= DEEPEST)
        return { nodes: [node], end: node.to }
      const chained = alternative(c, [node], next, to, depth + 1)
      return { nodes: [chained], end: chained.to }
    }
    if (s[k] === '(' && close[k] > k && close[k] < to)
      return {
        nodes: parenBody(c, k + 1, close[k], depth + 1),
        end: close[k] + 1,
      }
    const end = wordEnd(c, k, to)
    return { nodes: parseSequence(c, k, end, depth + 1), end }
  })
  const node: AlternativeNode = {
    type: 'alternative',
    from: first[0]?.from ?? slash,
    to: value.end,
    first,
    second: value.nodes,
    slash,
    paren: false,
    noted: false,
  }
  if (!first.length) return node
  const read = alternativeRead(s, node)
  node.noted = read !== 'played'
  const written = compactText(s.slice(node.from, node.to))
  const last = first[first.length - 1]
  if (
    last.type === 'bracket' &&
    last.ternary &&
    last.otherwise &&
    value.nodes.length
  ) {
    node.noted = true
    c.problems.push({
      from: node.from,
      to: node.to,
      message: `"${written}": its fallback is after ":" ("/…" left out)`,
      skipped: false,
    })
  } else if (!value.nodes.length && value.end > slash + 1)
    c.problems.push(...problems)
  else if (!value.nodes.length)
    c.problems.push({
      from: node.from,
      to: node.to,
      message: `"${written}": no action after "/" (skipped)`,
      skipped: false,
    })
  else if (last.type === 'alternative')
    c.problems.push({
      from: node.from,
      to: node.to,
      message: `"${written}": one fallback after "/" (the rest left out)`,
      skipped: false,
    })
  else if (read === 'same') c.problems.push(sameFallback(s, node))
  else if (node.noted) {
    // (a Skill's or Burst's alternative that "/" can't give: "EN1Q/EN2")
    if (decidesAny(s, first))
      c.problems.push({
        from: node.from,
        to: node.to,
        message: `"${written}": "/" gives one Skill or Burst a fallback, as "Q/N2" or "EQ/EN2" (played as ${compactText(s.slice(node.from, slash))})`,
        skipped: false,
      })
  } else c.problems.push(...problems)
  return node
}

/** "E/E": a fallback the same as what it falls back from, played as written before "/" */
const sameFallback = (s: string, node: AlternativeNode): SyntaxProblem => ({
  from: node.from,
  to: node.to,
  message: `"${compactText(s.slice(node.from, node.to))}": its fallback is the same action (played as ${compactText(s.slice(node.first[0].from, node.slash))})`,
  skipped: false,
})

/** "4[N5 CD]", "2(N1 CA)", "4N5CD", "2[Q N1]?/[N2]" (each copy a group) at `i` */
function repeat(
  c: Context,
  i: number,
  to: number,
  depth: number,
  atWord: boolean
): RepeatNode | undefined {
  const { s, close } = c
  REPEAT_BRACKET.lastIndex = i
  const m = REPEAT_BRACKET.exec(s)
  if (m) {
    const open = REPEAT_BRACKET.lastIndex
    const end = close[open]
    if (end < open || end >= to) return undefined
    const count = Number(m[1])
    if (s[open] === '(')
      return {
        type: 'repeat',
        from: i,
        to: end + 1,
        count,
        body: parenBody(c, open + 1, end, depth + 1),
        bodyFrom: open + 1,
        bodyTo: end,
      }
    const group = bracket(c, open, end, depth, true)
    let unit: SyntaxNode = group
    let k = end + 1
    let q = k
    while (q < to && SPACE.test(s[q])) q++
    if (s[q] === '?') {
      markGroup(s, group, q, to)
      k = group.to
    }
    let slash = k
    while (slash < to && SPACE.test(s[slash])) slash++
    if (s[slash] === '/') {
      unit = alternative(c, [unit], slash, to, depth + 1)
      k = unit.to
    }
    return {
      type: 'repeat',
      from: i,
      to: k,
      count,
      body: [unit],
      bodyFrom: open,
      bodyTo: k,
    }
  }
  REPEAT_GLUED.lastIndex = i
  const glued = atWord && REPEAT_GLUED.exec(s)
  if (!glued) return undefined
  const from = REPEAT_GLUED.lastIndex
  let end = wordEnd(c, from, to)
  // ("2Q? / N2" as "2Q?/N2": the alternative is the repeated word's)
  let slash = end
  while (slash < to && SPACE.test(s[slash])) slash++
  if (s[slash] === '/') end = operandEnd(c, slash, to)
  return {
    type: 'repeat',
    from: i,
    to: end,
    count: Number(glued[1]),
    body: parseSequence(c, from, end, depth + 1),
    bodyFrom: from,
    bodyTo: end,
  }
}
