import { actionWords, shortText } from './gcsimActions'
import { GCSIM_NAMES, type GcsimName, gcsimFound } from './gcsimNames'
import { withPatience } from './gcsimPatience'
import {
  actionActors,
  bodyActs,
  bodyHasBurst,
  cloneScope,
  createScope,
  evalBinaryOp,
  evalBuiltinCall,
  foldExpr,
  type GcsimScope,
  getVar,
  hasLiveField,
  isWaitsOnly,
  joinAnd,
  leavesLoop,
  liveTextOf,
  loopVariesByPass,
  maskScope,
  mergeScopes,
  mutatedVars,
  readsAny,
  setVar,
  splitAnd,
  waitsForCooldown,
} from './gcsimScope'
import { type GcsimExpr, type GcsimStmt, parseGcsimScript } from './gcsimScript'
import { withoutShardPickups } from './gcsimShards'
import { type Item, textOf, toSteps } from './gcsimSteps'
import type { RotationMember } from './parse'
import { patienceText } from './rotationTokens'

export interface GcsimNote {
  line?: number
  text: string
}

export interface GcsimConversion {
  /** The rotation in the writer's words ("" when the script plays nothing) */
  rotation: string
  /**
   * The first rotation ("First rotation only"): what comes before gcsim's loop and its first
   * pass, when that is not the rotation itself ("if i == 0 { … }", a setup)
   */
  opener: string
  /** What was approximated or left out, in the order met */
  notes: GcsimNote[]
  /** The script's names for characters: the member each is, or the character outside the team */
  names: GcsimName[]
}

type Check = { member: RotationMember; action: 'Q' | 'E'; negated: boolean }
type Condition = boolean | Check | undefined
type Flow = 'normal' | 'break' | 'continue' | 'return'
type Fn = { params: string[]; body: GcsimStmt[] }

/** Calls that only set up gcsim's scene (positions, logging): left out without a note */
const SETUP_CALLS = new Set([
  'print',
  'set_target_pos',
  'set_player_pos',
  'set_default_target',
  'set_particle_delay',
  'type',
])
const WAIT_CALLS = new Set(['wait', 'delay', 'sleep'])
/** Passes a loop inside the rotation plays at most, and statements one conversion runs */
const MOST_PASSES = 30
const MOST_STEPS = 50_000

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')

class Player {
  readonly notes: GcsimNote[] = []
  private readonly noteKeys = new Set<string>()
  private readonly missingNoted = new Set<string>()
  readonly names = new Map<string, Omit<GcsimName, 'written'>>()
  readonly fns = new Map<string, Fn>()
  readonly root: GcsimScope = createScope()
  activeMember: RotationMember | undefined
  private readonly assumed = new Set<string>()
  private steps = 0
  private depth = 0
  private retValue: number | undefined

  constructor(private readonly members: readonly RotationMember[]) {}

  note(line: number | undefined, text: string) {
    const key = `${line ?? ''}|${text}`
    if (this.noteKeys.has(key)) return
    this.noteKeys.add(key)
    this.notes.push({ line, text })
  }

  takeNotes(): GcsimNote[] {
    this.noteKeys.clear()
    this.missingNoted.clear()
    return this.notes.splice(0)
  }

  private findMember(written: string): RotationMember | undefined {
    const name = norm(written)
    const key = GCSIM_NAMES[name]
    return (
      (key && this.members.find((m) => m.characterKey === key)) ||
      this.members.find(
        (m) => m.characterKey.toLowerCase() === name || norm(m.name) === name
      ) ||
      (() => {
        if (name.length < 3) return undefined
        const starts = this.members.filter(
          (m) =>
            m.characterKey.toLowerCase().startsWith(name) ||
            norm(m.name).startsWith(name)
        )
        return starts.length === 1 ? starts[0] : undefined
      })()
    )
  }

  member(written: string, line: number): RotationMember | undefined {
    const found = this.findMember(written)
    if (!this.names.has(written))
      this.names.set(written, gcsimFound(norm(written), found?.characterKey))
    if (!found && !this.missingNoted.has(written)) {
      this.missingNoted.add(written)
      this.note(
        line,
        `"${written}" is not in this team: its actions are left out`
      )
    }
    return found
  }

