import { releaseKqmBuilders } from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  RotationCandidate,
  RotationEditKinds,
  RotationScore,
  RotationSearchProgress,
  RotationSearchResult,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  candidateRank,
  energyFits,
  erCostOf,
  mainMember,
  rotationGuard,
  rotationSearchPlayer,
  samePlay,
  searchRotations,
  stepOrders,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import {
  rotationWords,
  supportPart,
  swapRotationMembers,
  templatesForTeam,
  wordsRotationText,
} from '@genshin-optimizer/engine/sim'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { RotationSearchSource } from './rotationSearchSource'
import { templateText } from './rotationText'

/** The best rotations of a search that get builds of their own */
export const CONFIRMED = 3
/** Searches with the best rotation's own builds, at most */
const PASSES = 3
/** Starts besides the written rotation a pass climbs from (the best of the others it plays) */
const MORE_STARTS = 5

/**
 * The team's templates for its main DPS (`mainMember` of `seed`) as rotations for it: those of the
 * same team, then those whose other members are swapped for the team's (each playing its usual
 * support part, `supportPart`), at most `most`
 */
export function templateSeeds(
  seed: string,
  names: readonly RotationMember[],
  most = 4
): string[] {
  const keys = names.map((n) => n.characterKey)
  const main = mainMember(rotationWords(seed, names))
  const out: string[] = []
  for (const t of templatesForTeam(keys)) {
    if (out.length >= most) break
    if (t.characterKey !== main) continue
    const missing = t.members.filter((m) => !keys.includes(m))
    const free = keys.filter((k) => !t.members.includes(k))
    if (missing.length !== free.length) continue
    const text = missing.length
      ? swapRotationMembers(
          t.text,
          t.members.map((characterKey) => ({
            characterKey,
            name: characterKey,
          })),
          missing.map((from, i) => ({
            from,
            name: free[i],
            part: supportPart(free[i]),
          }))
        )
      : t.text
    const own = templateText(text, [...names])
    if (!out.includes(own)) out.push(own)
  }
  return out
}

/**
 * Rotations best first, one of those that play the same (from different starts: the shortest
 * written)
 */
const distinct = (list: readonly RotationCandidate[]) => {
  const out: RotationCandidate[] = []
  for (const c of [...list].sort(
    (a, b) =>
      candidateRank(b) - candidateRank(a) || a.text.length - b.text.length
  ))
    if (!out.some((o) => samePlay(o, c))) out.push(c)
  return out
}

/** Where a full search is */
export interface FullSearchStage {
  /** Its search with the builds of the best so far (1: the tab's run's) */
  pass: number
  phase: 'prices' | 'starts' | 'search' | 'builds'
  /** Of the starts climbed from, or of the builds being found */
  done?: number
  total?: number
}

/**
 * A full rotation search. Each pass plays the written rotation's steps in every other order and
 * the team's templates (`templateSeeds`), and climbs from the written rotation and the best of
 * those, each on its own (a start a change makes worse at first still gets its own climb), until
 * no change to the best is better and a round from more of them finds nothing either. The best few
 * of all then get builds of their own (the tab's, `RotationSearchSource.confirm`), and the best of
 * them with its builds is searched again (from it and the others with builds), until it stays the
 * best. Rotations are ranked by their DPS with their own builds (`confirmed`), against `source`'s
 * for the written one.
 */
export async function fullRotationSearch({
  database,
  names,
  source,
  seed,
  kinds,
  deadline,
  pause,
  isCancelled,
  onStage,
  onProgress,
  onConfirmed,
  onThreads,
  onAbort,
}: {
  database: ArtCharDatabase
  names: RotationMember[]
  /** The builds of the tab's run for the written rotation */
  source: RotationSearchSource
  seed: string
  kinds: RotationEditKinds
  deadline: number
  pause?: () => Promise<void>
  isCancelled: () => boolean
  onStage?: (stage: FullSearchStage) => void
  onProgress?: (progress: RotationSearchProgress) => void
  onConfirmed?: (dps: Record<string, number | null>) => void
  onThreads?: (threads: number) => void
  onAbort?: (abort: (() => void) | undefined) => void
}): Promise<
  RotationSearchResult & {
    /** Each rotation's DPS with its own builds (null: none found) */
    confirmed: Record<string, number | null>
    /** What the last pass's estimates are against (`best` without builds of their own) */
    from: RotationCandidate
  }
