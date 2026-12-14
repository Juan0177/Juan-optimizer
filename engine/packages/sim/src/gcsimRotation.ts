import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { actionWords, shortText } from './gcsimActions'
import { GCSIM_NAMES } from './gcsimNames'
import { type GcsimExpr, type GcsimStmt, parseGcsimScript } from './gcsimScript'
import { type Item, textOf, toSteps } from './gcsimSteps'
import { kitModels } from './kits'
import type { RotationMember } from './parse'
import { gcsimFieldRead } from './simConditions'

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
  /** The script's names for characters, and the member each is (none: not in the team) */
  names: { written: string; characterKey?: CharacterKey }[]
}

/**
 * Whether pasted text is gcsim rather than a written rotation: a config's character lines
 * ("xiangling char …", "xiangling add …") or an action line ("xiangling skill, attack:3;")
 */
export function looksLikeGcsim(text: string) {
  return (
    /^\s*\w+\s+(?:char|add)\s+\w/m.test(text) ||
    /^\s*\w+\s+(?:skill|burst|attack|charge|high_plunge|low_plunge|aim|dash|jump|walk|swap)\b[^\n]*;/m.test(
      text
    )
  )
}

type Check = { member: RotationMember; action: 'Q' | 'E'; negated: boolean }
type Condition = boolean | Check | undefined

type Flow = 'normal' | 'break' | 'continue' | 'return'
type Env = Map<string, number | undefined>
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

/** Whether a loop's body leaves it early (break, continue, return): no "while" block for it */
function leaves(body: GcsimStmt[]): boolean {
  return body.some((s) => {
    switch (s.kind) {
      case 'break':
      case 'continue':
      case 'return':
        return true
      case 'if':
        return leaves(s.body) || leaves(s.otherwise)
      case 'block':
        return leaves(s.body)
      case 'switch':
        return s.cases.some((c) => leaves(c.body))
      default:
        return false
    }
  })
}

/** A condition on a cooldown or readiness (".x.skill.cd > 0", "!.x.swap.ready") */
function waitsForCooldown(e: GcsimExpr): boolean {
  switch (e.kind) {
    case 'field':
      return ['ready', 'cd'].includes(e.path.at(-1)!)
    case 'unary':
      return waitsForCooldown(e.arg)
    case 'binary':
      return waitsForCooldown(e.left) || waitsForCooldown(e.right)
    default:
      return false
  }
}

class Player {
  readonly notes: GcsimNote[] = []
  readonly names = new Map<string, CharacterKey | undefined>()
  readonly fns = new Map<string, Fn>()
  private steps = 0
  private depth = 0

  constructor(private readonly members: readonly RotationMember[]) {}

  note(line: number | undefined, text: string) {
    if (!this.notes.some((n) => n.line === line && n.text === text))
      this.notes.push({ line, text })
  }

  member(written: string, line: number): RotationMember | undefined {
    const name = norm(written)
    const key = GCSIM_NAMES[name]
    const found =
      (key && this.members.find((m) => m.characterKey === key)) ||
      this.members.find(
        (m) => m.characterKey.toLowerCase() === name || norm(m.name) === name
      ) ||
      (() => {
        // (a name's start, as the writer reads one: "xilo", "furi")
        if (name.length < 3) return undefined
        const starts = this.members.filter(
          (m) =>
            m.characterKey.toLowerCase().startsWith(name) ||
            norm(m.name).startsWith(name)
        )
        return starts.length === 1 ? starts[0] : undefined
      })()
    if (!this.names.has(written)) {
      this.names.set(written, found?.characterKey)
      if (!found)
        this.note(
          line,
          `"${written}" is not in this team: its actions are left out`
        )
    }
    return found
  }