  value(e: GcsimExpr, scope: GcsimScope): number | undefined {
    switch (e.kind) {
      case 'number':
        return e.value
      case 'ident':
        return getVar(scope, e.name)
      case 'unary': {
        const v = this.value(e.arg, scope)
        if (v === undefined) return undefined
        return e.op === '!' ? (v ? 0 : 1) : -v
      }
      case 'binary': {
        const l = this.value(e.left, scope)
        if (e.op === '&&' && l === 0) return 0
        if (e.op === '||' && l !== undefined && l !== 0) return 1
        const r = this.value(e.right, scope)
        if (e.op === '&&' && r === 0) return 0
        if (e.op === '||' && r !== undefined && r !== 0) return 1
        if (l === undefined || r === undefined) return undefined
        return evalBinaryOp(e.op, l, r)
      }
      case 'call': {
        const args = e.args.map((a) => this.value(a, scope))
        if (args.some((a) => a === undefined)) return undefined
        const builtin = evalBuiltinCall(e.name, args as number[])
        if (builtin !== undefined) return builtin
        const fn = this.fns.get(e.name)
        if (fn && !bodyActs(fn.body, this.fns) && this.depth < 20) {
          const inner = createScope(this.root)
          fn.params.forEach((p, i) => inner.vars.set(p, args[i]))
          const prevRet = this.retValue
          this.retValue = undefined
          this.depth++
          this.run(fn.body, inner, [])
          this.depth--
          const got = this.retValue
          this.retValue = prevRet
          return got
        }
        return undefined
      }
      default:
        return undefined
    }
  }

  fold(e: GcsimExpr, scope: GcsimScope): GcsimExpr {
    return foldExpr(e, (x) => this.value(x, scope))
  }

  liveText(e: GcsimExpr, scope: GcsimScope): string | undefined {
    return liveTextOf(
      e,
      scope,
      this.members.map((m) => m.characterKey)
    )
  }

  /** A ready check ".x.burst.ready" (or a full ".x.energy"), else nothing */
  check(e: GcsimExpr, line: number): Check | undefined {
    if (e.kind === 'unary' && e.op === '!') {
      const inner = this.check(e.arg, line)
      return inner && { ...inner, negated: !inner.negated }
    }
    let name: string | undefined
    let action: 'Q' | 'E' | undefined
    if (
      e.kind === 'field' &&
      e.path.length === 3 &&
      e.path[2] === 'ready' &&
      (e.path[1] === 'burst' || e.path[1] === 'skill')
    ) {
      name = e.path[0]
      action = e.path[1] === 'burst' ? 'Q' : 'E'
    }
    if (
      e.kind === 'binary' &&
      (e.op === '>=' || e.op === '==') &&
      e.left.kind === 'field' &&
      e.right.kind === 'field' &&
      e.left.path.length === 2 &&
      e.right.path.length === 2 &&
      e.left.path[0] === e.right.path[0] &&
      e.left.path[1] === 'energy' &&
      e.right.path[1] === 'energymax'
    ) {
      name = e.left.path[0]
      action = 'Q'
    }
    if (!name || !action) return undefined
    const member = this.member(name, line)
    return member && { member, action, negated: false }
  }

  condition(
    e: GcsimExpr,
    scope: GcsimScope,
    line: number,
    whole: GcsimExpr = e
  ): Condition {
    const check = this.check(e, line)
    if (check) return check
    if (e.kind === 'binary' && (e.op === '&&' || e.op === '||')) {
      const l = this.condition(e.left, scope, line, whole)
      const r = this.condition(e.right, scope, line, whole)
      if (e.op === '&&') {
        if (l === false || r === false) return false
        if (l === true) return r
        if (r === true) return l
      } else {
        if (l === true || r === true) return true
        if (l === false) return r
        if (r === false) return l
      }
      if (typeof l === 'object' && typeof r === 'object')
        return l.member === r.member &&
          l.action === r.action &&
          l.negated === r.negated
          ? l
          : undefined
      // (a ready check with the fight's state: the check, as near as the writer goes)
      const one =
        typeof l === 'object' ? l : typeof r === 'object' ? r : undefined
      if (one && e.op === '&&') {
        this.note(
          line,
          `${whole.kind === 'binary' ? 'if' : ''} ${shortText(whole)}: only its ${one.action === 'Q' ? 'Burst' : 'Skill'} check is followed`.trim()
        )
        return one
      }
      return undefined
    }
    const v = this.value(e, scope)
    return v === undefined ? undefined : v !== 0
  }

