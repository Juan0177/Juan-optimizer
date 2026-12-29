import type { EvaluatedGaussian } from '@genshin-optimizer/gi/upopt'

/**
 * What an artifact can turn out as: a probability, the share of it that keeps the constraints, and
 * the target's value.
 */
export type Outcomes = {
  p: Float64Array
  met: Float64Array
  value: Float64Array
}

/** More outcomes than this are put together by value: a bar of the chart is still 100s of them wide */
const OUTCOMES_KEPT = 20_000

/** Collects outcomes, few enough to keep for every candidate looked at */
export function outcomeList() {
  let size = 0
  let p = new Float64Array(1024)
  let met = new Float64Array(1024)
  let value = new Float64Array(1024)
  const longer = (list: Float64Array) => {
    const next = new Float64Array(2 * list.length)
    next.set(list)
    return next
  }
  return {
    add(weight: number, { constr_prob, f_mu }: EvaluatedGaussian) {
      if (size === p.length) {
        p = longer(p)
        met = longer(met)
        value = longer(value)
      }
      p[size] = weight
      met[size] = weight * constr_prob
      value[size++] = f_mu[0]
    },
    result(): Outcomes {
      const all = {
        p: p.slice(0, size),
        met: met.slice(0, size),
        value: value.slice(0, size),
      }
      return size > OUTCOMES_KEPT ? byValue(all) : all
    },
  }
}

/** The outcomes of about the same value as one, at their average */
function byValue({ p, met, value }: Outcomes): Outcomes {
  const lowest = value.reduce((low, v) => Math.min(low, v))
  const highest = value.reduce((high, v) => Math.max(high, v))
  const scale = (OUTCOMES_KEPT - 1) / (highest - lowest || 1)
  const together = {
    p: new Float64Array(OUTCOMES_KEPT),
    met: new Float64Array(OUTCOMES_KEPT),
    value: new Float64Array(OUTCOMES_KEPT),
  }
  for (let i = 0; i < value.length; i++) {
    const at = Math.round((value[i] - lowest) * scale)
    together.p[at] += p[i]
    together.met[at] += met[i]
    together.value[at] += p[i] * value[i]
  }
  const isUsed = (_: number, i: number) => together.p[i] > 0
  return {
    p: together.p.filter(isUsed),
    met: together.met.filter(isUsed),
    value: together.value.map((v, i) => v / together.p[i]).filter(isUsed),
  }
}
