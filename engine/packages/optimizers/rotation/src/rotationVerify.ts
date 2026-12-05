import type { RotationCandidate, RotationScore } from './rotationCandidate'
import { candidateRank } from './rotationCandidate'

/** Rotations are checked at the jitter offsets only while within this of the best one's rank */
const CONTENDING = 0.985
/** Checks a round's best get at most (a best demoted by its check brings the next ones up) */
const VERIFY_PASSES = 3

/**
 * Plays rotations at nearby swap-timing offsets to check whether a gain holds under small timing
 * shifts: one array of offset scores per rotation (undefined when stopped early)
 */
export type RotationVerifier = (
  texts: string[],
  stop?: () => boolean
) => Promise<((RotationScore | undefined)[] | undefined)[]>

/** Rotations best first: by rank, then the shortest written */
export const byRank = (a: RotationCandidate, b: RotationCandidate) =>
  candidateRank(b) - candidateRank(a) || a.text.length - b.text.length

/**
 * A search's check of its best rotations at the jitter offsets (`verify`): those that compete
 * with the best one, at most `want` a pass, each ranked by the average estimate of its plays
 * (`robustEstimate`), or no higher than the baseline when an offset brings a warning not `known`
 * (a rotation that only wins on a frame boundary). Each rotation is checked once (`verified`, by
 * `keyOf`); the list comes back sorted by rank.
 */
export function topVerifier({
  verify,
  keyOf,
  known,
  verified,
  baselineRank,
  estimate,
  stop,
}: {
  verify: RotationVerifier | undefined
  keyOf: (text: string) => string
  known: ReadonlySet<string>
  verified: Map<string, number>
  baselineRank: number
  estimate: (score: RotationScore) => number
  stop: () => boolean
}) {
  return async (
    list: RotationCandidate[],
    want: number
  ): Promise<RotationCandidate[]> => {
    list.sort(byRank)
    if (!verify || stop()) return list
    // (only those that compete with the best: a demoted best brings the next ones within reach)
    for (let pass = 0; pass < VERIFY_PASSES && !stop(); pass++) {
      const bar = Math.max(candidateRank(list[0]), baselineRank) * CONTENDING
      const todo: { candidate: RotationCandidate; key: string }[] = []
      for (const c of list) {
        if (todo.length >= want) break
        const key = keyOf(c.text)
        const robust = verified.get(key)
        if (robust !== undefined) {
          c.robustEstimate = robust
          continue
        }
        if (c.estimate < bar) break
        todo.push({ candidate: c, key })
      }
      if (!todo.length) break
      const results = await verify(
        todo.map((t) => t.candidate.text),
        stop
      )
      let demoted = false
      todo.forEach(({ candidate: c, key }, i) => {
        const offsets = results[i]
        if (!offsets) return
        const fragile = offsets.some(
          (s) => s && !s.warnings.every((w) => known.has(w))
        )
        let robust: number
        if (fragile) robust = Math.min(c.estimate, baselineRank)
        else {
          const valid = offsets.filter(
            (s): s is RotationScore => !!s && s.dps > 0
          )
          const all = [c, ...valid]
          robust = all.reduce((sum, s) => sum + estimate(s), 0) / all.length
        }
        if (robust < c.estimate * (1 - 1e-4)) demoted = true
        c.robustEstimate = robust
        verified.set(key, robust)
      })
      list.sort(byRank)
      if (!demoted) break
    }
    return list
  }
}