  /** A condition decided by variables a branch on the fight's state set: noted */
  private noteAssumed(
    head: string,
    cond: GcsimExpr,
    line: number,
    c: Condition
  ) {
    const read = readsAny(cond, this.assumed)
    if (read.length && typeof c === 'boolean')
      this.note(
        line,
        `${head} ${shortText(cond)}: ${read.join(', ')} as set where the fight's earlier "if" holds`
      )
  }

  acts(body: GcsimStmt[]) {
    return bodyActs(body, this.fns)
  }

  private waitsOnly(body: GcsimStmt[]) {
    return isWaitsOnly(body, WAIT_CALLS, SETUP_CALLS)
  }

  run(body: GcsimStmt[], scope: GcsimScope, out: Item[]): Flow {
    for (const s of body) {
      if (++this.steps > MOST_STEPS) {
        this.note(undefined, 'the script runs too long: the rest is left out')
        return 'return'
      }
      const flow = this.statement(s, scope, out)
      if (flow !== 'normal') return flow
    }
    return 'normal'
  }

  private runBranches(
    body: GcsimStmt[],
    otherwise: GcsimStmt[],
    scope: GcsimScope
  ): { ready: Item[]; otherwise: Item[]; overflow: boolean } {
    const aScope = cloneScope(scope)
    const bScope = cloneScope(scope)
    const ready: Item[] = []
    const other: Item[] = []
    this.run(body, createScope(aScope), ready)
    if (this.steps > MOST_STEPS)
      return { ready, otherwise: other, overflow: true }
    this.run(otherwise, createScope(bScope), other)
    mergeScopes(scope, aScope, bScope, this.assumed)
    return { ready, otherwise: other, overflow: this.steps > MOST_STEPS }
  }

