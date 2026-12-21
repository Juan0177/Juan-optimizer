import type { OptNode } from '@genshin-optimizer/gi/wr'
import type { MinMax } from '../common.js'
import { joined, type Line, liveLines, splitLines } from './kernelParts.js'

/**
 * Compiled enumeration kernel for one 5-slot search space.
 *
 * The generated function walks all builds with 5 nested loops over `Float64Array`s of
 * artifact stats, keeping incremental partial sums per loop level. At the outer levels it
 * evaluates an interval upper bound of the constraints and the target (exact partial sums
 * plus the per-key [min, max] of the remaining slots) and skips the whole sub-tree when no
 * build in it can satisfy the constraints or beat the current threshold. At the leaves the
 * constraints are evaluated first, each checked as soon as it is computed, so the (usually much
 * larger) target formula only runs for feasible builds. Nothing is allocated per build. A large
 * kernel runs its formulas in functions of their own (`splitKernelSource`).
 *
 * Arithmetic is identical to `precompute` in `gi/wr` (same operations in the same order), so
 * build values match the previous engine bit-for-bit for the same inputs.
 */

/** Data for one kernel call; arrays are in loop order (level 0 = outermost). */
export type KernelData = {
  /** `A[l]` holds `n[l] * K` stat values, one row of `K` per artifact */
  A: Float64Array[]
  n: number[]
  /** `K` base values */
  base: Float64Array
  /**
   * `R[l]` (l < 4): for each key `k`, the sum over levels `l+1..4` of the per-level minimum
   * (`R[l][2k]`) and maximum (`R[l][2k+1]`)
   */
  R: Float64Array[]
  /** Optional tighter ranges for consecutive groups of last-slot rows. */
  blocks?: Float64Array[]
}

export type KernelPlot = {
  /** bin index = floor(x / scale) - base, valid when in [0, V.length). Same expression as `mergePlot`. */
  scale: number
  base: number
  /** best value, its plot value, its loop indices (5 per bin) and a dirty flag, per bin */
  V: Float64Array
  X: Float64Array
  I: Int32Array
  D: Uint8Array
  /** called for builds whose bin falls outside the arrays */
  miss: (
    x: number,
    v: number,
    i0: number,
    i1: number,
    i2: number,
    i3: number,
    i4: number
  ) => void
}

export type KernelState = {
  /** local top-N values (descending) and their loop indices (5 per entry) */
  topV: Float64Array
  topI: Int32Array
  /** builds must be strictly greater than this to be recorded (and, when bounding the target, to be explored) */
  thr: number
  tested: number
  failed: number
  skipped: number
  plot?: KernelPlot
}

export type Kernel = (data: KernelData, state: KernelState) => void

export type KernelSpec = {
  /** `[target, ...constraints, plot?]` */
  nodes: OptNode[]
  /** minimum of each constraint `nodes[1..mins.length]` */
  mins: number[]
  plot: boolean
  /** dyn key -> column in the stat rows */
  column: Map<string, number>
  K: number
  /** node ranges over the whole search space, used to specialise interval products by sign */
  ranges?: Map<OptNode, MinMax>
  /** prune sub-trees whose target cannot beat `thr` (must be off when plotting) */
  boundTarget: boolean
  /** loop levels (0..3) at which bounds are checked */
  boundLevels: number[]
  /** A kernel's source past this many characters runs its formulas in parts (`WHOLE_CHARS`) */
  wholeChars?: number
  /** The most formula code in one part (`PART_CHARS`) */
  partChars?: number
  /** A group of formulas at most this long runs in the kernel's loop (`INLINE_CHARS`) */
  inlineChars?: number
}

export function newKernelState(topN: number, thr: number): KernelState {
  return {
    topV: new Float64Array(topN).fill(Number.NEGATIVE_INFINITY),
    topI: new Int32Array(topN * 5).fill(-1),
    thr,
    tested: 0,
    failed: 0,
    skipped: 0,
  }
}

// Floors change with every incumbent. Keep them out of the generated source.
type SearchLoop = (
  data: KernelData,
  state: KernelState,
  mins: readonly number[]
) => void
const kernelCache = new Map<string, SearchLoop>()
/** Compile (or reuse) the kernel for `spec` */
export function compileKernel(spec: KernelSpec): Kernel {
  const src = kernelSource(spec)
  let kernel = kernelCache.get(src)
  if (!kernel) {
    if (kernelCache.size >= 64) kernelCache.clear()
    kernel = new Function(src)() as SearchLoop
    kernelCache.set(src, kernel)
  }
  const mins = spec.mins.slice()
  return (data, state) => kernel(data, state, mins)
}