  value(e: GcsimExpr, env: Env): number | undefined {
    switch (e.kind) {
      case 'number':
        return e.value
      case 'ident':
        return env.get(e.name)
      case 'unary': {
        const v = this.value(e.arg, env)
        if (v === undefined) return undefined
        return e.op === '!' ? (v ? 0 : 1) : -v
      }
      case 'binary': {
        const l = this.value(e.left, env)
        if (e.op === '&&' && l === 0) return 0
        if (e.op === '||' && l !== undefined && l !== 0) return 1
        const r = this.value(e.right, env)
        if (e.op === '&&' && r === 0) return 0
        if (e.op === '||' && r !== undefined && r !== 0) return 1
        if (l === undefined || r === undefined) return undefined
        switch (e.op) {
          case '+':
            return l + r
          case '-':
            return l - r
          case '*':
            return l * r
          case '/':
            return r === 0 ? undefined : l / r
          case '%':
            return r === 0 ? undefined : l % r
          case '==':
            return +(l === r)
          case '!=':
            return +(l !== r)
          case '<':
            return +(l < r)
          case '>':
            return +(l > r)
          case '<=':
            return +(l <= r)
          case '>=':
            return +(l >= r)
          case '&&':
            return +(!!l && !!r)
          case '||':
            return +(!!l || !!r)
        }
        return undefined
      }
      case 'call': {
        const args = e.args.map((a) => this.value(a, env))
        if (args.some((a) => a === undefined)) return undefined
        const [a] = args as number[]
        switch (e.name) {
          case 'is_even':
            return +(Math.round(a) % 2 === 0)
          case 'max':
            return Math.max(...(args as number[]))
          case 'min':
            return Math.min(...(args as number[]))
          case 'sign':
            return Math.sign(a)
        }
        return undefined
      }
      default:
        return undefined
    }
  }

  /**
   * The condition with what does not depend on the fight worked out ("i % 2 == 0 && .x.status.y"
   * on pass 0: ".x.status.y"; on pass 1: 0), as "&&" and "||" short-circuit
   */
  fold(e: GcsimExpr, env: Env): GcsimExpr {
    const fixed = this.value(e, env)
    if (fixed !== undefined) return { kind: 'number', value: fixed }
    if (e.kind === 'unary') return { ...e, arg: this.fold(e.arg, env) }
    if (e.kind !== 'binary') return e
    const left = this.fold(e.left, env)
    const right = this.fold(e.right, env)
    const num = (x: GcsimExpr) => (x.kind === 'number' ? x.value : undefined)
    const l = num(left)
    const r = num(right)
    if (e.op === '&&') {
      if (l === 0 || r === 0) return { kind: 'number', value: 0 }
      if (l !== undefined) return right
      if (r !== undefined) return left
    }
    if (e.op === '||') {
      if ((l ?? 0) !== 0 || (r ?? 0) !== 0) return { kind: 'number', value: 1 }
      if (l !== undefined) return right
      if (r !== undefined) return left
    }
    return { ...e, left, right }
  }