  private statement(s: GcsimStmt, scope: GcsimScope, out: Item[]): Flow {
    switch (s.kind) {
      case 'config': {
        const m = /^active\s+(\w+)/i.exec(s.text)
        if (m) this.activeMember = this.findMember(m[1])
        return 'normal'
      }
      case 'action': {
        const member = this.member(s.character, s.line)
        if (!member) return 'normal'
        for (const action of s.actions) {
          const tokens = actionWords(
            action,
            member,
            (e) => this.value(e, scope),
            (l, t) => this.note(l, t)
          )
          if (tokens.length) out.push({ kind: 'act', member, tokens })
        }
        return 'normal'
      }
      case 'fn':
        this.fns.set(s.name, { params: s.params, body: s.body })
        return 'normal'
      case 'let':
        if (s.value.kind === 'function')
          this.fns.set(s.name, { params: s.value.params, body: s.value.body })
        else scope.vars.set(s.name, this.value(s.value, scope))
        this.assumed.delete(s.name)
        return 'normal'
      case 'assign': {
        const v = this.value(s.value, scope)
        const old = getVar(scope, s.name)
        if (s.op === '=') this.assumed.delete(s.name)
        setVar(
          scope,
          s.name,
          s.op === '='
            ? v
            : v === undefined || old === undefined
              ? undefined
              : s.op === '+='
                ? old + v
                : s.op === '-='
                  ? old - v
                  : s.op === '*='
                    ? old * v
                    : v === 0
                      ? undefined
                      : old / v
        )
        return 'normal'
      }
      case 'expr':
        if (s.expr.kind === 'call') return this.call(s.expr, scope, out, s.line)
        return 'normal'
      case 'block':
        return this.run(s.body, createScope(scope), out)
      case 'return':
        this.retValue = s.value ? this.value(s.value, scope) : undefined
        return 'return'
      case 'break':
        return 'break'
      case 'continue':
        return 'continue'
      case 'if': {
        // (what reads the fight beyond one ready check: a block on its condition, read as it plays)
        const folded = this.fold(s.cond, scope)
        const live =
          folded.kind !== 'number' && !this.check(folded, s.line)
            ? this.liveText(folded, scope)
            : undefined
        if (live !== undefined) {
          const b = this.runBranches(s.body, s.otherwise, scope)
          out.push({
            kind: 'cond',
            text: live,
            ready: b.ready,
            otherwise: b.otherwise,
            line: s.line,
          })
          return b.overflow ? 'return' : 'normal'
        }
        const c = this.condition(s.cond, scope, s.line)
        this.noteAssumed('if', s.cond, s.line, c)
        if (c === true) return this.run(s.body, createScope(scope), out)
        if (c === false) return this.run(s.otherwise, createScope(scope), out)
        if (c === undefined) {
          this.note(s.line, `if ${shortText(s.cond)}: played as if true`)
          return this.run(s.body, createScope(scope), out)
        }
        const b = this.runBranches(s.body, s.otherwise, scope)
        out.push({
          kind: 'check',
          member: c.member,
          action: c.action,
          ready: c.negated ? b.otherwise : b.ready,
          otherwise: c.negated ? b.ready : b.otherwise,
          ...(s.patience && { patience: patienceText(s.patience / 60) }),
          line: s.line,
        })
        return b.overflow ? 'return' : 'normal'
      }
      case 'while':
      case 'for': {
        const loopScope = createScope(scope)
        if (
          s.kind === 'while' &&
          this.value(s.cond, loopScope) === undefined &&
          !(this.waitsOnly(s.body) && waitsForCooldown(s.cond)) &&
          !leavesLoop(s.body)
        ) {
          const mutated = mutatedVars(s.body, this.fns)
          const masked = maskScope(loopScope, mutated)
          // ("while .clorinde.bolratio >= 1 && i < 3 { ...; i = i + 1 }": unroll static bound)
          const parts = splitAnd(s.cond)
          const boundParts = mutated.size
            ? parts.filter(
                (p) =>
                  this.value(p, loopScope) !== undefined &&
                  this.value(p, masked) === undefined
              )
            : []
          const liveParts = boundParts.length
            ? parts.filter((p) => !boundParts.includes(p))
            : []
          if (boundParts.length && liveParts.length) {
            const liveFolded = this.fold(joinAnd(liveParts), masked)
            const live =
              liveFolded.kind === 'number'
                ? undefined
                : this.liveText(liveFolded, masked)
            if (live !== undefined) {
              const boundExpr = joinAnd(boundParts)
              for (let pass = 0; ; pass++) {
                const ok = this.value(boundExpr, loopScope)
                if (!ok) return 'normal'
                if (pass >= MOST_PASSES) {
                  this.note(
                    s.line,
                    `this loop stops after ${MOST_PASSES} passes`
                  )
                  return 'normal'
                }
                const body: Item[] = []
                if (this.run(s.body, createScope(loopScope), body) === 'return')
                  return 'return'
                out.push({
                  kind: 'cond',
                  text: live,
                  ready: body,
                  otherwise: [],
                  line: s.line,
                })
              }
            }
          }
          const folded = this.fold(s.cond, masked)
          const live =
            folded.kind === 'number' ? undefined : this.liveText(folded, masked)
          if (live !== undefined) {
            const body: Item[] = []
            if (this.run(s.body, createScope(loopScope), body) === 'return')
              return 'return'
            out.push({
              kind: 'cond',
              text: live,
              loop: true,
              ready: body,
              otherwise: [],
              line: s.line,
            })
            return 'normal'
          }
        }
        if (s.kind === 'for' && s.init) this.statement(s.init, loopScope, out)
        const empty = createScope()
        const endless =
          s.kind === 'for'
            ? !s.cond || this.value(s.cond, empty) === 1
            : !!this.value(s.cond, empty)
        for (let pass = 0; ; pass++) {
          const c =
            s.kind === 'for' && !s.cond
              ? true
              : this.condition(s.cond!, loopScope, s.line)
          if (s.cond) this.noteAssumed(s.kind, s.cond, s.line, c)
          if (c === false) return 'normal'
          // ("while .x.burst.ready { … }": a ready check, played once)
          if (typeof c === 'object' && !c.negated && !this.waitsOnly(s.body)) {
            this.note(
              s.line,
              `${s.kind} ${shortText(s.cond!)}: played once, when ready`
            )
            return this.statement(
              {
                line: s.line,
                kind: 'if',
                cond: s.cond!,
                body: s.body,
                otherwise: [],
              },
              loopScope,
              out
            )
          }
          const followed = c === true
          if (!followed) {
            // (waiting for something, "while !.x.skill.ready { wait(1); }": our sim waits by itself)
            if (this.waitsOnly(s.body)) {
              if (c === undefined && !waitsForCooldown(s.cond!))
                this.note(
                  s.line,
                  `${s.kind} ${shortText(s.cond!)}: the wait is left out`
                )
              return 'normal'
            }
            this.note(s.line, `${s.kind} ${shortText(s.cond!)}: played once`)
          }
          if (pass >= MOST_PASSES) {
            this.note(s.line, `this loop stops after ${MOST_PASSES} passes`)
            return 'normal'
          }
          const flow = this.run(s.body, createScope(loopScope), out)
          if (flow === 'return') return 'return'
          if (flow === 'break') return 'normal'
          if (s.kind === 'for' && s.post) this.statement(s.post, loopScope, out)
          if (!followed) return 'normal'
          // (a loop with no end inside the rotation: once)
          if (endless) {
            this.note(s.line, `${s.kind} with no end: played once`)
            return 'normal'
          }
        }
      }
      case 'switch': {
        // (no value: cases as an if / else if chain, default always last, multi-case ORed)
        if (!s.value) {
          const def = s.cases.find((c) => !c.values)?.body ?? []
          const nonDef = s.cases.filter((c) => !!c.values?.length)
          const chain = nonDef.reduceRight<GcsimStmt[]>(
            (otherwise, c) => [
              {
                line: s.line,
                kind: 'if',
                cond: c.values!.reduce((left, right) => ({
                  kind: 'binary',
                  op: '||',
                  left,
                  right,
                })),
                body: c.body,
                otherwise,
              },
            ],
            def
          )
          return this.run(chain, scope, out)
        }
        const v = this.value(s.value, scope)
        let at =
          v === undefined
            ? -1
            : s.cases.findIndex((c) =>
                c.values?.some((x) => this.value(x, scope) === v)
              )
        if (at < 0) at = s.cases.findIndex((c) => !c.values)
        if (v === undefined) {
          this.note(
            s.line,
            `switch ${shortText(s.value)}: its first case played`
          )
          at = 0
        }
        for (; at >= 0 && at < s.cases.length; at++) {
          const flow = this.run(s.cases[at].body, createScope(scope), out)
          if (flow === 'return' || flow === 'continue') return flow
          if (flow === 'break' || !s.cases[at].fallthrough) break
        }
        return 'normal'
      }
    }
  }