// Same as `res` in `gi/wr` optimization.ts
const RES =
  'function res(r){if(r<0)return 1-r/2;else if(r>=0.75)return 1/(r*4+1);return 1-r}'

/**
 * A kernel's source past this many characters runs in parts (`splitKernelSource`): Chrome's V8
 * optimizes a running loop's function (on-stack replacement) only up to ~10,000 characters of it
 * ("Function is too big to be optimized"; Node's, ~60,000), and runs it unoptimized, ~20x as long
 * (a 49,600-character kernel: 4.0 s a call against 0.2 s in parts). Functions without loops, called
 * again and again (the parts, KQM's problems), it optimizes much larger.
 */
const WHOLE_CHARS = 8_000
/** Formula code in one function of a kernel in parts */
const PART_CHARS = 6_000
/**
 * The most a part may be with the values it loads and stores: past it, the kernel is split again
 * in smaller parts
 */
const PART_MAX_CHARS = 8_000
/**
 * A group of formulas this small stays in the kernel's loop (a constraint read for every build),
 * within twice as much of them a level, so that the loops' function stays small too
 */
const INLINE_CHARS = 1_500

export function kernelSource(spec: KernelSpec): string {
  const whole = wholeKernelSource(spec)
  if (whole.length <= (spec.wholeChars ?? WHOLE_CHARS)) return whole
  const inlineChars = spec.inlineChars ?? INLINE_CHARS
  for (let partChars = spec.partChars ?? PART_CHARS; ; partChars *= 0.75) {
    const split = splitKernelSource(spec, partChars, inlineChars)
    if (split.largest <= PART_MAX_CHARS || partChars < 200) return split.source
  }
}

/**
 * The kernel's groups: each constraint, then the target (then the plot's value), each checked as
 * soon as it is computed, so that a build that misses its first constraint computes no other
 */
function kernelGroups({ nodes, mins, plot }: KernelSpec) {
  const nCons = mins.length
  const cons = nodes.slice(1, 1 + nCons)
  return {
    nCons,
    bounded: (boundTarget: boolean) => [
      ...cons.map((c) => [c]),
      boundTarget ? [nodes[0]] : [],
    ],
    evaluated: [
      ...cons.map((c) => [c]),
      [nodes[0]],
      plot ? [nodes[1 + nCons]] : [],
    ],
  }
}

const columnOf = (column: Map<string, number>) => (key: string) => {
  const c = column.get(key)
  if (c === undefined) throw new Error(`Missing column for dyn key ${key}`)
  return c
}

const LAST_BLOCK = 6

/** Keep the original order, including ties, while tightening bounds on long inner loops. */
export function lastSlotRanges(
  rows: Float64Array,
  count: number,
  width: number
) {
  if (count < 2 * LAST_BLOCK) return undefined
  const blocks: Float64Array[] = []
  for (let first = 0; first < count; first += LAST_BLOCK) {
    const range = new Float64Array(2 * width)
    const end = Math.min(first + LAST_BLOCK, count)
    for (let k = 0; k < width; k++) {
      let lo = rows[first * width + k],
        hi = lo
      for (let j = first + 1; j < end; j++) {
        const v = rows[j * width + k]
        lo = Math.min(lo, v)
        hi = Math.max(hi, v)
      }
      range[2 * k] = lo
      range[2 * k + 1] = hi
    }
    blocks.push(range)
  }
  return blocks
}

const SKIP_COUNT = ['c1', 'c2', 'c3', 'c4']

function kernelHead({ boundLevels, plot }: KernelSpec, blocked: boolean) {
  const out = [
    'return function kernel(D,S,M){',
    'const A0=D.A[0],A1=D.A[1],A2=D.A[2],A3=D.A[3],A4=D.A[4];',
    'const n0=D.n[0],n1=D.n[1],n2=D.n[2],n3=D.n[3],n4=D.n[4];',
    'const c1=n1*n2*n3*n4,c2=n2*n3*n4,c3=n3*n4,c4=n4;',
  ]
  if (blocked) out.push('const groups=D.blocks,groupCount=groups?.length??0;')
  if (boundLevels.length)
    out.push('const R0=D.R[0],R1=D.R[1],R2=D.R[2],R3=D.R[3];')
  out.push(
    'const topV=S.topV,topI=S.topI,N=topV.length;let thr=S.thr,tested=0,failed=0,skipped=0;'
  )
  if (plot)
    out.push(
      'const P=S.plot,PV=P.V,PX=P.X,PI=P.I,PD=P.D,PSCALE=P.scale,PBASE=P.base,PLEN=PV.length,MISS=P.miss;'
    )
  return out
}

