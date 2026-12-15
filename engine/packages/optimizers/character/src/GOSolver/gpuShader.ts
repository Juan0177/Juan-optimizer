import type { OptNode } from '@genshin-optimizer/gi/wr'
import type { ArtifactsBySlot } from '../common.js'
import type { PlotConfig } from '../type.js'
import { type Line, liveLines } from './kernelParts.js'
import { readKeys } from './SolverWorker.js'

export const WORKGROUP = 64

export const CANDIDATE_CAP = 1 << 20

/**
 * Workgroup maxima (and counts) are folded into this many buckets on the GPU: a fixed, small
 * readback whatever the size of the search (the `topN`-th best bucket maximum is still a value
 * that `topN` distinct builds reach)
 */
export const BUCKETS = 1 << 16

/**
 * Plots with at most this many bins keep each workgroup's bin maxima in workgroup memory, merged
 * into the global bins once per workgroup: with few bins, billions of global atomic updates of the
 * same few hundred addresses serialize.
 */
const LOCAL_BINS_MAX = 2048

/** Relative f32 slack for cutoffs and constraints; candidates are re-checked in f64 */
export const REL = 2e-5

/**
 * Plot candidates per bin at most (builds within `REL` of their bin's best). Many builds can tie
 * for a bin's best, e.g. when the target only depends on the plotted stat; past this, the bin's
 * value is still within `REL` of its best.
 */
const plotCap = (len: number) =>
  Math.max(4, Math.min(1024, Math.floor(CANDIDATE_CAP / 4 / Math.max(1, len))))

/** WGSL literal; `undefined` for NaN (not representable) */
function wlit(v: number): string | undefined {
  if (Number.isNaN(v)) return undefined
  if (!Number.isFinite(v)) return v > 0 ? '3.0e38' : '(-3.0e38)'
  const c = Math.max(-3e38, Math.min(3e38, v))
  let s = String(Math.fround(c) === 0 ? 0 : c)
  if (!/[.eE]/.test(s)) s += '.0'
  return s.startsWith('-') ? `(${s})` : s
}

/**
 * Operands per expression: a longer one is computed in steps (same order), as compilers nest each
 * operation of `a+b+c+…` (Metal allows 256 levels, and a team's damage can sum more attacks)
 */
const CHAIN = 64

/** `ops` combined left to right by `join`, each step of `CHAIN` operands kept by `keep` */
function chain(
  ops: string[],
  join: (a: string, b: string) => string,
  keep: (e: string) => string
): string {
  let e = ops[0]
  for (let j = 1; j < ops.length; j++) {
    if (j % CHAIN === 0) e = keep(e)
    e = join(e, ops[j])
  }
  return e
}

/** The `let` statements of generated lines, one each */
function statementsOf(lines: string[]): Line[] {
  return lines.flatMap((line) =>
    line
      .split(';')
      .map((statement) => statement.trim())
      .filter((statement) => statement)
      .map((statement) => ({
        code: `${statement};`,
        decl: [/^let (\w+)/.exec(statement)![1]],
      }))
  )
}