  /**
   * A condition the simulation reads in the fight, as gcsim text ("{if .clorinde.bolratio >= 1:
   * …}"): variables as their values; none when it has a field the simulation can't read, a
   * variable with no value or a call other than f() and rand()
   */
  liveText(e: GcsimExpr, env: Env): string | undefined {
    const keys = this.members.map((m) => m.characterKey)
    const wrap = (x: GcsimExpr, t: string) =>
      x.kind === 'binary' ? `(${t})` : t
    const text = (x: GcsimExpr): string | undefined => {
      switch (x.kind) {
        case 'number':
          return String(x.value)
        case 'string':
          return JSON.stringify(x.value)
        case 'ident': {
          const v = env.get(x.name)
          return v === undefined ? undefined : String(v)
        }
        case 'field':
          return gcsimFieldRead(x.path, keys, kitModels)
            ? `.${x.path.join('.')}`
            : undefined
        case 'unary': {
          const a = text(x.arg)
          return a === undefined ? undefined : `${x.op}${wrap(x.arg, a)}`
        }
        case 'binary': {
          const l = text(x.left)
          const r = text(x.right)
          return l === undefined || r === undefined
            ? undefined
            : `${wrap(x.left, l)} ${x.op} ${wrap(x.right, r)}`
        }
        case 'call':
          return (x.name === 'f' || x.name === 'rand') && !x.args.length
            ? `${x.name}()`
            : undefined
        default:
          return undefined
      }
    }
    return text(e)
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
    env: Env,
    line: number,
    whole: GcsimExpr = e
  ): Condition {
    const check = this.check(e, line)
    if (check) return check
    if (e.kind === 'binary' && (e.op === '&&' || e.op === '||')) {
      const l = this.condition(e.left, env, line, whole)
      const r = this.condition(e.right, env, line, whole)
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
    const v = this.value(e, env)
    return v === undefined ? undefined : v !== 0
  }

  /** Whether statements play anything (actions, here or in a function they call) */
  acts(body: GcsimStmt[], seen = new Set<string>()): boolean {
    const inExpr = (e: GcsimExpr): boolean =>
      e.kind === 'call' &&
      (e.name === 'execute_action' ||
        (!seen.has(e.name) &&
          this.fns.has(e.name) &&
          (seen.add(e.name), this.acts(this.fns.get(e.name)!.body, seen))))
    return body.some((s) => {
      switch (s.kind) {
        case 'action':
          return true
        case 'expr':
          return inExpr(s.expr)
        case 'if':
          return this.acts(s.body, seen) || this.acts(s.otherwise, seen)
        case 'while':
        case 'for':
        case 'block':
          return this.acts(s.body, seen)
        case 'switch':
          return s.cases.some((c) => this.acts(c.body, seen))
        default:
          return false
      }
    })
  }

  /** A loop that only waits for something ("while !.x.skill.ready { wait(1); }"): our sim waits by itself */
  private waitsOnly(body: GcsimStmt[]) {
    return body.every(
      (s) =>
        (s.kind === 'expr' &&
          s.expr.kind === 'call' &&
          (WAIT_CALLS.has(s.expr.name) || SETUP_CALLS.has(s.expr.name))) ||
        s.kind === 'assign' ||
        s.kind === 'let'
    )
  }

  run(body: GcsimStmt[], env: Env, out: Item[]): Flow {
    for (const s of body) {
      if (++this.steps > MOST_STEPS) {
        this.note(undefined, 'the script runs too long: the rest is left out')
        return 'return'
      }
      const flow = this.statement(s, env, out)
      if (flow !== 'normal') return flow
    }
    return 'normal'
  }

  private statement(s: GcsimStmt, env: Env, out: Item[]): Flow {
    switch (s.kind) {
      case 'config':
        return 'normal'
      case 'action': {
        const member = this.member(s.character, s.line)
        if (!member) return 'normal'
        for (const action of s.actions) {
          const tokens = actionWords(
            action,
            member,
            (e) => this.value(e, env),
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
        else env.set(s.name, this.value(s.value, env))
        return 'normal'
      case 'assign': {
        const v = this.value(s.value, env)
        const old = env.get(s.name)
        env.set(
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
        if (s.expr.kind === 'call') return this.call(s.expr, env, out, s.line)
        return 'normal'
      case 'block':
        return this.run(s.body, env, out)
      case 'return':
        return 'return'
      case 'break':
        return 'break'
      case 'continue':
        return 'continue'
      case 'if': {
        // (what reads the fight beyond one ready check: a block on its condition, read as it plays)
        const folded = this.fold(s.cond, env)
        const live =
          folded.kind !== 'number' && !this.check(folded, s.line)
            ? this.liveText(folded, env)
            : undefined
        if (live !== undefined) {
          const ready: Item[] = []
          const otherwise: Item[] = []
          this.run(s.body, env, ready)
          this.run(s.otherwise, env, otherwise)
          out.push({ kind: 'cond', text: live, ready, otherwise, line: s.line })
          return 'normal'
        }
        const c = this.condition(s.cond, env, s.line)
        if (c === true) return this.run(s.body, env, out)
        if (c === false) return this.run(s.otherwise, env, out)
        if (c === undefined) {
          this.note(s.line, `if ${shortText(s.cond)}: played as if true`)
          return this.run(s.body, env, out)
        }
        const ready: Item[] = []
        const otherwise: Item[] = []
        this.run(s.body, env, ready)
        this.run(s.otherwise, env, otherwise)
        out.push({
          kind: 'check',
          member: c.member,
          action: c.action,
          ready: c.negated ? otherwise : ready,
          otherwise: c.negated ? ready : otherwise,
          line: s.line,
        })
        return 'normal'
      }
      case 'while':
      case 'for': {
        // (a loop on the fight: a "while" block, its condition read as it plays; a wait for a
        // cooldown our simulation does by itself)
        if (
          s.kind === 'while' &&
          this.value(s.cond, env) === undefined &&
          !(this.waitsOnly(s.body) && waitsForCooldown(s.cond)) &&
          !leaves(s.body)
        ) {
          const folded = this.fold(s.cond, env)
          const live =
            folded.kind === 'number' ? undefined : this.liveText(folded, env)
          if (live !== undefined) {
            const body: Item[] = []
            if (this.run(s.body, env, body) === 'return') return 'return'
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
        if (s.kind === 'for' && s.init) this.statement(s.init, env, out)
        const endless =
          s.kind === 'for'
            ? !s.cond || this.value(s.cond, new Map()) === 1
            : !!this.value(s.cond, new Map())
        for (let pass = 0; ; pass++) {
          const c =
            s.kind === 'for' && !s.cond
              ? true
              : this.condition(s.cond!, env, s.line)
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
              env,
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
          const flow = this.run(s.body, env, out)
          if (flow === 'return') return 'return'
          if (flow === 'break') return 'normal'
          if (s.kind === 'for' && s.post) this.statement(s.post, env, out)
          if (!followed) return 'normal'
          // (a loop with no end inside the rotation: once)
          if (endless) {
            this.note(s.line, `${s.kind} with no end: played once`)
            return 'normal'
          }
        }
      }
      case 'switch': {
        // (no value: its cases are an if / else if chain)
        if (!s.value) {
          const chain = s.cases.reduceRight<GcsimStmt[]>(
            (otherwise, c) =>
              c.values
                ? [
                    {
                      line: s.line,
                      kind: 'if',
                      cond: c.values[0],
                      body: c.body,
                      otherwise,
                    },
                  ]
                : c.body,
            []
          )
          return this.run(chain, env, out)
        }
        const v = this.value(s.value, env)
        let at =
          v === undefined
            ? -1
            : s.cases.findIndex((c) =>
                c.values?.some((x) => this.value(x, env) === v)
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
          const flow = this.run(s.cases[at].body, env, out)
          if (flow === 'return' || flow === 'continue') return flow
          if (flow === 'break' || !s.cases[at].fallthrough) break
        }
        return 'normal'
      }
    }
  }

  private call(
    e: Extract<GcsimExpr, { kind: 'call' }>,
    env: Env,
    out: Item[],
    line: number
  ): Flow {
    if (WAIT_CALLS.has(e.name)) {
      const frames = e.args[0] && this.value(e.args[0], env)
      if (frames === undefined || Number.isNaN(frames))
        this.note(
          line,
          `${e.name}(${e.args.map(shortText).join(', ')}): left out`
        )
      else if (frames > 0)
        out.push({ kind: 'wait', token: `W${Math.round(frames)}f` })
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
      const inner: Env = new Map(env)
      fn.params.forEach((p, i) =>
        inner.set(p, e.args[i] && this.value(e.args[i], env))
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
  const top = script.body
  for (const s of top)
    if (s.kind === 'fn')
      player.fns.set(s.name, { params: s.params, body: s.body })
  let main = -1
  for (let i = top.length - 1; i >= 0; i--) {
    const s = top[i]
    if ((s.kind === 'for' || s.kind === 'while') && player.acts(s.body)) {
      main = i
      break
    }
  }
  const env: Env = new Map()
  let opener: Item[] = []
  let rotation: Item[] = []
  if (main < 0) player.run(top, env, rotation)
  else {
    const loop = top[main] as Extract<GcsimStmt, { kind: 'for' | 'while' }>
    player.run(top.slice(0, main), env, opener)
    if (player.acts(top.slice(main + 1)))
      player.note(top[main + 1].line, 'actions after the loop are left out')
    if (loop.kind === 'for' && loop.init) player.run([loop.init], env, opener)
    // gcsim's first passes, one by one (a pass that depends on the loop's count differs); each
    // pass's notes kept apart, for only the passes used to say theirs
    const before = player.notes.splice(0)
    const passNotes: GcsimNote[][] = []
    const passes: Item[][] = []
    for (let pass = 0; pass < 4; pass++) {
      const cond =
        loop.kind === 'for' && !loop.cond
          ? true
          : player.condition(loop.cond!, env, loop.line)
      if (cond === false) break
      const out: Item[] = []
      const flow = player.run(loop.body, env, out)
      passes.push(out)
      passNotes.push(player.notes.splice(0))
      if (flow === 'break' || flow === 'return') break
      if (loop.kind === 'for' && loop.post) player.run([loop.post], env, [])
    }
    const texts = passes.map((p) =>
      textOf(
        toSteps(p, () => undefined),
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
    player.notes.push(...before)
    for (const k of used)
      for (const n of passNotes[k] ?? []) player.note(n.line, n.text)
    if (used.length === 3 && passes.length > 3 && texts[3] !== texts[1])
      player.note(
        loop.line,
        'the loop changes every pass: its 2nd and 3rd passes are the rotation'
      )
  }
  const rotationText = textOf(toSteps(rotation, note), true)
  const openerText = textOf(toSteps(opener, note), false)
  if (!rotationText && !openerText && !player.notes.length && text.trim())
    player.note(undefined, 'no actions found')
  return {
    rotation: rotationText,
    opener: openerText,
    notes: player.notes,
    names: [...player.names].map(([written, characterKey]) => ({
      written,
      characterKey,
    })),
  }
}
