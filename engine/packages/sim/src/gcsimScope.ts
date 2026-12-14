import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { GcsimExpr, GcsimStmt } from './gcsimScript'
import { kitModels } from './kits'
import { gcsimFieldRead } from './simConditions'

/** A lexical scope for gcsim variables: `let` writes locally, assignments update the owning scope */
export interface GcsimScope {
  vars: Map<string, number | undefined>
  parent?: GcsimScope
}

export const createScope = (parent?: GcsimScope): GcsimScope => ({
  vars: new Map(),
  parent,
})

export function getVar(scope: GcsimScope, name: string): number | undefined {
  for (let cur: GcsimScope | undefined = scope; cur; cur = cur.parent)
    if (cur.vars.has(name)) return cur.vars.get(name)
  return undefined
}

export function setVar(
  scope: GcsimScope,
  name: string,
  value: number | undefined
) {
  let root = scope
  for (let cur: GcsimScope | undefined = scope; cur; cur = cur.parent) {
    if (cur.vars.has(name)) {
      cur.vars.set(name, value)
      return
    }
    root = cur
  }
  root.vars.set(name, value)
}

export function cloneScope(scope: GcsimScope): GcsimScope {
  return {
    vars: new Map(scope.vars),
    parent: scope.parent ? cloneScope(scope.parent) : undefined,
  }
}

/**
 * Merge two speculative branch scopes back into `target`: a variable the branches set to different
 * values keeps the first branch's (`assumed`, so every later read agrees), one unknown in either
 * becomes unknown
 */
export function mergeScopes(
  target: GcsimScope,
  a: GcsimScope,
  b: GcsimScope,
  assumed?: Set<string>
) {
  let t: GcsimScope | undefined = target
  let ca: GcsimScope | undefined = a
  let cb: GcsimScope | undefined = b
  while (t && ca && cb) {
    for (const k of new Set([
      ...t.vars.keys(),
      ...ca.vars.keys(),
      ...cb.vars.keys(),
    ])) {
      const va = ca.vars.get(k)
      const vb = cb.vars.get(k)
      if (va === vb) {
        if (t.vars.has(k) || ca.vars.has(k)) t.vars.set(k, va)
      } else if (t.vars.has(k)) {
        const both = va !== undefined && vb !== undefined
        t.vars.set(k, both ? va : undefined)
        if (both) assumed?.add(k)
      }
    }
    t = t.parent
    ca = ca.parent
    cb = cb.parent
  }
}

/** The variables of `names` that `e` reads */
export function readsAny(e: GcsimExpr, names: ReadonlySet<string>): string[] {
  if (!names.size) return []
  const found = new Set<string>()
  const walk = (x: GcsimExpr) => {
    if (x.kind === 'ident' && names.has(x.name)) found.add(x.name)
    else if (x.kind === 'unary') walk(x.arg)
    else if (x.kind === 'binary') {
      walk(x.left)
      walk(x.right)
    } else if (x.kind === 'call') x.args.forEach(walk)
  }
  walk(e)
  return [...found]
}

/** A view of `scope` where variables in `masked` read as unknown (mutated inside a loop body) */
export function maskScope(
  scope: GcsimScope,
  masked: ReadonlySet<string>
): GcsimScope {
  if (!masked.size) return scope
  const vars = new Map<string, number | undefined>()
  for (const name of masked) vars.set(name, undefined)
  return { vars, parent: scope }
}

/** Variable names assigned inside `body` (and any known helper functions it calls) */
export function mutatedVars(
  body: readonly GcsimStmt[],
  fns: ReadonlyMap<string, { body: GcsimStmt[] }>,
  out = new Set<string>(),
  seen = new Set<string>()
): Set<string> {
  const walkExpr = (e: GcsimExpr) => {
    if (e.kind === 'call' && !seen.has(e.name) && fns.has(e.name)) {
      seen.add(e.name)
      mutatedVars(fns.get(e.name)!.body, fns, out, seen)
    }
    if (e.kind === 'unary') walkExpr(e.arg)
    else if (e.kind === 'binary') {
      walkExpr(e.left)
      walkExpr(e.right)
    } else if (e.kind === 'call') e.args.forEach(walkExpr)
  }
  for (const s of body) {
    switch (s.kind) {
      case 'assign':
        out.add(s.name)
        walkExpr(s.value)
        break
      case 'let':
        walkExpr(s.value)
        break
      case 'expr':
        walkExpr(s.expr)
        break
      case 'if':
        walkExpr(s.cond)
        mutatedVars(s.body, fns, out, seen)
        mutatedVars(s.otherwise, fns, out, seen)
        break
      case 'while':
        walkExpr(s.cond)
        mutatedVars(s.body, fns, out, seen)
        break
      case 'for':
        if (s.init) mutatedVars([s.init], fns, out, seen)
        if (s.cond) walkExpr(s.cond)
        if (s.post) mutatedVars([s.post], fns, out, seen)
        mutatedVars(s.body, fns, out, seen)
        break
      case 'block':
        mutatedVars(s.body, fns, out, seen)
        break
      case 'switch':
        if (s.value) walkExpr(s.value)
        for (const c of s.cases) mutatedVars(c.body, fns, out, seen)
        break
    }
  }
  return out
}