function kernelLeafTail(plot: boolean, plotValue: string, plotCode: string) {
  const out: string[] = []
  if (plot)
    out.push(
      plotCode,
      `{const x=${plotValue};const bk=Math.floor(x/PSCALE)-PBASE;` +
        'if(bk>=0&&bk<PLEN){if(v>PV[bk]){PV[bk]=v;PX[bk]=x;const q=bk*5;PI[q]=i0;PI[q+1]=i1;PI[q+2]=i2;PI[q+3]=i3;PI[q+4]=i4;PD[bk]=1}}' +
        'else MISS(x,v,i0,i1,i2,i3,i4)}'
    )
  out.push(
    'if(v>thr){let j=N-1;while(j>0&&topV[j-1]<v){topV[j]=topV[j-1];const a=j*5,b=a-5;' +
      'topI[a]=topI[b];topI[a+1]=topI[b+1];topI[a+2]=topI[b+2];topI[a+3]=topI[b+3];topI[a+4]=topI[b+4];j--}' +
      'topV[j]=v;const a=j*5;topI[a]=i0;topI[a+1]=i1;topI[a+2]=i2;topI[a+3]=i3;topI[a+4]=i4;' +
      'if(topV[N-1]>thr)thr=topV[N-1]}'
  )
  return out
}

const kernelEnd = (blocked: boolean) =>
  (blocked ? '}' : '') +
  '}}}}}\nS.thr=thr;S.tested+=tested;S.failed+=failed;S.skipped+=skipped;}'

// Block -1 checks the whole slot first, so a failed bound skips all its groups.
const blockHead = `for(let block=-1;block<groupCount;block++){
const R3=block<0?D.R[3]:groups[block],start=block<0?0:block*${LAST_BLOCK},end=block<0?n4:Math.min(start+${LAST_BLOCK},n4);`
const blockLeaf = 'if(block<0 && groupCount)continue;'

function loopHead(l: number, K: number, blocked: boolean) {
  const from = blocked && l === 4 ? 'start' : '0'
  const to = blocked && l === 4 ? 'end' : `n${l}`
  return `for(let i${l}=${from};i${l}<${to};i${l}++){const o${l}=i${l}*${K};`
}

/** The kernel as one function, its stat sums in local variables */
function wholeKernelSource(spec: KernelSpec): string {
  const { mins, plot, column, K, boundTarget, boundLevels } = spec
  const { nCons, bounded, evaluated } = kernelGroups(spec)
  const blocked = boundLevels.includes(3) && boundTarget && !plot
  const col = columnOf(column)
  const ks = [...Array(K).keys()]
  const out = kernelHead(spec, blocked)
  out.push(ks.map((k) => `const b${k}=D.base[${k}];`).join(''))
  const prev = (l: number, k: number) => (l === 0 ? `b${k}` : `p${l - 1}_${k}`)

  for (let l = 0; l < 5; l++) {
    if (blocked && l === 4) out.push(blockLeaf)
    out.push(loopHead(l, K, blocked))
    if (l < 4) {
      out.push(
        ks
          .map((k) => `const p${l}_${k}=${prev(l, k)}+A${l}[o${l}+${k}];`)
          .join('')
      )
      if (blocked && l === 3) out.push(blockHead)
      if (boundLevels.includes(l) && (nCons || boundTarget)) {
        const iv = emitInterval(
          bounded(boundTarget),
          (key) => {
            const k = col(key)
            return [
              `(p${l}_${k}+R${l}[${2 * k}])`,
              `(p${l}_${k}+R${l}[${2 * k + 1}])`,
            ]
          },
          `u${l}_`,
          spec.ranges
        )
        const his = iv.outs.map((group) => group.map(([, h]) => h))
        const codes = liveLines(iv.lines, his).map(joined)
        out.push(
          '{',
          ...boundChecks(
            codes,
            (g) => his[g][0],
            mins,
            l,
            boundTarget,
            blocked
          ),
          '}'
        )
      }
    } else {
      out.push(ks.map((k) => `const r${k}=${prev(4, k)}+A4[o4+${k}];`).join(''))
      out.push('tested++;')
      const pe = emitPoint(evaluated, (key) => `r${col(key)}`)
      const codes = liveLines(pe.lines, pe.outs).map(joined)
      out.push(...leafChecks(codes, (g) => pe.outs[g][0], mins, plot))
    }
  }
  out.push(kernelEnd(blocked))
  return ['"use strict";', RES, ...out].join('\n')
}

