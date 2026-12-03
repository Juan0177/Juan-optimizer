/** Where `precomputeSource`'s statements start and end */
const START = 'const x0=0'
const RETURN = /;\nreturn \[([^\]]*)\]\s*$/
/**
 * The most source text in one function: V8 leaves a function of more than ~60 KB of bytecode to
 * its slower tiers (a team's searches with 48,000: 3x as long)
 */
const FUNCTION_CHARS = 12_000

/**
 * The compiled formulas (`precomputeSource`, its stats read from an array as `V[j]`) as a
 * function of that array, writing the formulas' values into `out`; undefined for a source in
 * another form.
 *
 * Each statement is kept as written, in small functions of the statements that read the same
 * stats (`bitOf`: a bit per column; columns that change together may share one). A function runs
 * again only when one of its stats changed since the last call (`Object.is`: -0 and NaN are
 * values too), and keeps the values it computed otherwise, which are what it would compute again:
 * the values are the same, bit for bit, as the whole source's, and a search that changes one
 * substat at a time runs a part of it. The source as one function is too large for V8 to optimize.
 * (a player's team, 658 played attacks: its first round's 134 set searches the same, 20 s against
 * 115 s)
 */
export function splitFormulas(
  source: string,
  bitOf: readonly number[],
  out: Float64Array,
  functionChars = FUNCTION_CHARS
): ((V: Float64Array) => Float64Array) | undefined {
  const at = source.indexOf(START)
  const end = RETURN.exec(source)
  if (at < 0 || !end || end.index < at) return undefined
  const statements: {
    name: string
    expr: string
    reads: number[]
    mask: number
  }[] = []
  const index = new Map<string, number>()
  for (const line of source.slice(at + START.length, end.index).split('\n')) {
    if (!line) continue
    const m = /^,(x\d+)=(.+)$/.exec(line)
    if (!m || index.has(m[1])) return undefined
    const [, name, expr] = m
    let mask = 0
    for (const [, j] of expr.matchAll(/V\[(\d+)\]/g)) {
      if (bitOf[+j] === undefined) return undefined
      mask |= bitOf[+j]
    }
    const reads: number[] = []
    for (const read of new Set(expr.match(/\bx\d+\b/g))) {
      const k = index.get(read)
      if (k === undefined) return undefined
      reads.push(k)
      mask |= statements[k].mask
    }
    index.set(name, statements.length)
    statements.push({ name, expr, reads, mask })
  }
  const outputs = end[1].split(',')
  if (outputs.length !== out.length) return undefined
  const fromStatement = outputs.map((o) => index.get(o) ?? -1)

  // Fewer stats first: a statement reads only statements whose stats are among its own, so this
  // order (stable: the source's within a group) computes every statement after those it reads
  const bits = (mask: number) => {
    let n = 0
    for (let m = mask; m; m &= m - 1) n++
    return n
  }
  const order = statements
    .map((_, k) => k)
    .sort(
      (a, b) =>
        bits(statements[a].mask) - bits(statements[b].mask) ||
        statements[a].mask - statements[b].mask
    )
  const parts: number[][] = []
  const partOf = new Int32Array(statements.length)
  let chars = 0
  for (const k of order) {
    const last = parts[parts.length - 1]
    if (
      !last ||
      statements[last[0]].mask !== statements[k].mask ||
      chars > functionChars
    ) {
      parts.push([])
      chars = 0
    }
    parts[parts.length - 1].push(k)
    partOf[k] = parts.length - 1
    chars += statements[k].expr.length
  }
  // a value read by another function, or a formula's, is kept in `X`
  const kept = new Uint8Array(statements.length)
  for (const k of fromStatement) if (k >= 0) kept[k] = 1
  statements.forEach((s, k) => {
    for (const r of s.reads) if (partOf[r] !== partOf[k]) kept[r] = 1
  })
  const functions = parts.map((part, p) => {
    let body = ''
    const loaded = new Set<number>()
    for (const k of part)
      for (const r of statements[k].reads)
        if (partOf[r] !== p && !loaded.has(r)) {
          loaded.add(r)
          body += `const ${statements[r].name}=X[${r}];`
        }
    for (const k of part) {
      const { name, expr } = statements[k]
      body += `const ${name}=${expr};`
      if (kept[k]) body += `X[${k}]=${name};`
    }
    return `function(V,X){${body}}`
  })
  const constants = outputs.map((o, i) => (fromStatement[i] >= 0 ? '0' : o))
  const [run, fixed] = new Function(
    `${source.slice(0, at)}\nreturn [[${functions.join(',\n')}],[${constants}]]`
  )() as [((V: Float64Array, X: Float64Array) => void)[], number[]]
  return evaluator(
    run,
    parts.map((part) => statements[part[0]].mask),
    fromStatement,
    fixed,
    bitOf,
    statements.length,
    out
  )
}

/**
 * `splitFormulas`' evaluation: in a function of its own, so that it keeps only what it uses (a
 * closure keeps every variable of its scope that some closure there reads: the parse's
 * statements, ~2 MB a team's problem, and the page keeps hundreds of problems)
 */
function evaluator(
  run: ((V: Float64Array, X: Float64Array) => void)[],
  masks: number[],
  fromStatement: number[],
  fixed: number[],
  bitOf: readonly number[],
  size: number,
  out: Float64Array
): (V: Float64Array) => Float64Array {
  const nOut = out.length
  const X = new Float64Array(size)
  const last = new Float64Array(bitOf.length)
  let first = true
  return (V) => {
    let changed = 0
    if (!first)
      for (let j = 0; j < last.length; j++)
        if (!Object.is(V[j], last[j])) changed |= bitOf[j]
    if (!first && !changed) return out
    for (let p = 0; p < run.length; p++)
      if (first || masks[p] & changed) run[p](V, X)
    first = false
    last.set(V)
    for (let i = 0; i < nOut; i++) {
      const k = fromStatement[i]
      out[i] = k >= 0 ? X[k] : fixed[i]
    }
    return out
  }
}