/** Character names referenced by action statements in `body` (including called helper functions) */
export function actionActors(
  body: readonly GcsimStmt[],
  fns: ReadonlyMap<string, { body: GcsimStmt[] }>,
  norm: (s: string) => string,
  out = new Set<string>(),
  seen = new Set<string>()
): Set<string> {
  for (const s of body) {
    switch (s.kind) {
      case 'action':
        out.add(norm(s.character))
        break
      case 'expr':
        if (
          s.expr.kind === 'call' &&
          !seen.has(s.expr.name) &&
          fns.has(s.expr.name)
        ) {
          seen.add(s.expr.name)
          actionActors(fns.get(s.expr.name)!.body, fns, norm, out, seen)
        }
        break
      case 'if':
        actionActors(s.body, fns, norm, out, seen)
        actionActors(s.otherwise, fns, norm, out, seen)
        break
      case 'while':
      case 'for':
      case 'block':
        actionActors(s.body, fns, norm, out, seen)
        break
      case 'switch':
        for (const c of s.cases) actionActors(c.body, fns, norm, out, seen)
        break
    }
  }
  return out
}

/** Flatten a conjunction (`a && b && c`) into its leaf operands */
export function splitAnd(e: GcsimExpr): GcsimExpr[] {
  return e.kind === 'binary' && e.op === '&&'
    ? [...splitAnd(e.left), ...splitAnd(e.right)]
    : [e]
}

/** Combine expressions with `&&` */
export function joinAnd(parts: readonly GcsimExpr[]): GcsimExpr {
  return parts.reduce((left, right) => ({
    kind: 'binary',
    op: '&&',
    left,
    right,
  }))
}

/** Whether a loop's body leaves it early (break, continue, return): no "while" block for it */
export function leavesLoop(body: readonly GcsimStmt[]): boolean {
  return body.some((s) => {
    switch (s.kind) {
      case 'break':
      case 'continue':
      case 'return':
        return true
      case 'if':
        return leavesLoop(s.body) || leavesLoop(s.otherwise)
      case 'block':
        return leavesLoop(s.body)
      case 'switch':
        return s.cases.some((c) => leavesLoop(c.body))
      default:
        return false
    }
  })
}

/** Whether an expression reads live fight state (".x.bolratio", ".element.t0.pyro", etc.) */
export function hasLiveField(e: GcsimExpr): boolean {
  switch (e.kind) {
    case 'field':
      return true
    case 'unary':
      return hasLiveField(e.arg)
    case 'binary':
      return hasLiveField(e.left) || hasLiveField(e.right)
    case 'call':
      return e.args.some(hasLiveField)
    default:
      return false
  }
}