/** The bounds of each constraint and of the target, each checked as soon as it is computed */
function boundChecks(
  codes: string[],
  hi: (group: number) => string,
  mins: number[],
  l: number,
  boundTarget: boolean,
  blocked: boolean
) {
  const skip =
    blocked && l === 3
      ? 'skipped+=end-start;if(block<0)break;continue'
      : `skipped+=${SKIP_COUNT[l]};continue`
  const out: string[] = []
  // NaN bounds never prune
  mins.forEach((_, i) => out.push(codes[i], `if(${hi(i)}<M[${i}]){${skip}}`))
  if (boundTarget)
    out.push(codes[mins.length], `if(${hi(mins.length)}<=thr){${skip}}`)
  return out
}

/** A build's constraints, each checked as soon as it is computed, then its value and its place */
function leafChecks(
  codes: string[],
  value: (group: number) => string,
  mins: number[],
  plot: boolean
) {
  const out: string[] = []
  // `!(c>=m)` so that NaN fails, like `min.every((m, i) => m <= result[i])` did
  mins.forEach((_, i) =>
    out.push(codes[i], `if(!(${value(i)}>=M[${i}])){failed++;continue}`)
  )
  const n = mins.length
  out.push(codes[n], `const v=${value(n)};`)
  out.push(...kernelLeafTail(plot, plot ? value(n + 1) : '', codes[n + 1]))
  return out
}

/**
 * The kernel in parts: its loops keep the stat sums in arrays (`P0`..`P3`, one loop over the
 * columns a level, so the loops' function stays small however many stats are read), and a group of
 * formulas larger than `inlineChars` runs in functions of `partChars` (`splitLines`). Each sum is the
 * same addition as the whole kernel's, and each statement the same: the values are the same bit for
 * bit
 */
function splitKernelSource(
  spec: KernelSpec,
  partChars: number,
  inlineChars: number
) {
  const { mins, plot, column, K, boundTarget, boundLevels } = spec
  const { nCons, bounded, evaluated } = kernelGroups(spec)
  const blocked = boundLevels.includes(3) && boundTarget && !plot
  const col = columnOf(column)
  const slots = new Map<string, number>()
  const functions: string[] = []
  const out = kernelHead(spec, blocked)
  out.push('const B=D.base;')
  /** Each group's code in the kernel: an inline group defines the stat values it reads first */
  const segments = (
    parts: ReturnType<typeof splitLines>,
    inputs: Map<string, string>
  ) => {
    const defined = new Set<string>()
    return parts.segments.map(({ code, inputs: read }) => {
      let head = ''
      for (const id of read)
        if (!defined.has(id)) {
          defined.add(id)
          head += `const ${id}=${inputs.get(id)};`
        }
      return head + code
    })
  }

  for (let l = 0; l < 5; l++) {
    const sums = l === 0 ? 'B' : `P${l - 1}`
    if (blocked && l === 4) out.push(blockLeaf)
    out.push(loopHead(l, K, blocked))
    if (l < 4) {
      out.push(`for(let k=0;k<${K};k++)P${l}[k]=${sums}[k]+A${l}[o${l}+k];`)
      if (blocked && l === 3) out.push(blockHead)
      if (boundLevels.includes(l) && (nCons || boundTarget)) {
        const inputs = new Map<string, string>()
        for (let k = 0; k < K; k++) {
          inputs.set(`l${l}_${k}`, `(P${l}[${k}]+R${l}[${2 * k}])`)
          inputs.set(`h${l}_${k}`, `(P${l}[${k}]+R${l}[${2 * k + 1}])`)
        }
        const iv = emitInterval(
          bounded(boundTarget),
          (key) => {
            const k = col(key)
            return [`l${l}_${k}`, `h${l}_${k}`]
          },
          `u${l}_`,
          spec.ranges
        )
        const his = iv.outs.map((group) => group.map(([, h]) => h))
        const parts = splitLines(liveLines(iv.lines, his), his, {
          name: `fb${l}_`,
          partChars,
          inlineChars,
          inlineTotal: 2 * inlineChars,
          slots,
          inputs,
          args: `P${l},R${l}`,
        })
        functions.push(...parts.functions)
        const codes = segments(parts, inputs)
        out.push(
          '{',
          ...boundChecks(
            codes,
            (g) => parts.value(his[g][0]),
            mins,
            l,
            boundTarget,
            blocked
          ),
          '}'
        )
      }
    } else {
      out.push('tested++;')
      const inputs = new Map<string, string>()
      for (let k = 0; k < K; k++) inputs.set(`r${k}`, `(P3[${k}]+A4[o4+${k}])`)
      const pe = emitPoint(evaluated, (key) => `r${col(key)}`)
      const parts = splitLines(liveLines(pe.lines, pe.outs), pe.outs, {
        name: 'fp',
        partChars,
        inlineChars,
        inlineTotal: 2 * inlineChars,
        slots,
        inputs,
        args: 'P3,A4,o4',
      })
      functions.push(...parts.functions)
      out.push(
        ...leafChecks(
          segments(parts, inputs),
          (g) => parts.value(pe.outs[g][0]),
          mins,
          plot
        )
      )
    }
  }
  out.push(kernelEnd(blocked))
  const source = [
    '"use strict";',
    RES,
    ...functions,
    `const X=new Float64Array(${slots.size}),P0=new Float64Array(${K}),P1=new Float64Array(${K}),P2=new Float64Array(${K}),P3=new Float64Array(${K});`,
    ...out,
  ].join('\n')
  return {
    source,
    largest: Math.max(0, ...functions.map((f) => f.length)),
  }
}

