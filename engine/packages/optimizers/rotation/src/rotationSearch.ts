import type { RotationMember } from '@genshin-optimizer/engine/sim'
import {
  parseRotation,
  rotationWords,
  wordsRotationText,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationEditKinds } from './rotationEdits'
import {
  allRotationEdits,
  rotationEdits,
  rotationGuard,
  rotationVocabulary,
} from './rotationEdits'

/** A rotation as a rotation search plays it, with the builds it searches for */
export interface RotationScore {
  dps: number
  /** Seconds per rotation */
  time: number
  /** The Energy Recharge each member needs for it (%), as the ER calculator works it out */
  er: Partial<Record<CharacterKey, number>>
  /** The parser's and the simulation's warnings */
  warnings: string[]
  /** What each rotation waits for to be ready, seconds */
  waits?: { label: string; seconds: number }[]
}

export interface RotationCandidate extends RotationScore {
  text: string
  /**
   * Its DPS with builds that fund its Energy Recharge needs instead of the seed's (`erCost`): the
   * damage stats a lower need frees or a higher one takes. Without a cost, its DPS.
   */
  estimate: number
  /**
   * Timing-jitter-averaged estimate (`verify`), when checked: rotations that only win on a narrow
   * frame boundary or phase alignment drop here instead of winning the hill climb.
   */
  robustEstimate?: number
}

/** The ranking value of a candidate: its jitter-verified estimate when checked, else its estimate */
export const candidateRank = (c: RotationCandidate) =>
  c.robustEstimate ?? c.estimate

/**
 * Plays rotations with the search's builds, several at once; `stop` ends it early (the rotations
 * not played yet are undefined)
 */
export type RotationScorer = (
  texts: string[],
  progress?: (played: number) => void,
  stop?: () => boolean
) => Promise<(RotationScore | undefined)[]>

/**
 * Plays rotations at nearby swap-timing offsets to check whether a gain holds under small timing
 * shifts: one array of offset scores per rotation (undefined when stopped early)
 */
export type RotationVerifier = (
  texts: string[],
  stop?: () => boolean
) => Promise<((RotationScore | undefined)[] | undefined)[]>

/**
 * Whether a rotation's Energy Recharge needs can be funded: each member's at most what its build
 * has (`funded`), or `slack` points over what the rotation the search starts from needs (or over
 * 100%). The simulation plays every Burst whatever the energy, so without it a search adds Bursts
 * the team cannot fund.
 */
export function energyFits(
  seed: RotationScore,
  slack = 20,
  funded: Partial<Record<CharacterKey, number>> = {}
) {
  return (score: RotationScore) =>
    Object.entries(score.er).every(([key, need]) => {
      const k = key as CharacterKey
      return (
        (need ?? 0) <=
        Math.max(funded[k] ?? 0, Math.max(seed.er[k] ?? 100, 100) + slack)
      )
    })
}

/** The best rotations a search reports and keeps (the parents of a round are fewer, `keep`) */
const KEPT = 30

/** Two rotations that play the same: the same DPS and time */
export const samePlay = (a: RotationScore, b: RotationScore) =>
  a.time === b.time && Math.abs(a.dps - b.dps) <= 1e-9 * Math.max(a.dps, b.dps)

/** Lets the page paint and take input between slices of a round's work on its thread */
const yieldToPage = (): Promise<void> =>
  (
    globalThis as { scheduler?: { yield?: () => Promise<void> } }
  ).scheduler?.yield?.() ?? new Promise((resolve) => setTimeout(resolve, 0))

/** What a rotation plays, as the parser reads it: rotations written differently that play the same are one */
function playedKey(text: string, members: readonly RotationMember[]) {
  const { steps, loopsTo } = parseRotation(text, members)
  return JSON.stringify([
    steps.map((s) => [s.characterKey, ...s.actions.map((a) => a.text)]),
    loopsTo,
  ])
}

export interface RotationSearchProgress {
  round: number
  /** Rotations played so far */
  played: number
  /** Of this round */
  roundPlayed: number
  roundSize: number
  seed: RotationCandidate
  best: RotationCandidate
  /** The best rotations so far, best first (the seed among them until something beats it) */
  top: RotationCandidate[]
}

export interface RotationSearchResult {
  seed: RotationCandidate
  /** The best rotations found, best first (the seed among them when nothing beat it) */
  best: RotationCandidate[]
  played: number
  rounds: number
  /** Why it ended */
  ended: 'converged' | 'time' | 'rounds' | 'cancelled'
}

