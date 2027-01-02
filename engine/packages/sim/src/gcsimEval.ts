import type { GcsimExpr } from './gcsimScript'

export type GcsimValue = number | string

/** Where a gcsim condition reads the fight: a field ("xiangling.burst.ready") or a call ("f()") */
export interface GcsimLookup {
  field(path: readonly string[]): GcsimValue | undefined
  call(name: string, args: readonly GcsimValue[]): GcsimValue | undefined
}

const truth = (v: GcsimValue) => (typeof v === 'string' ? v !== '' : v !== 0)
const num = (v: GcsimValue) => (typeof v === 'number' ? v : Number(v) || 0)
const equal = (a: GcsimValue, b: GcsimValue) => a === b

/**
 * A gcsim expression's value as gcsl has it: comparisons and logic 1 or 0, "!" of 0 is 1. Fields and
 * calls the lookup can't answer are 0, and named in `unknown`
 */
export function evaluateGcsim(
  expr: GcsimExpr,
  lookup: GcsimLookup,
  unknown?: Set<string>
): GcsimValue {
  const value = (e: GcsimExpr): GcsimValue => {
    switch (e.kind) {
      case 'number':
      case 'string':
        return e.value
      case 'field': {
        const v = lookup.field(e.path)
        if (v === undefined) unknown?.add(`.${e.path.join('.')}`)
        return v ?? 0
      }
      case 'call': {
        const v = lookup.call(e.name, e.args.map(value))
        if (v === undefined) unknown?.add(`${e.name}()`)
        return v ?? 0
      }
      case 'unary': {
        const a = value(e.arg)
        return e.op === '!' ? (truth(a) ? 0 : 1) : -num(a)
      }
      case 'binary': {
        if (e.op === '&&')
          return truth(value(e.left)) && truth(value(e.right)) ? 1 : 0
        if (e.op === '||')
          return truth(value(e.left)) || truth(value(e.right)) ? 1 : 0
        const a = value(e.left)
        const b = value(e.right)
        switch (e.op) {
          case '==':
            return equal(a, b) ? 1 : 0
          case '!=':
            return equal(a, b) ? 0 : 1
          case '<':
            return num(a) < num(b) ? 1 : 0
          case '>':
            return num(a) > num(b) ? 1 : 0
          case '<=':
            return num(a) <= num(b) ? 1 : 0
          case '>=':
            return num(a) >= num(b) ? 1 : 0
          case '+':
            return num(a) + num(b)
          case '-':
            return num(a) - num(b)
          case '*':
            return num(a) * num(b)
          case '/':
            return num(b) ? num(a) / num(b) : 0
          case '%':
            return num(b) ? num(a) % num(b) : 0
        }
        unknown?.add(e.op)
        return 0
      }
      default:
        unknown?.add(e.kind)
        return 0
    }
  }
  return value(expr)
}

/** Whether a gcsim condition holds */
export const holdsGcsim = (
  expr: GcsimExpr,
  lookup: GcsimLookup,
  unknown?: Set<string>
) => truth(evaluateGcsim(expr, lookup, unknown))

/** Whose Burst or Skill a condition asks to be ready (".x.burst.ready", or a full ".x.energy") */
export function readyCheck(
  e: GcsimExpr
): { name: string; action: 'Q' | 'E' } | undefined {
  if (e.kind === 'field') {
    const [name, ability, ready] = e.path
    if (e.path.length !== 3 || ready !== 'ready') return undefined
    if (ability === 'burst') return { name, action: 'Q' }
    return ability === 'skill' ? { name, action: 'E' } : undefined
  }
  if (e.kind !== 'binary' || e.right.kind !== 'field') return undefined
  // (Fischl's "E?" as the export writes it: with Oz out, his recall is ready)
  if (e.op === '||' && e.right.path[1] === 'oz') {
    const summon = readyCheck(e.left)
    return summon?.action === 'E' ? summon : undefined
  }
  const full =
    (e.op === '>=' || e.op === '==') &&
    e.left.kind === 'field' &&
    e.left.path.length === 2 &&
    e.right.path.length === 2 &&
    e.left.path[0] === e.right.path[0] &&
    e.left.path[1] === 'energy' &&
    e.right.path[1] === 'energymax'
  return full ? { name: e.right.path[0], action: 'Q' } : undefined
}