> {
  const runDps = source.dps
  const plan = rotationWords(seed, names)
  const written = wordsRotationText(plan)
  const guard = rotationGuard(plan)
  const confirmed: Record<string, number | null> = {}
  const runs = new Map<string, RotationSearchSource>()
  const found = new Map<string, RotationCandidate>()
  const stop = () => isCancelled() || Date.now() > deadline
  const totalBudget = Math.max(0, deadline - Date.now())
  // Keep a small confirmation reserve so a pass that runs up to the time limit can still confirm
  // its best candidates before the hard deadline.
  const searchDeadline =
    totalBudget > 15_000
      ? deadline - Math.min(120_000, Math.round(totalBudget * 0.15))
      : deadline
  const stopSearch = () => isCancelled() || Date.now() > searchDeadline
  let base = source
  let from = written
  let yours: RotationCandidate | undefined
  let last: RotationCandidate[] = []
  /** What the last pass's estimates are against: the rotation it searched from, with its builds */
  let lastFrom: RotationCandidate | undefined
  let played = 0
  let rounds = 0
  let ended: RotationSearchResult['ended'] = 'converged'
  for (let pass = 1; pass <= PASSES; pass++) {
    onStage?.({ pass, phase: 'prices' })
    const prices = await base
      .prices(pause ?? (async () => undefined))
      .catch(() => ({}))
    const erCost = erCostOf(prices)
    const funded = base.funded
    if (isCancelled()) {
      ended = 'cancelled'
      break
    }
    // (the KQM builders of the builds just found are kept a while for the inspector: ended first,
    // or they and the search's workers hold the game data in one tab at once, more than it has)
    releaseKqmBuilders()
    const player = rotationSearchPlayer(database, base.setup)
    onThreads?.(player.threads())
    const pool = new Map<string, RotationCandidate>()
    try {
      // (what the pass measures from: the rotation it starts from, with its builds)
      onStage?.({ pass, phase: 'starts' })
      const [reference] = await player.score([from], undefined, stopSearch)
      if (!reference) {
        ended = isCancelled() ? 'cancelled' : 'time'
        break
      }
      const refCost = erCost(reference, reference)
      const estimate = (s: RotationScore) =>
        s.dps + refCost - erCost(s, reference)
      let refRobust: number | undefined
      if (!stopSearch()) {
        const [offsets] = await player.verify([from], stopSearch)
        if (offsets) {
          const valid = offsets.filter(
            (s): s is RotationScore => !!s && s.dps > 0
          )
          const all = [reference, ...valid]
          refRobust = all.reduce((sum, s) => sum + estimate(s), 0) / all.length
        }
      }
      lastFrom = {
        text: from,
        ...reference,
        estimate: reference.dps,
        ...(refRobust !== undefined ? { robustEstimate: refRobust } : {}),
      }
      if (pass === 1) yours = lastFrom
      const fits = energyFits(reference, 20, funded)
      // (every other order of its steps and the templates on the first pass; the others with
      // their own builds after)
      const others = [
        ...new Set(
          pass === 1
            ? [
                ...stepOrders(rotationWords(from, names))
                  .filter(guard)
                  .map(wordsRotationText),
                ...templateSeeds(seed, names),
              ]
            : Object.keys(confirmed).filter((t) => confirmed[t] !== null)
        ),
      ].filter((t) => t !== from)
      const scores = others.length
        ? await player.score(others, undefined, stopSearch)
        : []
      played += 1 + scores.filter(Boolean).length
      const starts = [
        from,
        ...others
          .flatMap((text, i) => {
            const s = scores[i]
            return s && s.dps > 0 && fits(s)
              ? [{ text, worth: estimate(s) }]
              : []
          })
          .sort((a, b) => b.worth - a.worth)
          .slice(0, MORE_STARTS)
          .map((c) => c.text),
      ]
      // (what it shows as it goes: the pass's best so far over all its starts, against the
      // rotation it measures from, and those with builds of their own, not one start's alone)
      const passFrom = lastFrom!
      let lastTop: RotationCandidate[] | undefined
      let shown: RotationCandidate[] = []
      const progress = (p: RotationSearchProgress) => {
        if (p.top !== lastTop) {
          lastTop = p.top
          const merged = distinct([...pool.values(), ...p.top])
          shown = [
            ...[...found.values()].filter(
              (c) =>
                c.text in confirmed && !merged.some((m) => m.text === c.text)
            ),
            ...merged,
          ]
        }
        onProgress?.({
          ...p,
          seed: passFrom,
          best: shown[0] ?? p.best,
          top: shown,
        })
      }
      for (const [i, start] of starts.entries()) {
        if (stopSearch()) {
          ended = isCancelled() ? 'cancelled' : 'time'
          break
        }
        onStage?.({ pass, phase: 'search', done: i, total: starts.length })
        const search = await searchRotations({
          seed: start,
          plan: seed,
          reference: passFrom,
          members: names,
          score: player.score,
          verify: player.verify,
          deadline: searchDeadline,
          maxRounds: 40,
          keep: 6,
          widen: 24,
          funded,
          erCost,
          kinds,
          constellations: base.setup.constellations,
          isCancelled,
          onProgress: progress,
        })
        played += search.played
        rounds += search.rounds
        for (const c of search.best) {
          const had = pool.get(c.text)
          if (!had || candidateRank(had) < candidateRank(c)) pool.set(c.text, c)
        }
        if (search.ended === 'cancelled') {
          ended = 'cancelled'
          break
        }
        if (search.ended === 'time') {
          ended = 'time'
          break
        }
      }
    } finally {
      player.release()
      onThreads?.(0)
    }
    last = distinct([...pool.values()])
    for (const c of last) found.set(c.text, c)
    if (stop()) {
      ended = isCancelled() ? 'cancelled' : 'time'
      break
    }
    // (the best few that beat the pass's start and have no builds of their own yet)
    const refBase = lastFrom!
    const best = last
      .filter(
        (c) =>
          c.text !== written &&
          !(c.text in confirmed) &&
          c.estimate > refBase.estimate * (1 + 1e-4) &&
          candidateRank(c) > candidateRank(refBase) * (1 + 1e-4)
      )
      .slice(0, CONFIRMED)
    let activeAbort: (() => void) | undefined
    let confirmTimedOut = false
    const confirmStop = () => confirmTimedOut || stop()
    const timer =
      best.length > 0
        ? setTimeout(
            () => {
              confirmTimedOut = true
              activeAbort?.()
            },
            Math.max(0, deadline - Date.now())
          )
        : undefined
    try {
      for (const [i, c] of best.entries()) {
        if (confirmStop()) {
          ended = isCancelled() ? 'cancelled' : 'time'
          break
        }
        onStage?.({ pass, phase: 'builds', done: i, total: best.length })
        const run = await base
          .confirm(c.text, confirmStop, (abort) => {
            activeAbort = abort
            onAbort?.(abort)
          })
          .catch(() => undefined)
        activeAbort = undefined
        onAbort?.(undefined)
        if (confirmStop()) {
          ended = isCancelled() ? 'cancelled' : 'time'
          break
        }
        confirmed[c.text] = run ? run.dps : null
        if (run) runs.set(c.text, run.next)
        onConfirmed?.({ ...confirmed })
      }
    } finally {
      if (timer !== undefined) clearTimeout(timer)
      activeAbort = undefined
      onAbort?.(undefined)
    }
    if (isCancelled()) {
      ended = 'cancelled'
      break
    }
    // (the best with its own builds: searched again with them, unless it is the one just searched
    // from, or none beats the written rotation)
    const [top] = Object.entries(confirmed)
      .flatMap(([text, dps]) => (dps === null ? [] : [{ text, dps }]))
      .sort((a, b) => b.dps - a.dps)
    if (!top || top.dps <= runDps * (1 + 1e-4) || top.text === from) break
    if (ended === 'time' || Date.now() > deadline) {
      ended = 'time'
      break
    }
    from = top.text
    base = runs.get(top.text)!
  }
  if (!yours) throw new Error('The rotation could not be played.')
  // (those with their own builds, then the last pass's best)
  const best = [
    ...[...found.values()].filter((c) => c.text in confirmed),
    ...last.filter((c) => !(c.text in confirmed)),
  ]
  return {
    seed: yours,
    best,
    played,
    rounds,
    ended,
    confirmed,
    from: lastFrom ?? yours,
  }
}