/**
 * A hill climb from a written rotation: each round plays every rotation one change away from the
 * best few so far (`rotationEdits`, kept to `rotationGuard`), keeps those whose Energy Recharge
 * needs fit (`energyFits`) and that bring no warning the seed does not have, and stops when three
 * rounds in a row find nothing better (and, with `widen`, a round from more of the best does not
 * either), at `deadline` (ms) or after `maxRounds`. Rotations are
 * ranked by their `estimate`: with `erCost`, the Energy Recharge a rotation needs is paid in the
 * damage stats it takes from the builds (one that lowers a need gains what it frees).
 */
export async function searchRotations({
  seed,
  members,
  score,
  verify,
  deadline,
  maxRounds = 12,
  keep = 4,
  erSlack = 20,
  funded,
  erCost,
  kinds = allRotationEdits,
  plan,
  widen,
  reference,
  constellations,
  onProgress,
  isCancelled = () => false,
}: {
  seed: string
  members: readonly RotationMember[]
  score: RotationScorer
  /** Timing-jitter verifier for top candidates (prevents overfitting single-frame cliffs) */
  verify?: RotationVerifier
  deadline: number
  maxRounds?: number
  keep?: number
  erSlack?: number
  /** Each member's Energy Recharge with the builds the rotations are played with (%) */
  funded?: Partial<Record<CharacterKey, number>>
  /** The DPS the builds give up to have the Energy Recharge a rotation needs */
  erCost?: (score: RotationScore, base?: RotationScore) => number
  /** What it may change (`rotationEdits`) */
  kinds?: RotationEditKinds
  /** The rotation whose plan every rotation keeps to (`rotationGuard`); the seed by default */
  plan?: string
  /** When the best few find nothing better, one more round from this many of the best */
  widen?: number
  /**
   * What estimates and Energy Recharge fits are measured from (several searches from different
   * starts, compared): the seed's play by default
   */
  reference?: RotationScore & { text?: string; robustEstimate?: number }
  /** The members' constellations the rotations are played at: what their actions may be */
  constellations?: Partial<Record<CharacterKey, number>>
  onProgress?: (progress: RotationSearchProgress) => void
  isCancelled?: () => boolean
}): Promise<RotationSearchResult> {
  const seedSteps = rotationWords(seed, members)
  const seedText = wordsRotationText(seedSteps)
  const [seedScore] = await score([seedText])
  if (!seedScore || !(seedScore.dps > 0))
    throw new Error('The rotation could not be played.')
  const base = reference ?? seedScore
  const seedCost = erCost?.(base, base) ?? 0
  const estimate = (s: RotationScore) =>
    erCost ? s.dps + seedCost - erCost(s, base) : s.dps
  const start: RotationCandidate = {
    text: seedText,
    ...seedScore,
    estimate: estimate(seedScore),
  }
  const known = new Set(seedScore.warnings)
  const stop = () => isCancelled() || Date.now() > deadline
  const verified = new Map<string, number>()
  const seedKey = playedKey(seedText, members)
  if (verify) {
    if (
      reference?.text === seedText &&
      reference.robustEstimate !== undefined
    ) {
      start.robustEstimate = reference.robustEstimate
      verified.set(seedKey, reference.robustEstimate)
    } else if (!stop()) {
      const [offsets] = await verify([seedText], stop)
      if (offsets) {
        const valid = offsets.filter(
          (s): s is RotationScore => !!s && s.dps > 0
        )
        if (!reference)
          for (const s of valid) for (const w of s.warnings) known.add(w)
        const all = [seedScore, ...valid]
        start.robustEstimate =
          all.reduce((sum, s) => sum + estimate(s), 0) / all.length
        verified.set(seedKey, start.robustEstimate)
      }
    }
  }
  const baselineRank = reference?.robustEstimate ?? candidateRank(start)
  const verifyTop = async (
    list: RotationCandidate[],
    want: number
  ): Promise<RotationCandidate[]> => {
    if (!verify || stop()) return list
    const sortList = (items: RotationCandidate[]) =>
      items.sort(
        (a, b) =>
          candidateRank(b) - candidateRank(a) || a.text.length - b.text.length
      )
    sortList(list)
    // Up to two passes so if cliff-artifact candidates drop after jitter verification, the real
    // candidates that surface into the top `want` also get verified before becoming parents.
    for (let pass = 0; pass < 2 && !stop(); pass++) {
      const batchSize = pass === 0 ? Math.max(want * 2, 8) : want
      const todo: { candidate: RotationCandidate; key: string }[] = []
      for (const c of list) {
        if (todo.length >= batchSize) break
        const k = playedKey(c.text, members)
        if (verified.has(k)) {
          c.robustEstimate = verified.get(k)
          continue
        }
        if (todo.length >= want && c.estimate < baselineRank * 0.98) break
        todo.push({ candidate: c, key: k })
      }
      if (!todo.length) break
      const results = await verify(
        todo.map((t) => t.candidate.text),
        stop
      )
      let demoted = false
      todo.forEach(({ candidate: c, key }, idx) => {
        const offsets = results[idx]
        if (!offsets) return
        const fragile = offsets.some(
          (s) => s && !s.warnings.every((w) => known.has(w))
        )
        let robust: number
        if (fragile) {
          robust = Math.min(c.estimate, baselineRank)
        } else {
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
      sortList(list)
      if (!demoted) break
    }
    return list
  }
  onProgress?.({
    round: 0,
    played: 1,
    roundPlayed: 1,
    roundSize: 1,
    seed: start,
    best: start,
    top: [start],
  })
  const fits = energyFits(base, erSlack, funded)
  const ok = rotationGuard(
    plan === undefined ? seedSteps : rotationWords(plan, members)
  )
  const vocabulary = rotationVocabulary(seedSteps, constellations)
  const seen = new Set([seedKey])
  let pool = [start]
  let played = 1
  let stale = 0
  let round = 0
  let width = keep
  let ended: RotationSearchResult['ended'] = 'rounds'
  while (round < maxRounds) {
    if (stop()) {
      ended = isCancelled() ? 'cancelled' : 'time'
      break
    }
    round++
    const texts: string[] = []
    let slice = performance.now()
    for (const parent of pool.slice(0, width))
      for (const steps of rotationEdits(
        rotationWords(parent.text, members),
        vocabulary,
        kinds
      )) {
        if (performance.now() - slice > 8) {
          await yieldToPage()
          slice = performance.now()
        }
        if (!ok(steps)) continue
        const text = wordsRotationText(steps)
        const key = playedKey(text, members)
        if (seen.has(key)) continue
        seen.add(key)
        texts.push(text)
      }
    if (!texts.length) {
      if (widen && width < widen) {
        width = widen
        continue
      }
      ended = 'converged'
      break
    }
    const bestBefore = candidateRank(pool[0])
    const top = pool.slice(0, KEPT)
    onProgress?.({
      round,
      played,
      roundPlayed: 0,
      roundSize: texts.length,
      seed: start,
      best: pool[0],
      top,
    })
    const scores = await score(
      texts,
      (n) =>
        onProgress?.({
          round,
          played: played + n,
          roundPlayed: n,
          roundSize: texts.length,
          seed: start,
          best: pool[0],
          top,
        }),
      stop
    )
    const found: RotationCandidate[] = []
    scores.forEach((s, i) => {
      if (!s) return
      played++
      if (s.dps > 0 && fits(s) && s.warnings.every((w) => known.has(w)))
        found.push({ text: texts[i], ...s, estimate: estimate(s) })
    })
    // (rotations that play the same, as an action written that changes nothing: the shortest)
    const merged: RotationCandidate[] = []
    for (const c of [...pool, ...found].sort(
      (a, b) =>
        candidateRank(b) - candidateRank(a) || a.text.length - b.text.length
    ))
      if (!merged.some((m) => samePlay(m, c))) merged.push(c)
    await verifyTop(merged, Math.max(width, 6))
    pool = merged.slice(0, Math.max(KEPT, widen ?? 0))
    onProgress?.({
      round,
      played,
      roundPlayed: texts.length,
      roundSize: texts.length,
      seed: start,
      best: pool[0],
      top: pool.slice(0, KEPT),
    })
    // (out of time or cancelled: a rotation that fails to play scores nothing too, and is only
    // left out)
    if (scores.some((s) => !s) && stop()) {
      ended = isCancelled() ? 'cancelled' : 'time'
      break
    }
    if (candidateRank(pool[0]) > bestBefore * (1 + 1e-4)) {
      stale = 0
      width = keep
    } else stale++
    if (stale >= 3) {
      // (before it ends: once from more of the best, which may lead somewhere the best few do not)
      if (widen && width < widen) {
        width = widen
        stale = 2
        continue
      }
      ended = 'converged'
      break
    }
  }
  return { seed: start, best: pool, played, rounds: round, ended }
}