  private call(
    e: Extract<GcsimExpr, { kind: 'call' }>,
    scope: GcsimScope,
    out: Item[],
    line: number
  ): Flow {
    if (WAIT_CALLS.has(e.name)) {
      const frames = e.args[0] && this.value(e.args[0], scope)
      if (frames === undefined || !Number.isFinite(frames))
        this.note(
          line,
          `${e.name}(${e.args.map(shortText).join(', ')}): left out`
        )
      else if (frames > 0)
        out.push({
          kind: 'wait',
          token: `W${Math.max(1, Math.round(frames))}f`,
        })
      return 'normal'
    }
    if (SETUP_CALLS.has(e.name)) return 'normal'
    // (a shard picked up where the rotation says: "PU", "PU[pyro]")
    if (e.name === 'pick_up_crystallize') {
      const arg = e.args[0]
      const element = arg?.kind === 'string' ? arg.value.toLowerCase() : 'any'
      if (['any', 'pyro', 'hydro', 'electro', 'cryo'].includes(element))
        out.push({
          kind: 'wait',
          token: element === 'any' ? 'PU' : `PU[${element}]`,
        })
      else this.note(line, `pick_up_crystallize("${element}"): left out`)
      return 'normal'
    }
    const fn = this.fns.get(e.name)
    if (fn) {
      if (this.depth >= 20) {
        this.note(line, `${e.name}(…) calls itself too deep: left out`)
        return 'normal'
      }
      const inner = createScope(this.root)
      fn.params.forEach((p, i) =>
        inner.vars.set(p, e.args[i] && this.value(e.args[i], scope))
      )
      this.depth++
      this.run(fn.body, inner, out)
      this.depth--
      // (a function's return, break or continue stays in it)
      return 'normal'
    }
    this.note(line, `${e.name}(…): left out`)
    return 'normal'
  }
}

/**
 * A gcsim config or script as the writer's rotation: actions as its words, the loop's first pass
 * (and what comes before the loop) as the first rotation when it differs, ready checks as
 * "Q?" / "[Q? … : …]". The rest of gcsim's logic is followed where it can be (loop counts, let,
 * fn); what depends on the fight's state is played as if true, each such place in `notes`.
 */