function lit(v: number): string {
  if (Number.isNaN(v)) return 'NaN'
  if (v === Number.POSITIVE_INFINITY) return 'Infinity'
  if (v === Number.NEGATIVE_INFINITY) return '(-Infinity)'
  return v < 0 || Object.is(v, -0) ? `(${v})` : `${v}`
}

/** Point evaluation of several node groups sharing common sub-expressions */
function emitPoint(groups: OptNode[][], readVar: (key: string) => string) {
  const names = new Map<OptNode, string>()
  let i = 0,
    lines: Line[] = []
  const visit = (n: OptNode): string => {
    const got = names.get(n)
    if (got !== undefined) return got
    const ops = (n.operands as OptNode[]).map(visit)
    let expr: string
    switch (n.operation) {
      case 'const':
        names.set(n, lit(n.value))
        return names.get(n)!
      case 'read':
        names.set(n, readVar(n.path[1] as string))
        return names.get(n)!
      case 'add':
        expr = ops.join('+')
        break
      case 'mul':
        expr = ops.join('*')
        break
      case 'min':
      case 'max':
        expr = `Math.${n.operation}(${ops.join(',')})`
        break
      case 'res':
        expr = `res(${ops[0]})`
        break
      case 'sum_frac':
        expr = `${ops[0]}/(${ops[0]}+${ops[1]})`
        break
      case 'threshold':
        expr = `(${ops[0]}>=${ops[1]})?${ops[2]}:${ops[3]}`
        break
      default:
        throw new Error(`Unsupported operation ${(n as OptNode).operation}`)
    }
    const name = `x${i++}`
    lines.push({ code: `const ${name}=${expr};`, decl: [name] })
    names.set(n, name)
    return name
  }
  const codes: string[] = [],
    outs: string[][] = [],
    groupLines: Line[][] = []
  for (const group of groups) {
    lines = []
    outs.push(group.map(visit))
    codes.push(lines.map((l) => l.code).join(''))
    groupLines.push(lines)
  }
  return { codes, outs, lines: groupLines }
}