/** A condition on a cooldown or readiness (".x.skill.cd > 0", "!.x.swap.ready") */
export function waitsForCooldown(e: GcsimExpr): boolean {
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

/** Whether `body` plays any actions (directly or via called helper functions) */
export function bodyActs(
  body: readonly GcsimStmt[],
  fns: ReadonlyMap<string, { body: GcsimStmt[] }>,
  seen = new Set<string>()
): boolean {
  const inExpr = (e: GcsimExpr): boolean =>
    e.kind === 'call' &&
    (e.name === 'execute_action' ||
      (!seen.has(e.name) &&
        fns.has(e.name) &&
        (seen.add(e.name), bodyActs(fns.get(e.name)!.body, fns, seen))))
  return body.some((s) => {
    switch (s.kind) {
      case 'action':
        return true
      case 'expr':
        return inExpr(s.expr)
      case 'if':
        return bodyActs(s.body, fns, seen) || bodyActs(s.otherwise, fns, seen)
      case 'while':
      case 'for':
      case 'block':
        return bodyActs(s.body, fns, seen)
      case 'switch':
        return s.cases.some((c) => bodyActs(c.body, fns, seen))
      default:
        return false
    }
  })
}

/** Whether `body` casts a Burst (directly or via called helper functions) */
export function bodyHasBurst(
  body: readonly GcsimStmt[],
  fns: ReadonlyMap<string, { body: GcsimStmt[] }>,
  seen = new Set<string>()
): boolean {
  for (const s of body) {
    switch (s.kind) {
      case 'action':
        if (s.actions.some((a) => a.verb === 'burst')) return true
        break
      case 'expr':
        if (
          s.expr.kind === 'call' &&
          !seen.has(s.expr.name) &&
          fns.has(s.expr.name)
        ) {
          seen.add(s.expr.name)
          if (bodyHasBurst(fns.get(s.expr.name)!.body, fns, seen)) return true
        }
        break
      case 'if':
        if (
          bodyHasBurst(s.body, fns, seen) ||
          bodyHasBurst(s.otherwise, fns, seen)
        )
          return true
        break
      case 'while':
      case 'for':
      case 'block':
        if (bodyHasBurst(s.body, fns, seen)) return true
        break
      case 'switch':
        if (s.cases.some((c) => bodyHasBurst(c.body, fns, seen))) return true
        break
    }
  }
  return false
}

function exprReadsAny(e: GcsimExpr, vars: ReadonlySet<string>): boolean {
  switch (e.kind) {
    case 'ident':
      return vars.has(e.name)
    case 'unary':
      return exprReadsAny(e.arg, vars)
    case 'binary':
      return exprReadsAny(e.left, vars) || exprReadsAny(e.right, vars)
    case 'call':
      return e.args.some((a) => exprReadsAny(a, vars))
    default:
      return false
  }
}

/** Whether a bounded loop branches on its counter variable (varies across passes) */
export function loopVariesByPass(
  loop: Extract<GcsimStmt, { kind: 'for' | 'while' }>,
  fns: ReadonlyMap<string, { body: GcsimStmt[] }>
): boolean {
  const vars = mutatedVars(loop.body, fns)
  if (loop.kind === 'for') {
    if (loop.init?.kind === 'let') vars.add(loop.init.name)
    if (loop.init?.kind === 'assign') vars.add(loop.init.name)
    if (loop.post?.kind === 'assign') vars.add(loop.post.name)
  }
  if (!vars.size) return false
  const branches = (body: readonly GcsimStmt[]): boolean =>
    body.some((s) => {
      switch (s.kind) {
        case 'if':
          return (
            exprReadsAny(s.cond, vars) ||
            branches(s.body) ||
            branches(s.otherwise)
          )
        case 'switch':
          return (
            (!!s.value && exprReadsAny(s.value, vars)) ||
            s.cases.some(
              (c) =>
                (c.values?.some((v) => exprReadsAny(v, vars)) ?? false) ||
                branches(c.body)
            )
          )
        case 'block':
        case 'while':
        case 'for':
          return branches(s.body)
        default:
          return false
      }
    })
  return branches(loop.body)
}

/** A loop that only waits for something ("while !.x.skill.ready { wait(1); }"): our sim waits by itself */
export function isWaitsOnly(
  body: readonly GcsimStmt[],
  waitCalls: ReadonlySet<string>,
  setupCalls: ReadonlySet<string>
): boolean {
  return body.every(
    (s) =>
      (s.kind === 'expr' &&
        s.expr.kind === 'call' &&
        (waitCalls.has(s.expr.name) || setupCalls.has(s.expr.name))) ||
      s.kind === 'assign' ||
      s.kind === 'let'
  )
}

export function evalBinaryOp(
  op: string,
  l: number,
  r: number
): number | undefined {
  switch (op) {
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
    default:
      return undefined
  }
}

export function evalBuiltinCall(
  name: string,
  args: readonly number[]
): number | undefined {
  const [a] = args
  switch (name) {
    case 'is_even':
      return +(Math.round(a) % 2 === 0)
    case 'max':
      return Math.max(...args)
    case 'min':
      return Math.min(...args)
    case 'sign':
      return Math.sign(a)
    default:
      return undefined
  }
}

/**
 * The condition with what does not depend on the fight worked out ("i % 2 == 0 && .x.status.y"
 * on pass 0: ".x.status.y"; on pass 1: 0), as "&&" and "||" short-circuit
 */
export function foldExpr(
  e: GcsimExpr,
  evalValue: (x: GcsimExpr) => number | undefined
): GcsimExpr {
  const fixed = evalValue(e)
  if (fixed !== undefined) return { kind: 'number', value: fixed }
  if (e.kind === 'unary') return { ...e, arg: foldExpr(e.arg, evalValue) }
  if (e.kind !== 'binary') return e
  const left = foldExpr(e.left, evalValue)
  const right = foldExpr(e.right, evalValue)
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
export function liveTextOf(
  e: GcsimExpr,
  scope: GcsimScope,
  keys: readonly CharacterKey[]
): string | undefined {
  const wrap = (x: GcsimExpr, t: string) => (x.kind === 'binary' ? `(${t})` : t)
  const text = (x: GcsimExpr): string | undefined => {
    switch (x.kind) {
      case 'number':
        return String(x.value)
      case 'string':
        return JSON.stringify(x.value)
      case 'ident': {
        const v = getVar(scope, x.name)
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