export function shaderSource(
  nodes: OptNode[],
  mins: number[],
  keys: string[],
  arts: ArtifactsBySlot,
  plot: PlotConfig | undefined,
  /**
   * Set rules: when present, enables set-rule checking using the `RS` buffer and `Params`
   * uniform masks (`P.rainbow`, `P.noFour`, `P.moff`, `P.req*`, `P.forbid*`).
   */
  setRules?: { rainbow: number; noFour?: number; maskOffset?: number },
  _tableRows?: number
): string | undefined {
  const K = keys.length
  const col = new Map(keys.map((k, i) => [k, i]))
  const nCons = mins.length
  const cheapNodes = nodes.slice(1, 1 + nCons)
  const names = new Map<OptNode, string>()
  let ok = true,
    i = 0,
    lines: string[] = []
  const visit = (n: OptNode): string => {
    const got = names.get(n)
    if (got !== undefined) return got
    const ops = (n.operands as OptNode[]).map(visit)
    let e: string
    const keep = (x: string) => {
      const nm = `x${i++}`
      lines.push(`let ${nm}:f32=${x};`)
      return nm
    }
    switch (n.operation) {
      case 'const': {
        const l = wlit(n.value)
        if (l === undefined) ok = false
        names.set(n, l ?? '0.0')
        return names.get(n)!
      }
      case 'read':
        names.set(n, `r${col.get(n.path[1] as string)}`)
        return names.get(n)!
      case 'add':
        e = chain(ops, (a, b) => `${a}+${b}`, keep)
        break
      case 'mul':
        e = chain(ops, (a, b) => `${a}*${b}`, keep)
        break
      case 'min':
      case 'max':
        e = chain(ops, (a, b) => `${n.operation}(${a},${b})`, keep)
        break
      case 'res':
        e = `resf(${ops[0]})`
        break
      case 'sum_frac':
        e = `${ops[0]}/(${ops[0]}+${ops[1]})`
        break
      case 'threshold':
        e = `select(${ops[3]},${ops[2]},${ops[0]}>=${ops[1]})`
        break
      default:
        ok = false
        return '0.0'
    }
    const nm = `x${i++}`
    lines.push(`let ${nm}:f32=${e};`)
    names.set(n, nm)
    return nm
  }
  const group = (ns: OptNode[]) => {
    lines = []
    const outs = ns.map(visit)
    return { code: lines.join('\n      '), outs }
  }
  const cons = group(cheapNodes)
  const target = group([nodes[0]])
  // Bounds of the target and constraints over all the builds of a prefix (four pieces fixed, the
  // fifth free; `l${k}`/`h${k}`: each stat's range over the fifth slot). In f32, sums, products,
  // minima, maxima and the threshold's select are monotone: the corners bound exactly what the
  // scalar code computes for each of those builds. (`sum_frac` straddling 0: unbounded.)
  const inames = new Map<OptNode, [string, string]>()
  let ilines: string[] = []
  let ii = 0
  const ivisit = (n: OptNode): [string, string] => {
    const got = inames.get(n)
    if (got) return got
    const ops = (n.operands as OptNode[]).map(ivisit)
    let lo: string, hi: string
    const keep = (x: string) => {
      const w = `ws${ii++}`
      ilines.push(`let ${w}:f32=${x};`)
      return w
    }
    switch (n.operation) {
      case 'const': {
        const l = wlit(n.value) ?? '0.0'
        inames.set(n, [l, l])
        return [l, l]
      }
      case 'read': {
        const c = col.get(n.path[1] as string)
        inames.set(n, [`l${c}`, `h${c}`])
        return [`l${c}`, `h${c}`]
      }
      case 'add':
        lo = chain(
          ops.map((o) => o[0]),
          (a, b) => `${a}+${b}`,
          keep
        )
        hi = chain(
          ops.map((o) => o[1]),
          (a, b) => `${a}+${b}`,
          keep
        )
        break
      case 'mul': {
        // Left to right, as the scalar code. When either operand is a finite constant, scalar
        // multiplication is monotone (no 4-corner min/max explosion), cutting shader size ~50-65%.
        let [a, b] = ops[0]
        const firstOp = n.operands[0] as OptNode
        let aConst =
          firstOp.operation === 'const' && Number.isFinite(firstOp.value)
            ? firstOp.value
            : undefined
        for (let idx = 1; idx < ops.length; idx++) {
          const child = n.operands[idx] as OptNode
          const [c, d] = ops[idx]
          const cConst =
            child.operation === 'const' && Number.isFinite(child.value)
              ? child.value
              : undefined
          if (aConst === 0 || cConst === 0) {
            a = '0.0'
            b = '0.0'
            aConst = 0
          } else if (aConst !== undefined && cConst !== undefined) {
            const v = aConst * cConst
            const vl = wlit(v)
            if (vl === undefined) {
              ok = false
              return ['0.0', '0.0']
            }
            a = vl
            b = vl
            aConst = v
          } else if (cConst !== undefined) {
            const z = `z${ii++}`
            if (cConst > 0)
              ilines.push(`let ${z}l:f32=${a}*${c}; let ${z}h:f32=${b}*${c};`)
            else
              ilines.push(`let ${z}l:f32=${b}*${c}; let ${z}h:f32=${a}*${c};`)
            a = `${z}l`
            b = `${z}h`
            aConst = undefined
          } else if (aConst !== undefined) {
            const z = `z${ii++}`
            if (aConst > 0)
              ilines.push(`let ${z}l:f32=${a}*${c}; let ${z}h:f32=${a}*${d};`)
            else
              ilines.push(`let ${z}l:f32=${a}*${d}; let ${z}h:f32=${a}*${c};`)
            a = `${z}l`
            b = `${z}h`
            aConst = undefined
          } else {
            const y = `y${ii++}`
            ilines.push(
              `let ${y}a:f32=${a}*${c}; let ${y}b:f32=${a}*${d}; let ${y}c:f32=${b}*${c}; let ${y}d:f32=${b}*${d};`,
              `let ${y}l:f32=min(min(${y}a,${y}b),min(${y}c,${y}d)); let ${y}h:f32=max(max(${y}a,${y}b),max(${y}c,${y}d));`
            )
            a = `${y}l`
            b = `${y}h`
            aConst = undefined
          }
        }
        inames.set(n, [a, b])
        return [a, b]
      }
      case 'min':
      case 'max':
        lo = chain(
          ops.map((o) => o[0]),
          (x, y) => `${n.operation}(${x},${y})`,
          keep
        )
        hi = chain(
          ops.map((o) => o[1]),
          (x, y) => `${n.operation}(${x},${y})`,
          keep
        )
        break
      case 'res':
        // decreasing
        lo = `resf(${ops[0][1]})`
        hi = `resf(${ops[0][0]})`
        break
      case 'threshold': {
        // surely >=: pass; surely <: fail; else either
        const [v, t, pass, fail] = ops
        lo = `select(select(min(${pass[0]},${fail[0]}),${fail[0]},${v[1]}<${t[0]}),${pass[0]},${v[0]}>=${t[1]})`
        hi = `select(select(max(${pass[1]},${fail[1]}),${fail[1]},${v[1]}<${t[0]}),${pass[1]},${v[0]}>=${t[1]})`
        break
      }
      case 'sum_frac': {
        const [x, c] = ops
        const cNode = n.operands[1] as OptNode
        const y = `y${ii++}`
        if (
          cNode.operation === 'const' &&
          Number.isFinite(cNode.value) &&
          cNode.value > 0
        ) {
          // For c > 0, x/(x+c) is strictly increasing on both (-inf, -c) and (-c, +inf).
          ilines.push(
            `let ${y}s:f32=${x[0]}+${c[0]}; let ${y}t:f32=${x[1]}+${c[0]}; let ${y}k:bool=${y}s>0.0||${y}t<0.0;`
          )
          lo = `select(-3.0e38,${x[0]}/${y}s,${y}k)`
          hi = `select(3.0e38,${x[1]}/${y}t,${y}k)`
        } else {
          // the corners of the box: monotone in x for each c and in c for each x
          ilines.push(
            `let ${y}s:f32=${x[0]}+${c[0]}; let ${y}t:f32=${x[1]}+${c[1]}; let ${y}k:bool=${y}s>0.0||${y}t<0.0;`,
            `let ${y}a:f32=${x[0]}/${y}s; let ${y}b:f32=${x[0]}/(${x[0]}+${c[1]}); let ${y}c:f32=${x[1]}/(${x[1]}+${c[0]}); let ${y}d:f32=${x[1]}/${y}t;`
          )
          lo = `select(-3.0e38,min(min(${y}a,${y}b),min(${y}c,${y}d)),${y}k)`
          hi = `select(3.0e38,max(max(${y}a,${y}b),max(${y}c,${y}d)),${y}k)`
        }
        break
      }
      default:
        ok = false
        return ['0.0', '0.0']
    }
    const z = `z${ii++}`
    ilines.push(`let ${z}l:f32=${lo}; let ${z}h:f32=${hi};`)
    inames.set(n, [`${z}l`, `${z}h`])
    return [`${z}l`, `${z}h`]
  }
  // Emit cheap constraint interval bounds first, then target interval bounds only when needed.
  ilines = []
  const iCons = cheapNodes.map(ivisit)
  const cheapStatements = statementsOf(ilines)
  ilines = []
  const iTarget = ivisit(nodes[0])
  // only the high ends are checked
  const [cheapLive, targetLive] = liveLines(
    [cheapStatements, statementsOf(ilines)],
    [iCons.map(([, h]) => h), [iTarget[1]]]
  )
  const cheapIlines = cheapLive.map((l) => l.code).join('\n    ')
  const targetIlines = targetLive.map((l) => l.code).join('\n      ')

  const below4 = (m: number) => wlit(m - (Math.abs(m) * 1e-4 + 1e-6))
  const cheapDeadConds = mins.map((m, j) => `(${iCons[j][1]}<${below4(m)})`)
  const targetBoundCheck = plot
    ? 'P.hasFloor != 0u'
    : '(P.mode == 1u || P.hasFloor != 0u)'
  const targetDeadExpr = plot
    ? `(${iTarget[1]} < P.floor4)`
    : `((P.mode == 1u && ${iTarget[1]} < P.thr - (abs(P.thr) * 1e-4 + 1e-6)) || (P.hasFloor != 0u && ${iTarget[1]} < P.floor4))`

  const plotG = plot ? group([nodes[1 + nCons]]) : undefined
  const baseLits = keys.map((k) => wlit(arts.base[k] ?? 0))
  if (!ok || baseLits.some((l) => l === undefined)) return undefined
  const consOk = nCons
    ? mins
        .map(
          (m, j) =>
            `(${cons.outs[j]}>=${wlit(m - (Math.abs(m) * 1e-5 + 1e-6))})`
        )
        .join('&&')
    : ''
  const ks = [...Array(K).keys()]
  const cheapKeySet = new Set(
    readKeys(cheapNodes)
      .map((k) => col.get(k))
      .filter((c): c is number => c !== undefined)
  )
  const cheapKs = ks.filter((k) => cheapKeySet.has(k))
  const restKs = ks.filter((k) => !cheapKeySet.has(k))

  const PLOT_TAKE = plot
    ? `if (inb) { pb = u32(bk); }
        if (!take) {
          if (!inb) { take = true; }
          else if (v >= below(binMax(bk))) { take = atomicAdd(&BIN[${plot.len}u + pb], 1u) < ${plotCap(plot.len)}u; }
        }`
    : ''
  const rules = setRules !== undefined
  const localBins = !!plot && plot.len <= LOCAL_BINS_MAX
  const BINS = localBins ? 'LB' : 'BIN'
  const ruleBindings = `@group(0) @binding(7) var<storage, read> RS: array<u32>;
var<workgroup> redc: array<u32, ${WORKGROUP}>;`
  const pairs = [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 3],
    [2, 3],
  ]
  const outerRules = rules
    ? `let g0 = RS[w0]; let g1 = RS[w1]; let g2 = RS[w2]; let g3 = RS[w3];
    var setDead = false;
    if (P.reqMin0 > 0u) {
      let rc0 = select(0u,1u,g0==P.reqSet0)+select(0u,1u,g1==P.reqSet0)+select(0u,1u,g2==P.reqSet0)+select(0u,1u,g3==P.reqSet0);
      if (rc0 + 1u < P.reqMin0) { setDead = true; }
    }
    if (!setDead && P.reqMin1 > 0u) {
      let rc1 = select(0u,1u,g0==P.reqSet1)+select(0u,1u,g1==P.reqSet1)+select(0u,1u,g2==P.reqSet1)+select(0u,1u,g3==P.reqSet1);
      if (rc1 + 1u < P.reqMin1) { setDead = true; }
    }
    if (!setDead) {
    ${pairs.map(([a, b]) => `let e${a}${b} = select(0u, 1u, g${a} == g${b});`).join(' ')}`
    : ''
  const innerRules = rules
    ? `let g4 = RS[w4];
      let e04 = select(0u, 1u, g0 == g4); let e14 = select(0u, 1u, g1 == g4); let e24 = select(0u, 1u, g2 == g4); let e34 = select(0u, 1u, g3 == g4);
      let c0 = 1u + e01 + e02 + e03 + e04; let c1 = 1u + e01 + e12 + e13 + e14; let c2 = 1u + e02 + e12 + e23 + e24;
      let c3 = 1u + e03 + e13 + e23 + e34; let c4 = 1u + e04 + e14 + e24 + e34;
      let rb = select(0u, 1u, c0 == 1u) + select(0u, 1u, c1 == 1u) + select(0u, 1u, c2 == 1u) + select(0u, 1u, c3 == 1u) + select(0u, 1u, c4 == 1u);
      let rbm = select(P.noFour, P.rainbow, max(max(c0, c1), max(max(c2, c3), c4)) >= 4u);
      if ((((rbm >> rb) & (RS[P.moff + g0] >> c0) & (RS[P.moff + g1] >> c1) & (RS[P.moff + g2] >> c2) & (RS[P.moff + g3] >> c3) & (RS[P.moff + g4] >> c4)) & 1u) == 0u) { continue; }
      if (P.forbid0a != 0xffffffffu) {
        let f0a = select(0u,1u,g0==P.forbid0a)+select(0u,1u,g1==P.forbid0a)+select(0u,1u,g2==P.forbid0a)+select(0u,1u,g3==P.forbid0a)+select(0u,1u,g4==P.forbid0a);
        let f0b = select(0u,1u,g0==P.forbid0b)+select(0u,1u,g1==P.forbid0b)+select(0u,1u,g2==P.forbid0b)+select(0u,1u,g3==P.forbid0b)+select(0u,1u,g4==P.forbid0b);
        if (f0a >= 2u && f0b >= 2u) { continue; }
      }
      if (P.forbid1a != 0xffffffffu) {
        let f1a = select(0u,1u,g0==P.forbid1a)+select(0u,1u,g1==P.forbid1a)+select(0u,1u,g2==P.forbid1a)+select(0u,1u,g3==P.forbid1a)+select(0u,1u,g4==P.forbid1a);
        let f1b = select(0u,1u,g0==P.forbid1b)+select(0u,1u,g1==P.forbid1b)+select(0u,1u,g2==P.forbid1b)+select(0u,1u,g3==P.forbid1b)+select(0u,1u,g4==P.forbid1b);
        if (f1a >= 2u && f1b >= 2u) { continue; }
      }
      allowed = allowed + 1u;`
    : ''
  const rangeLoad = (indices: number[]) =>
    indices
      .map(
        (k) =>
          `let l${k}:f32=p${k}+T[P.rangeBase+${k}u]; let h${k}:f32=p${k}+T[P.rangeBase+${K + k}u];`
      )
      .join(' ')
  return `
struct Params { n0:u32, n1:u32, n2:u32, n3:u32, n4:u32, s0:u32, s1:u32, s2:u32, s3:u32, s4:u32,
  start:u32, count:u32, wgBase:u32, mode:u32, cap:u32, countFailed:u32, thr:f32, floor5:f32, floor4:f32, hasFloor:u32,
  rangeBase:u32, moff:u32, rainbow:u32, noFour:u32, reqSet0:u32, reqMin0:u32, reqSet1:u32, reqMin1:u32,
  forbid0a:u32, forbid0b:u32, forbid1a:u32, forbid1b:u32 }
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> T: array<f32>;
@group(0) @binding(2) var<storage, read> S: array<u32>;
@group(0) @binding(3) var<storage, read_write> WG: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> CNT: array<atomic<u32>, 2>;
@group(0) @binding(5) var<storage, read_write> OUT: array<u32>;
${plot ? '@group(0) @binding(6) var<storage, read_write> BIN: array<atomic<u32>>;' : ''}
${rules ? ruleBindings : ''}
var<workgroup> red: array<f32, ${WORKGROUP}>;
${localBins ? `var<workgroup> LB: array<atomic<u32>, ${plot!.len}>;` : ''}
// order-preserving f32 -> u32 (for atomic maxima); 0 never occurs, so it marks empty
fn enc(v:f32)->u32 { let b = bitcast<u32>(v); if ((b & 0x80000000u) != 0u) { return ~b; } return b | 0x80000000u; }
fn resf(r:f32)->f32 { if (r<0.0) { return 1.0-r/2.0; } else if (r>=0.75) { return 1.0/(r*4.0+1.0); } return 1.0-r; }
${
  plot
    ? `const PSCALE: f32 = ${wlit(plot.scale)};
