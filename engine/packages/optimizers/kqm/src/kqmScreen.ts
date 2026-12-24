import type { MainStatKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type {
  KqmMains,
  KqmRolls,
  KqmScore,
  KqmSets,
  KqmTier,
} from '@genshin-optimizer/gi/solver'
import {
  betterScore,
  cappedRolls,
  compareScores,
  DEFICIT_TOL,
  KQM_FOUR_STAR_ROLLS_LESS,
  KQM_FOUR_STAR_SCALE,
  kqmRarity,
  kqmRollCaps,
  kqmRollValue,
  kqmTier,
  scoreAt,
  scoreOf,
  screenSets,
} from '@genshin-optimizer/gi/solver'
import { kqmMainValues, kqmValues, pref } from './kqmArtifacts'
import { TWO_PIECE_CLASSES, twoPieceClasses } from './kqmSearchSizes'
import type { MemberSpace, Problem, Score } from './kqmSpace'
import type { KqmBuild } from './kqmTypes'

/**
 * Piece-accurate wanted roll budget and per-substat cap for a tier (4★ pieces have 2 fewer
 * upgrades and 0.8 roll value, as `pieceSpecs` models them).
 */
function tierBounds(
  tier: KqmTier,
  four: number,
  mains: KqmMains
): { budget: number; cap: Record<SubstatKey, number>; subScale: number } {
  const off = mains.off ?? 'circlet'
  const slots: MainStatKey[] = [
    'hp',
    'atk',
    mains.sands,
    mains.goblet,
    mains.circlet,
  ]
  const isFour = [
    four >= 1,
    four >= 2,
    four >= 4 && off !== 'sands',
    four >= 4 && off !== 'goblet',
    four >= 4 && off !== 'circlet',
  ]
  let budget = 0
  const pieceMax: number[] = []
  for (let i = 0; i < 5; i++) {
    const scale = isFour[i] ? KQM_FOUR_STAR_SCALE : 1
    const ups = tier.pieceRolls - 4 - (isFour[i] ? KQM_FOUR_STAR_ROLLS_LESS : 0)
    const shared = tier.pieces?.[i].lines ?? tier.lines
    const wanted = shared + Math.min(tier.pieces?.[i].ups ?? tier.ups, ups)
    const maxUps = tier.free
      ? Math.min(ups, Math.max(0, wanted - 1))
      : Math.min(tier.pieces?.[i].ups ?? tier.ups, ups)
    budget += wanted * scale
    pieceMax.push((wanted > 0 ? 1 + maxUps : 0) * scale)
  }
  const subScale = (5 - four + KQM_FOUR_STAR_SCALE * four) / 5
  const cap = Object.fromEntries(
    allSubstatKeys.map((k) => {
      let max = 0
      for (let i = 0; i < 5; i++) if (slots[i] !== k) max += pieceMax[i]
      const lim = tier.limits?.[k]?.max
      if (lim !== undefined) max = Math.min(max, lim)
      return [k, max]
    })
  ) as Record<SubstatKey, number>
  return { budget, cap, subScale }
}

/** How much Energy Recharge these stats still lack for the requirements it meets */
function energyGap(
  problem: Problem,
  stats: Float64Array,
  erConstraints: readonly { idx: number; min: number; slope: number }[]
): number {
  let most = Number.NEGATIVE_INFINITY
  if (!erConstraints.length) return most
  const values = problem.requirementsAt(stats)
  for (const { idx, min, slope } of erConstraints)
    most = Math.max(most, (min - (values[idx] || 0)) / slope)
  return most
}

/**
 * How good a member's builds with each of these sets get, about, starting from `current`'s main
 * stats and rolls: the rolls exchanged for each set (`screenSets`), or in a tier only its Energy
 * Recharge ones (`createProblemScreener`)
 */
export function createSetScreener(
  problem: Problem,
  current: Pick<KqmBuild, 'mains' | 'rolls' | 'standard'>,
  spaceMains: readonly KqmMains[]
): (combos: readonly KqmSets[]) => KqmScore[] {
  if (kqmTier(problem.standard)) {
    const screen = createProblemScreener(problem, current, spaceMains)
    return (combos) => combos.map(screen)
  }
  const mainValues = kqmMainValues()
  const scores = new Map<string, KqmScore>()
  return (combos) => {
    const asked = combos.map((sets) => ({
      sets,
      key: setsRead(problem, sets, kqmRarity(sets, mainValues).four),
    }))
    const fresh = new Map(
      asked.flatMap(({ key, sets }) => (scores.has(key) ? [] : [[key, sets]]))
    )
    const found = screenSets(
      problem,
      [...fresh.values()],
      spaceMains,
      current,
      mainValues
    )
    for (const [i, key] of [...fresh.keys()].entries())
      scores.set(key, found[i])
    return asked.map(({ key }) => scores.get(key)!)
  }
}

/** `createSetScreener` for sets that each have a problem, best first */
export function screenedSets(
  combos: readonly KqmSets[],
  problemOf: (sets: KqmSets) => Problem,
  current: Pick<KqmBuild, 'mains' | 'rolls' | 'standard'>,
  spaceMains: readonly KqmMains[]
): { sets: KqmSets; score: KqmScore }[] {
  const byProblem = new Map<Problem, KqmSets[]>()
  for (const sets of combos) {
    const own = problemOf(sets)
    const alike = byProblem.get(own)
    if (alike) alike.push(sets)
    else byProblem.set(own, [sets])
  }
  return [...byProblem]
    .flatMap(([own, alike]) => {
      const scores = createSetScreener(own, current, spaceMains)(alike)
      return alike.map((sets, i) => ({ sets, score: scores[i] }))
    })
    .sort((a, b) => compareScores(a.score, b.score))
}

/** All that a problem's scores read of sets: the counts in its formulas and the rarity mix */
function setsRead(problem: Problem, sets: KqmSets, four: number) {
  let key = String(four)
  for (const [set, count] of Object.entries(sets))
    if (count && problem.columnOf(set) >= 0) key += `|${set}:${count}`
  return key
}

/**
 * Fast, requirement-aware screener for candidate sets (or a weapon's problem) starting from
 * `current`'s main stats and rolls. Rebalances Energy Recharge substats (and ER Sands / CRIT DMG
 * Circlet when needed or overcapped) so sets without 2-piece ER or 4★ sets are not ranked below
 * weaker +20% ER sets on fixed rolls from another build or warm-up.
 */
export function createProblemScreener(
  problem: Problem,
  current: Pick<KqmBuild, 'mains' | 'rolls' | 'standard'>,
  spaceMains: readonly KqmMains[]
): (sets: KqmSets) => KqmScore {
  const standard = problem.standard
  const tier = kqmTier(standard)
  const ownRolls = !!tier?.own
  const mainValues = kqmMainValues()
  const erCol = problem.columnOf('enerRech_')
  const crCol = problem.columnOf('critRate_')
  const cdCol = problem.columnOf('critDMG_')
  const erRoll5 = kqmRollValue('enerRech_', standard)

  const probeRolls = cappedRolls(current.rolls, current.mains, standard)
  const probeStats = problem.statsOf(
    kqmValues({ sets: {}, mains: current.mains, rolls: probeRolls, standard })
  )
  const erConstraints: { idx: number; min: number; slope: number }[] = []
  if (erCol >= 0 && problem.mins.length > 0) {
    const before = problem.requirementsAt(probeStats)
    probeStats[erCol] += 0.1
    const after = problem.requirementsAt(probeStats)
    probeStats[erCol] -= 0.1
    for (let j = 0; j < problem.mins.length; j++) {
      const slope = (after[j] - before[j]) / 0.1
      if (slope > 0.05)
        erConstraints.push({ idx: j, min: problem.mins[j], slope })
    }
  }

  const subGains: { key: SubstatKey; gain: number }[] = []
  if (!ownRolls) {
    const t0 = scoreAt(problem, probeStats).total
    for (const k of allSubstatKeys) {
      if (k === 'enerRech_') continue
      const c = problem.columnOf(k)
      if (c < 0) continue
      const step = kqmRollValue(k, standard)
      probeStats[c] += step
      const t1 = scoreAt(problem, probeStats).total
      probeStats[c] -= step
      subGains.push({ key: k, gain: t1 - t0 })
    }
    subGains.sort((a, b) => b.gain - a.gain)
  }
  const bestSubs = subGains.filter((s) => s.gain > 0).map((s) => s.key)
  const readSubs = new Set<SubstatKey>([
    ...(erConstraints.length > 0 || problem.scales.has('enerRech_')
      ? (['enerRech_'] as const)
      : []),
    ...subGains.map((s) => s.key),
  ])
  // Sacrifice dead filler (KQMS) and zero-marginal read stats first, then lowest-gain stats
  const drainOrder = [
    ...(!tier
      ? allSubstatKeys.filter((k) => k !== 'enerRech_' && !readSubs.has(k))
      : []),
    ...subGains.filter((s) => s.gain <= 0).map((s) => s.key),
    ...subGains
      .filter((s) => s.gain > 0)
      .reverse()
      .map((s) => s.key),
  ]

  const hasErSands = spaceMains.some((m) => m.sands === 'enerRech_')
  const hasCdCirclet = spaceMains.some((m) => m.circlet === 'critDMG_')
  let bestNonErSands: MainStatKey | undefined
  if (current.mains.sands === 'enerRech_') {
    const sandsSet = [...new Set(spaceMains.map((m) => m.sands))].filter(
      (s) => s !== 'enerRech_'
    )
    let bestTotal = Number.NEGATIVE_INFINITY
    for (const sands of sandsSet) {
      const m = { ...current.mains, sands }
      const total = scoreOf(
        problem,
        kqmValues({
          sets: {},
          mains: m,
          rolls: cappedRolls(current.rolls, m, standard),
          standard,
        })
      ).total
      if (total > bestTotal) {
        bestTotal = total
        bestNonErSands = sands
      }
    }
  }

  const evalWithMains = (
    sets: KqmSets,
    mains: KqmMains
  ): { score: KqmScore; erGap: number; crCapped: boolean } => {
    const rarity = kqmRarity(sets, mainValues)
    const bounds =
      tier && !ownRolls ? tierBounds(tier, rarity.four, mains) : undefined
    const budget = bounds ? bounds.budget : rarity.rolls
    const cap = bounds ? bounds.cap : kqmRollCaps(mains, standard)
    const erStep = tier ? erRoll5 : erRoll5 * rarity.subScale
    const subScale = bounds ? bounds.subScale : rarity.subScale
    const limitMin = (k: SubstatKey) => (tier?.limits?.[k]?.min ?? 0) * subScale

    const rolls: KqmRolls = cappedRolls(current.rolls, mains, standard)
    const countUsed = (r: KqmRolls) => {
      let sum = 0
      for (const k of allSubstatKeys)
        if (!tier || readSubs.has(k)) sum += r[k] ?? 0
      return sum
    }
    if (!ownRolls && budget > 0) {
      const used = countUsed(rolls)
      if (used > budget) {
        const factor = budget / used
        for (const k of allSubstatKeys)
          if ((!tier || readSubs.has(k)) && rolls[k]) rolls[k]! *= factor
      }
    }

    const evalRolls = (r: KqmRolls) => {
      const stats = problem.statsOf(
        kqmValues({ sets, mains, rolls: r, standard })
      )
      return {
        score: scoreAt(problem, stats),
        erGap: energyGap(problem, stats, erConstraints),
        stats,
      }
    }

    let res = evalRolls(rolls)
    const active: KqmRolls = { ...rolls }
    let dirty = false

    if (!ownRolls && erConstraints.length > 0 && erStep > 0 && budget > 0) {
      const curEr = active.enerRech_ ?? 0
      const maxEr = Math.min(cap.enerRech_, budget)
      const used = countUsed(active)
      if (res.erGap > 1e-6) {
        const add = Math.min(res.erGap / erStep, Math.max(0, maxEr - curEr))
        if (add > 1e-6) {
          active.enerRech_ = curEr + add
          let take = Math.max(0, add - Math.max(0, budget - used))
          if (take > 1e-6) {
            for (const k of drainOrder) {
              if (take <= 1e-6) break
              const avail = Math.max(0, (active[k] ?? 0) - limitMin(k))
              if (avail <= 0) continue
              const d = Math.min(avail, take)
              active[k] = (active[k] ?? 0) - d
              take -= d
            }
          }
          dirty = true
        }
      } else if (
        res.erGap < -1e-6 &&
        curEr > limitMin('enerRech_') &&
        bestSubs.length > 0
      ) {
        const freed = Math.min(
          curEr - limitMin('enerRech_'),
          -res.erGap / erStep
        )
        if (freed > 1e-6) {
          const trial: KqmRolls = { ...active, enerRech_: curEr - freed }
          const targets = bestSubs.slice(0, 2)
          let left = freed
          const share = freed / targets.length
          for (const k of targets) {
            const put = Math.min(share, Math.max(0, cap[k] - (trial[k] ?? 0)))
            if (put > 0) {
              trial[k] = (trial[k] ?? 0) + put
              left -= put
            }
          }
          for (const k of bestSubs) {
            if (left <= 1e-6) break
            const put = Math.min(left, Math.max(0, cap[k] - (trial[k] ?? 0)))
            if (put > 0) {
              trial[k] = (trial[k] ?? 0) + put
              left -= put
            }
          }
          const tRes = evalRolls(trial)
          if (betterScore(tRes.score, res.score)) {
            Object.assign(active, trial)
            res = tRes
          }
        }
      }
    }

    // Warm-up (empty rolls) or upgrading from 4★ to 5★: place leftover budget on top offensive stats
    if (!ownRolls && bestSubs.length > 0 && budget > 0) {
      let leftover = budget - countUsed(active)
      if (leftover > 0.5) {
        const targets = bestSubs.slice(0, 3)
        const share = leftover / targets.length
        for (const k of targets) {
          const put = Math.min(share, Math.max(0, cap[k] - (active[k] ?? 0)))
          if (put > 0) {
            active[k] = (active[k] ?? 0) + put
            leftover -= put
          }
        }
        for (const k of bestSubs) {
          if (leftover <= 1e-6) break
          const put = Math.min(leftover, Math.max(0, cap[k] - (active[k] ?? 0)))
          if (put > 0) {
            active[k] = (active[k] ?? 0) + put
            leftover -= put
          }
        }
        dirty = true
      }
    }

    if (dirty) res = evalRolls(active)

    let crCapped = false
    if (
      crCol >= 0 &&
      cdCol >= 0 &&
      (mains.circlet === 'critRate_' || (active.critRate_ ?? 0) > 1)
    ) {
      res.stats[crCol] += 0.01
      const bumped = scoreAt(problem, res.stats).total
      res.stats[crCol] -= 0.01
      if (bumped <= res.score.total + Math.abs(res.score.total) * 1e-9) {
        crCapped = true
        if (!ownRolls && (active.critRate_ ?? 0) > limitMin('critRate_')) {
          const shift = Math.min(
            (active.critRate_ ?? 0) - limitMin('critRate_'),
            Math.max(0, cap.critDMG_ - (active.critDMG_ ?? 0))
          )
          if (shift > 1e-6) {
            for (const amount of [shift * 0.5, shift]) {
              const trial: KqmRolls = {
                ...active,
                critRate_: (active.critRate_ ?? 0) - amount,
                critDMG_: (active.critDMG_ ?? 0) + amount,
              }
              const tRes = evalRolls(trial)
              if (betterScore(tRes.score, res.score)) res = tRes
            }
          }
        }
      }
    }

    return { score: res.score, erGap: res.erGap, crCapped }
  }

  const scores = new Map<string, KqmScore>()
  return (sets: KqmSets): KqmScore => {
    const four = kqmRarity(sets, mainValues).four
    const key = setsRead(problem, sets, four)
    const known = scores.get(key)
    if (known) return known
    let bestMains = current.mains
    let best = evalWithMains(sets, bestMains)
    if (
      best.score.deficit > DEFICIT_TOL &&
      bestMains.sands !== 'enerRech_' &&
      hasErSands
    ) {
      const altMains: KqmMains = {
        ...bestMains,
        sands: 'enerRech_',
        ...(four >= 4 ? { off: 'sands' } : {}),
      }
      const alt = evalWithMains(sets, altMains)
      if (betterScore(alt.score, best.score)) {
        best = alt
        bestMains = altMains
      }
    } else if (
      bestMains.sands === 'enerRech_' &&
      bestNonErSands &&
      erConstraints.length > 0 &&
      best.erGap < -0.35
    ) {
      const altMains: KqmMains = { ...bestMains, sands: bestNonErSands }
      const alt = evalWithMains(sets, altMains)
      if (betterScore(alt.score, best.score)) {
        best = alt
        bestMains = altMains
      }
    }
    if (best.crCapped && bestMains.circlet === 'critRate_' && hasCdCirclet) {
      const alt = evalWithMains(sets, { ...bestMains, circlet: 'critDMG_' })
      if (betterScore(alt.score, best.score)) best = alt
    }
    scores.set(key, best.score)
    return best.score
  }
}

/**
 * 4-piece sets, and 2+2 of the best 2-piece bonuses: sets with the same bonus are one class
 * (named by the best-known set), paired with another class or with a second set of its own (two
 * 2-piece ATK sets stack: Gladiator's Finale + Shimenawa's Reminiscence)
 */
export function setCombos(
  problem: Problem,
  space: MemberSpace,
  current: KqmBuild,
  screen?: (sets: KqmSets) => Score
): KqmSets[] {
  const value = screen ?? createProblemScreener(problem, current, space.mains)
  const classes = twoPieceClasses(
    space.two,
    (k) => value({ [k]: 2 }),
    value({}),
    pref
  )
  const worth = createSetScreener(
    problem,
    current,
    space.mains
  )(classes.map(({ sets: [k] }) => ({ [k]: 2 })))
  const kept = classes
    .map((own, i) => ({ ...own, score: worth[i] }))
    .sort((a, b) => compareScores(a.score, b.score))
    .slice(0, TWO_PIECE_CLASSES)
  return [
    ...space.four.map((k) => ({ [k]: 4 }) as KqmSets),
    ...kept.flatMap((a, i) => [
      // (a bonus worth nothing to the member is not doubled)
      ...(a.sets.length > 1 && a.gains
        ? [{ [a.sets[0]]: 2, [a.sets[1]]: 2 } as KqmSets]
        : []),
      ...kept
        .slice(i + 1)
        .map((b) => ({ [a.sets[0]]: 2, [b.sets[0]]: 2 }) as KqmSets),
    ]),
  ]
}
