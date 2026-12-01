import type { ArtifactBuildData, PlotData, SolverBuild } from '../common.js'
import type { PlotConfig } from '../type.js'
import type { KernelPlot } from './kernel.js'

/** The value next to `x` whose plot bin (`floor(value / scale)`) is `key`; `x` is close to that bin */
export function insideBin(x: number, key: number, scale: number): number {
  const own = Math.floor(x / scale)
  if (own === key) return x
  const down = own > key
  const edge = (down ? key + 1 : key) * scale
  for (
    let eps = Math.abs(edge) * 2 ** -52 || 2 ** -1074;
    eps < scale;
    eps *= 2
  ) {
    const y = down ? edge - eps : edge + eps
    if (Math.floor(y / scale) === key) return y
  }
  return (key + 0.5) * scale
}

/** Best build per plot bin, for one worker */
export class PlotStore {
  private readonly cfg: PlotConfig
  private readonly V: Float64Array
  private readonly X: Float64Array
  private readonly I: Int32Array
  private readonly D: Uint8Array
  private readonly ids: (string[] | undefined)[]
  private readonly miss = new Map<number, SolverBuild>()

  constructor(cfg: PlotConfig) {
    this.cfg = cfg
    this.V = new Float64Array(cfg.len).fill(Number.NEGATIVE_INFINITY)
    this.X = new Float64Array(cfg.len)
    this.I = new Int32Array(cfg.len * 5)
    this.D = new Uint8Array(cfg.len)
    this.ids = Array(cfg.len)
  }
  kernelPlot(lists: ArtifactBuildData[][]): KernelPlot {
    const { scale, base } = this.cfg
    return {
      scale,
      base,
      V: this.V,
      X: this.X,
      I: this.I,
      D: this.D,
      miss: (x, v, i0, i1, i2, i3, i4) =>
        this.add(x, v, () => idsOf(lists, [i0, i1, i2, i3, i4], 0)),
    }
  }
  /**
   * Record a build outside the kernel (out-of-range bins, GPU results). `at`: its bin when
   * already decided (by the GPU, from its f32 plot value). A build right on a bin edge then goes
   * to that bin, and its plot value moves inside it (by about f32 rounding), so that `mergePlot`
   * keeps it there too.
   */
  add(x: number, v: number, ids: () => string[], at?: number) {
    if (!Number.isFinite(x) || !(v > Number.NEGATIVE_INFINITY)) return
    const { scale, base, len } = this.cfg
    let bin = Math.floor(x / scale) - base
    if (at !== undefined && at !== bin && at >= 0 && at < len) {
      x = insideBin(x, at + base, scale)
      bin = at
    }
    if (bin >= 0 && bin < len) {
      if (v > this.V[bin]) {
        this.V[bin] = v
        this.X[bin] = x
        this.ids[bin] = ids()
      }
      return
    }
    const key = bin
    const old = this.miss.get(key)
    if (!old || old.value < v)
      this.miss.set(key, { value: v, plot: x, artifactIds: ids() })
  }
  /** Resolve artifact ids of bins updated by the last kernel call */
  commit(lists: ArtifactBuildData[][]) {
    const { D, I, ids } = this
    for (let b = 0; b < D.length; b++)
      if (D[b]) {
        D[b] = 0
        ids[b] = idsOf(lists, I, b)
      }
  }
  data(): PlotData {
    const out: PlotData = {}
    let i = 0
    for (let b = 0; b < this.V.length; b++)
      if (this.V[b] > Number.NEGATIVE_INFINITY && this.ids[b])
        out[i++] = {
          value: this.V[b],
          plot: this.X[b],
          artifactIds: this.ids[b]!,
        }
    for (const build of this.miss.values()) out[i++] = build
    return out
  }
}

export function idsOf(
  lists: ArtifactBuildData[][],
  indices: ArrayLike<number>,
  entry: number
): string[] {
  const ids: string[] = []
  for (let l = 0; l < 5; l++) {
    const id = lists[l][indices[entry * 5 + l]].id
    if (id) ids.push(id) // '' = empty slot (partial builds)
  }
  return ids
}