export function gcsimRotation(
  text: string,
  members: readonly RotationMember[]
): GcsimConversion {
  const script = parseGcsimScript(text)
  const player = new Player(members)
  const note = (line: number | undefined, text: string) =>
    player.note(line, text)
  if (script.error)
    player.note(script.error.line, `${script.error.message} (read up to here)`)
  const top = withPatience(withoutShardPickups(script.body))
  for (const s of top)
    if (s.kind === 'fn')
      player.fns.set(s.name, { params: s.params, body: s.body })
  let main = -1
  const empty = createScope()
  for (let i = top.length - 1; i >= 0; i--) {
    const s = top[i]
    if (
      (s.kind === 'for' || s.kind === 'while') &&
      player.acts(s.body) &&
      !(s.cond && hasLiveField(s.cond))
    ) {
      const endless =
        s.kind === 'for'
          ? !s.cond || player.value(s.cond, empty) === 1
          : !!player.value(s.cond, empty)
      // (a bounded single-character combo loop without a Burst or pass-varying branch is not the main loop)
      if (
        !endless &&
        !bodyHasBurst(s.body, player.fns) &&
        !loopVariesByPass(s, player.fns)
      ) {
        const preActors = actionActors(top.slice(0, i), player.fns, norm)
        const loopActors = actionActors(s.body, player.fns, norm)
        const preOutside = [...preActors].some((a) => !loopActors.has(a))
        if (preOutside && loopActors.size <= 1) continue
      }
      main = i
      break
    }
  }
  const scope = player.root
  let opener: Item[] = []
  let rotation: Item[] = []
  if (main < 0) player.run(top, scope, rotation)
  else {
    const loop = top[main] as Extract<GcsimStmt, { kind: 'for' | 'while' }>
    player.run(top.slice(0, main), scope, opener)
    if (player.acts(top.slice(main + 1)))
      player.note(top[main + 1].line, 'actions after the loop are left out')
    const loopScope = createScope(scope)
    if (loop.kind === 'for' && loop.init)
      player.run([loop.init], loopScope, opener)
    // gcsim's first passes, one by one (a pass that depends on the loop's count differs); each
    // pass's notes kept apart, for only the passes used to say theirs
    const before = player.takeNotes()
    const passNotes: GcsimNote[][] = []
    const passes: Item[][] = []
    for (let pass = 0; pass < 4; pass++) {
      const cond =
        loop.kind === 'for' && !loop.cond
          ? true
          : player.condition(loop.cond!, loopScope, loop.line)
      if (cond === false) break
      const out: Item[] = []
      const flow = player.run(loop.body, createScope(loopScope), out)
      passes.push(out)
      passNotes.push(player.takeNotes())
      if (flow === 'break' || flow === 'return') break
      if (loop.kind === 'for' && loop.post)
        player.run([loop.post], loopScope, [])
    }
    const texts = passes.map((p) =>
      textOf(
        toSteps(p, () => undefined, player.activeMember),
        false
      )
    )
    const pre = opener
    let used: number[]
    if (passes.length <= 1) {
      rotation = passes[0] ?? []
      used = [0]
    } else if (passes.length === 2 || texts[1] === texts[2]) {
      rotation = passes[1]
      opener =
        texts[0] === texts[1] && !pre.length ? [] : [...pre, ...passes[0]]
      used = opener.length ? [0, 1] : [1]
    } else if (texts[0] === texts[2] && !pre.length) {
      // (passes alternating: two as one rotation, from the first)
      rotation = [...passes[0], ...passes[1]]
      opener = []
      used = [0, 1]
    } else {
      rotation = [...passes[1], ...passes[2]]
      opener = [...pre, ...passes[0]]
      used = [0, 1, 2]
    }
    for (const n of before) player.note(n.line, n.text)
    for (const k of used)
      for (const n of passNotes[k] ?? []) player.note(n.line, n.text)
    if (used.length === 3 && passes.length > 3 && texts[3] !== texts[1])
      player.note(
        loop.line,
        'the loop changes every pass: its 2nd and 3rd passes are the rotation'
      )
  }
  const rotationText = textOf(
    toSteps(rotation, note, player.activeMember),
    true
  )
  const openerText = textOf(toSteps(opener, note, player.activeMember), false)
  if (!rotationText && !openerText && !player.notes.length && text.trim())
    player.note(undefined, 'no actions found')
  return {
    rotation: rotationText,
    opener: openerText,
    notes: player.notes,
    names: [...player.names].map(([written, n]) => ({ written, ...n })),
  }
}
