import { allMainStatKeys, allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { DagArg as Arg, DagStmt as Stmt } from './analyzeConvex.js'

const START = 'const x0=0'
const RETURN = /;\nreturn \[([^\]]*)\]\s*$/

const SUBSTAT_BIT: Partial<Record<string, number>> = Object.fromEntries(
  allSubstatKeys.map((k, i) => [k, 1 << i])
)

export interface KqmFormulaDag {
  stmts: Stmt[]
  outputs: Arg[]
  nTerms: number
  columns: readonly string[]
  colSubBit: Int32Array
  /** The columns of main stats that are no substat (an elemental goblet's) */
  mainOnly: readonly boolean[]
}

function parseArg(token: string, index: Map<string, number>): Arg | undefined {
  if (token.startsWith('(') && token.endsWith(')')) {
    const n = Number(token.slice(1, -1))
    return Number.isFinite(n) ? { kind: 'const', value: n } : undefined
  }
  const id = index.get(token)
  if (id !== undefined) return { kind: 'ref', id }
  const n = Number(token)
  return Number.isFinite(n) ? { kind: 'const', value: n } : undefined
}

function splitTopLevel(raw: string, sep: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (ch === '(') depth++
    else if (ch === ')') depth--
    else if (ch === sep && depth === 0) {
      parts.push(raw.slice(start, i))
      start = i + 1
    }
  }
  parts.push(raw.slice(start))
  return parts
}

function parseArgList(
  raw: string,
  sep: string,
  index: Map<string, number>
): Arg[] | undefined {
  const parts = splitTopLevel(raw, sep)
  const out: Arg[] = []
  for (const p of parts) {
    const a = parseArg(p, index)
    if (!a) return undefined
    out.push(a)
  }
  return out
}

/** Parses `precomputeSource` (already rewritten with `V[j]`) into a compact DAG for exact analysis. */
export function parseFormulaDag(
  arrayReads: string,
  columns: readonly string[],
  nTerms: number
): KqmFormulaDag | undefined {
  const at = arrayReads.indexOf(START)
  const end = RETURN.exec(arrayReads)
  if (at < 0 || !end || end.index < at) return undefined
  const stmts: Stmt[] = []
  const index = new Map<string, number>()

  for (const line of arrayReads
    .slice(at + START.length, end.index)
    .split('\n')) {
    if (!line) continue
    const m = /^,(x\d+)=(.+)$/.exec(line)
    if (!m || index.has(m[1])) return undefined
    const [, name, expr] = m
    let stmt: Stmt | undefined

    const readMatch = /^V\[(\d+)\]$/.exec(expr)
    if (readMatch) {
      stmt = { op: 'read', col: Number(readMatch[1]) }
    } else if (expr.startsWith('Math.min(') && expr.endsWith(')')) {
      const args = parseArgList(expr.slice(9, -1), ',', index)
      if (!args) return undefined
      stmt = { op: 'min', args }
    } else if (expr.startsWith('Math.max(') && expr.endsWith(')')) {
      const args = parseArgList(expr.slice(9, -1), ',', index)
      if (!args) return undefined
      stmt = { op: 'max', args }
    } else if (expr.startsWith('res(') && expr.endsWith(')')) {
      const arg = parseArg(expr.slice(4, -1), index)
      if (!arg) return undefined
      stmt = { op: 'res', arg }
    } else if (
      expr.startsWith('(') &&
      expr.includes('>=') &&
      expr.includes(')?')
    ) {
      const qIdx = expr.indexOf(')?')
      const cond = expr.slice(1, qIdx)
      const geIdx = cond.indexOf('>=')
      const rest = expr.slice(qIdx + 2)
      const colonIdx = rest.indexOf(':')
      if (geIdx < 0 || colonIdx < 0) return undefined
      const val = parseArg(cond.slice(0, geIdx), index)
      const thr = parseArg(cond.slice(geIdx + 2), index)
      const pass = parseArg(rest.slice(0, colonIdx), index)
      const fail = parseArg(rest.slice(colonIdx + 1), index)
      if (!val || !thr || !pass || !fail) return undefined
      stmt = { op: 'threshold', val, thr, pass, fail }
    } else if (expr.includes('/(') && expr.endsWith(')')) {
      const slash = expr.indexOf('/(')
      const aStr = expr.slice(0, slash)
      const inner = expr.slice(slash + 2, -1)
      if (!inner.startsWith(`${aStr}+`)) return undefined
      const bStr = inner.slice(aStr.length + 1)
      const a = parseArg(aStr, index)
      const b = parseArg(bStr, index)
      if (!a || !b) return undefined
      stmt = { op: 'sum_frac', a, b }
    } else if (expr.includes('*')) {
      const args = parseArgList(expr, '*', index)
      if (!args) return undefined
      stmt = { op: 'mul', args }
    } else if (expr.includes('+')) {
      const args = parseArgList(expr, '+', index)
      if (!args) return undefined
      stmt = { op: 'add', args }
    } else {
      const a = parseArg(expr, index)
      if (!a) return undefined
      stmt = { op: 'add', args: [a] }
    }

    index.set(name, stmts.length)
    stmts.push(stmt)
  }

  const outputs = parseArgList(end[1], ',', index)
  if (!outputs || outputs.length < nTerms) return undefined
  return formulaDag(stmts, outputs, columns, nTerms)
}

export function formulaDag(
  stmts: Stmt[],
  outputs: Arg[],
  columns: readonly string[],
  nTerms: number
): KqmFormulaDag {
  const colSubBit = new Int32Array(columns.length)
  for (let j = 0; j < columns.length; j++)
    colSubBit[j] = SUBSTAT_BIT[columns[j]] ?? 0
  const mainOnly = columns.map(
    (key, j) => !colSubBit[j] && allMainStatKeys.some((k) => k === key)
  )
  return { stmts, outputs, nTerms, columns, colSubBit, mainOnly }
}