/** Interval evaluation (sound outer bounds) of several node groups sharing sub-expressions */
function emitInterval(
  groups: OptNode[][],
  readVar: (key: string) => [string, string],
  prefix: string,
  ranges?: Map<OptNode, MinMax>
) {
  const names = new Map<OptNode, [string, string]>()
  let i = 0,
    lines: Line[] = []
  const push = (code: string, ...decl: string[]) => lines.push({ code, decl })
  const nonNegative = (n: OptNode) => {
    const r = ranges?.get(n)
    return !!r && r.min >= 0
  }
  const visit = (n: OptNode): [string, string] => {
    const got = names.get(n)
    if (got !== undefined) return got
    const ops = (n.operands as OptNode[]).map(visit)
    if (n.operation === 'const') {
      const c = lit(n.value)
      names.set(n, [c, c])
      return [c, c]
    }
    if (n.operation === 'read') {
      const r = readVar(n.path[1] as string)
      names.set(n, r)
      return r
    }
    const lo = `${prefix}${i}l`,
      hi = `${prefix}${i}h`,
      t = `${prefix}${i}t`
    i++
    switch (n.operation) {
      case 'add':
        push(`const ${lo}=${ops.map((o) => o[0]).join('+')};`, lo)
        push(`const ${hi}=${ops.map((o) => o[1]).join('+')};`, hi)
        break
      case 'mul': {
        if ((n.operands as OptNode[]).every(nonNegative)) {
          push(`const ${lo}=${ops.map((o) => o[0]).join('*')};`, lo)
          push(`const ${hi}=${ops.map((o) => o[1]).join('*')};`, hi)
          break
        }
        let [cl, ch] = ops[0]
        for (let j = 1; j < ops.length; j++) {
          const [ol, oh] = ops[j]
          const q = `${t}${j}`
          push(
            `const ${q}a=${cl}*${ol},${q}b=${cl}*${oh},${q}c=${ch}*${ol},${q}d=${ch}*${oh};`,
            `${q}a`,
            `${q}b`,
            `${q}c`,
            `${q}d`
          )
          push(`const ${q}l=Math.min(${q}a,${q}b,${q}c,${q}d);`, `${q}l`)
          push(`const ${q}h=Math.max(${q}a,${q}b,${q}c,${q}d);`, `${q}h`)
          cl = `${q}l`
          ch = `${q}h`
        }
        push(`const ${lo}=${cl};`, lo)
        push(`const ${hi}=${ch};`, hi)
        break
      }
      case 'min':
      case 'max':
        push(
          `const ${lo}=Math.${n.operation}(${ops.map((o) => o[0]).join(',')});`,
          lo
        )
        push(
          `const ${hi}=Math.${n.operation}(${ops.map((o) => o[1]).join(',')});`,
          hi
        )
        break
      case 'res': // monotonically decreasing
        push(`const ${lo}=res(${ops[0][1]});`, lo)
        push(`const ${hi}=res(${ops[0][0]});`, hi)
        break
      case 'sum_frac': {
        // x / (x + c) where x + c keeps its sign: monotone in x for each c and in c for each x,
        // so its extremes are at the corners of the box (and not where x is low in the
        // numerator but high in the denominator). Otherwise unbounded.
        const [x, c] = ops
        const corners =
          c[0] === c[1]
            ? [`${x[0]}/(${x[0]}+${c[0]})`, `${x[1]}/(${x[1]}+${c[0]})`]
            : [
                `${x[0]}/(${x[0]}+${c[0]})`,
                `${x[0]}/(${x[0]}+${c[1]})`,
                `${x[1]}/(${x[1]}+${c[0]})`,
                `${x[1]}/(${x[1]}+${c[1]})`,
              ]
        const names = corners.map((_, j) => `${t}${j}`)
        push(`const ${t}k=${x[0]}+${c[0]}>0||${x[1]}+${c[1]}<0;`, `${t}k`)
        push(
          `const ${corners.map((e, j) => `${names[j]}=${e}`).join(',')};`,
          ...names
        )
        push(`const ${lo}=${t}k?Math.min(${names.join(',')}):-Infinity;`, lo)
        push(`const ${hi}=${t}k?Math.max(${names.join(',')}):Infinity;`, hi)
        break
      }
      case 'threshold': {
        const [v, th, pass, fail] = ops
        push(
          `const ${lo}=(${v[0]}>=${th[1]})?${pass[0]}:(${v[1]}<${th[0]})?${fail[0]}:Math.min(${pass[0]},${fail[0]});`,
          lo
        )
        push(
          `const ${hi}=(${v[0]}>=${th[1]})?${pass[1]}:(${v[1]}<${th[0]})?${fail[1]}:Math.max(${pass[1]},${fail[1]});`,
          hi
        )
        break
      }
      default:
        throw new Error(`Unsupported operation ${(n as OptNode).operation}`)
    }
    names.set(n, [lo, hi])
    return [lo, hi]
  }
  const codes: string[] = [],
    outs: [string, string][][] = [],
    groupLines: Line[][] = []
  for (const group of groups) {
    lines = []
    outs.push(group.map(visit))
    codes.push(lines.map((l) => l.code).join(''))
    groupLines.push(lines)
  }
  return { codes, outs, lines: groupLines }
}

/** Exposed for tests only */
export const testing = { emitInterval, emitPoint, lit, RES }