const PBASE: i32 = ${plot.base | 0};
const PLEN: i32 = ${plot.len | 0};
fn dec(u:u32)->f32 { if ((u & 0x80000000u) != 0u) { return bitcast<f32>(u & 0x7fffffffu); } return bitcast<f32>(~u); }
// A bin's best value from pass 0; none: -3e38
fn binMax(bk:i32)->f32 { let u = atomicLoad(&BIN[u32(bk)]); if (u == 0u) { return -3.0e38; } return dec(u); }
fn below(t:f32)->f32 { return t - abs(t) * ${wlit(REL)}; }`
    : ''
}
@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(local_invocation_index) lid: u32,
        @builtin(workgroup_id) wid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let li = gid.x + gid.y * nwg.x * ${WORKGROUP}u;
  var best: f32 = -3.0e38;
  var failed: u32 = 0u;
  var allowed: u32 = 0u;
  ${
    localBins
      ? `if (P.mode == 0u) { for (var b: u32 = lid; b < ${plot!.len}u; b = b + ${WORKGROUP}u) { atomicStore(&LB[b], 0u); } }
  workgroupBarrier();`
      : ''
  }
  if (li < P.count) {
    var q = P.start + li;
    let i3 = q % P.n3; q = q / P.n3;
    let i2 = q % P.n2; q = q / P.n2;
    let i1 = q % P.n1; let i0 = q / P.n1;
    // table rows of the four outer pieces (w*: rows; r*: stat sums, below)
    let w0 = S[P.s0 + i0]; let w1 = S[P.s1 + i1]; let w2 = S[P.s2 + i2]; let w3 = S[P.s3 + i3];
    ${outerRules}
    let o0 = w0 * ${K}u; let o1 = w1 * ${K}u; let o2 = w2 * ${K}u; let o3 = w3 * ${K}u;
    ${ks.map((k) => `let p${k}:f32=${baseLits[k]}+T[o0+${k}u]+T[o1+${k}u]+T[o2+${k}u]+T[o3+${k}u];`).join('\n    ')}
    var dead = false;
    ${
      cheapDeadConds.length
        ? `${rangeLoad(cheapKs)}
    ${cheapIlines}
    if (${cheapDeadConds.join(' || ')}) { dead = true; }`
        : ''
    }
    if (!dead && ${targetBoundCheck}) {
      ${rangeLoad(restKs)}
      ${targetIlines}
      if (${targetDeadExpr}) { dead = true; }
    }
    if (dead) {
      ${
        rules
          ? `if (P.mode != 1u) { for (var i4: u32 = 0u; i4 < P.n4; i4 = i4 + 1u) { let w4 = S[P.s4 + i4]; ${innerRules} failed = failed + 1u; } }`
          : 'failed = failed + P.n4;'
      }
    } else {
    for (var i4: u32 = 0u; i4 < P.n4; i4 = i4 + 1u) {
      let w4 = S[P.s4 + i4];
      ${innerRules}
      let o4 = w4 * ${K}u;
      ${
        nCons
          ? `${cheapKs.map((k) => `let r${k}:f32=p${k}+T[o4+${k}u];`).join('\n      ')}
      ${cons.code}
      if (!(${consOk})) { failed = failed + 1u; continue; }
      ${restKs.map((k) => `let r${k}:f32=p${k}+T[o4+${k}u];`).join('\n      ')}`
          : `${ks.map((k) => `let r${k}:f32=p${k}+T[o4+${k}u];`).join('\n      ')}`
      }
      ${target.code}
      let v:f32 = ${target.outs[0]};
      if (P.hasFloor != 0u && v < P.floor5) { failed = failed + 1u; continue; }
      ${plotG ? `${plotG.code}\n      let x:f32 = ${plotG.outs[0]};\n      let bk:i32 = i32(floor(x / PSCALE)) - PBASE;\n      let inb = bk >= 0 && bk < PLEN;` : ''}
      if (P.mode != 1u) {
        best = max(best, v);
        ${
          plot
            ? ''
            : `if (P.mode >= 2u && atomicLoad(&CNT[0]) <= P.cap) {
          let s = atomicAdd(&CNT[0], 1u);
          if (s < P.cap) { OUT[s * 2u] = P.start + li; OUT[s * 2u + 1u] = i4; }
        }`
        }
        ${plot ? `if (inb) { let e = enc(v); if (e > atomicLoad(&${BINS}[u32(bk)])) { atomicMax(&${BINS}[u32(bk)], e); } }` : ''}
      } else {
        var take = v >= P.thr;
        ${plot ? 'var pb: u32 = 0xffffffffu;' : ''}
        ${PLOT_TAKE}
        if (take && atomicLoad(&CNT[0]) <= P.cap) {
          let s = atomicAdd(&CNT[0], 1u);
          if (s < P.cap) {
            OUT[s * ${plot ? 3 : 2}u] = P.start + li; OUT[s * ${plot ? 3 : 2}u + 1u] = i4;
            ${plot ? 'OUT[s * 3u + 2u] = pb;' : ''}
          }
        }
      }
    }
    }
    ${rules ? '}' : ''}
  }
  ${
    localBins
      ? `workgroupBarrier();
  if (P.mode == 0u) { for (var b: u32 = lid; b < ${plot!.len}u; b = b + ${WORKGROUP}u) { let u = atomicLoad(&LB[b]); if (u != 0u) { atomicMax(&BIN[b], u); } } }`
      : ''
  }
  if (P.mode == 3u) { return; }
  if (P.countFailed != 0u && failed > 0u) { atomicAdd(&CNT[1], failed); }
  if (P.mode != 1u) {
    red[lid] = best;
    ${rules ? 'redc[lid] = allowed;' : ''}
    workgroupBarrier();
    for (var s: u32 = ${WORKGROUP / 2}u; s > 0u; s = s >> 1u) {
      if (lid < s) { red[lid] = max(red[lid], red[lid + s]); ${rules ? 'redc[lid] = redc[lid] + redc[lid + s];' : ''} }
      workgroupBarrier();
    }
    if (lid == 0u) {
      let bucket = (P.start / ${WORKGROUP}u + wid.x + wid.y * nwg.x) % ${BUCKETS}u;
      atomicMax(&WG[bucket], enc(red[0]));
      ${rules ? `atomicAdd(&WG[${BUCKETS}u + bucket], redc[0]);` : ''}
    }
  }
}
`
}
