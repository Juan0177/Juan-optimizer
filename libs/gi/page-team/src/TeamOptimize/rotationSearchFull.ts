import { releaseKqmBuilders } from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  FightScore,
  RotationCandidate,
  RotationEditKinds,
  RotationScore,
  RotationSearchProgress,
  RotationSearchResult,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  candidateRank,
  energyFits,
  erCaps,
  erCostOf,
  handSetCadence,
  heldWeapons,
  mainMember,
  plansFirst,
  rotationGuard,
  rotationSearchPlayer,
  samePlay,
  searchOpeners,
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
/** The rotations a pass's search climbs from each round (`searchRotations`' `keep`) */
const FULL_KEEP = 8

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

/**
 * An opener found for a rotation (`text`): its estimate's gain over the one written, and whether
 * it is counted as the first rotation (`openerPlan`)
 */
export interface FoundOpener {
  text: string
  opener: string
  gain: number
  counted: boolean
  /** Counted where the one written is a setup: using it turns the opener counted */
  turnsCounted?: boolean
}

/** An opener search that kept the one written: the openers it played, and whether it is counted */
export interface KeptOpener {
  counted: boolean
  played: number
}

/** The most a full search's pass searches its best rotation's opener for (ms) */
const OPENER_MS = 60_000

/** Where a full search is */
export interface FullSearchStage {
  /** Its search with the builds of the best so far (1: the tab's run's) */
  pass: number
  phase: 'prices' | 'starts' | 'search' | 'opener' | 'builds'
  /** Of the builds being found */
  done?: number
  total?: number
}

/**
 * A full rotation search. Each pass searches from the rotation it measures from
 * (`searchRotations`), with the written rotation's steps in every other order and the team's
 * templates (`templateSeeds`) as further starts on the first pass, and the rotations with builds
 * of their own after: its first round climbs from the best of each plan, the next ones from the
 * best few, until no change to them is better and a round from more of them finds nothing either.
 * The best few of different plans then get builds of their own (the tab's,
 * `RotationSearchSource.confirm`), and the best of them with its builds is searched again, until it
 * stays the best. Rotations are ranked by their DPS with their own builds (`confirmed`), against
 * `source`'s for the written one.
 */
export async function fullRotationSearch({
  database,
  names,
  source,
  seed,
  kinds,
  fight,
  openers,
  deadline,
  pause,
  isCancelled,
  onStage,
  onProgress,
  onConfirmed,
  onThreads,
  onAbort,
  onOpenerTrying,
}: {
  database: ArtCharDatabase
  names: RotationMember[]
  /** The builds of the tab's run for the written rotation */
  source: RotationSearchSource
  seed: string
  kinds: RotationEditKinds
  /** The fight against the tab's enemy: rotations ranked by their clear time (`fightObjective`) */
  fight?: (score: RotationScore) => FightScore | undefined
  /** Its best rotation's opener is searched for too, played so (`openerPlan`, `searchOpeners`) */
  openers?: { counted: boolean; fromLoop: boolean }
  deadline: number
  pause?: () => Promise<void>
  isCancelled: () => boolean
  onStage?: (stage: FullSearchStage) => void
  onProgress?: (progress: RotationSearchProgress) => void
  onConfirmed?: (dps: Record<string, number | null>) => void
  onThreads?: (threads: number) => void
  onAbort?: (abort: (() => void) | undefined) => void
  /** Each opener its opener search plays, shown while it searches */
  onOpenerTrying?: (opener: string, score?: RotationScore) => void
}): Promise<
  RotationSearchResult & {
    /** Each rotation's DPS with its own builds (null: none found) */
    confirmed: Record<string, number | null>
    /** What the last pass's estimates are against (`best` without builds of their own) */
    from: RotationCandidate
    /** The opener found for the last pass's best rotation, when better than the one written */
    opener?: FoundOpener
    /** The opener searched for the last pass's best rotation when none beat the one written */
    openerKept?: KeptOpener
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
  let opener: FoundOpener | undefined
  let openerKept: KeptOpener | undefined
  let played = 0
  let rounds = 0
  let ended: RotationSearchResult['ended'] = 'converged'
  for (let pass = 1; pass <= PASSES; pass++) {
    onStage?.({ pass, phase: 'prices' })
    const prices = await base
      .prices(pause ?? (async () => undefined))
      .catch(() => ({}))
    const erCost = erCostOf(prices)
    const caps = erCaps(prices)
    const funded = base.funded
    if (isCancelled()) {
      ended = 'cancelled'
      break
    }
    // (the KQM builders of the builds just found are kept a while for the inspector: ended first,
    // or they and the search's workers hold the game data in one tab at once, more than it has)
    releaseKqmBuilders()
    const player = rotationSearchPlayer(
      database,
      fight ? { ...base.setup, fight: true } : base.setup
    )
    onThreads?.(player.threads())
    let search: RotationSearchResult | undefined
    try {
      // (what the pass measures from: the rotation it starts from, with its builds)
      onStage?.({ pass, phase: 'starts' })
      const [reference] = await player.score([from], undefined, stopSearch)
      if (!reference) {
        ended = isCancelled() ? 'cancelled' : 'time'
        break
      }
      played++
      const refCost = erCost(reference, reference)
      const worth = (s: RotationScore) => fight?.(s)?.dps ?? s.dps
      const estimate = (s: RotationScore) =>
        worth(s) + refCost - erCost(s, reference)
      let refRobust: number | undefined
      // (what its own plays at the jitter offsets warn of: a rotation's may too, not fragile then)
      const jitterWarnings = new Set<string>()
      if (!stopSearch()) {
        const [offsets] = await player.verify([from], stopSearch)
        if (offsets) {
          const valid = offsets.filter(
            (s): s is RotationScore => !!s && s.dps > 0
          )
          for (const s of valid)
            for (const w of s.warnings) jitterWarnings.add(w)
          const all = [reference, ...valid]
          refRobust = all.reduce((sum, s) => sum + estimate(s), 0) / all.length
        }
      }
      const passFrom: RotationCandidate = {
        text: from,
        ...reference,
        estimate: worth(reference),
        ...(refRobust !== undefined ? { robustEstimate: refRobust } : {}),
      }
      lastFrom = passFrom
      if (pass === 1) yours = passFrom
      // (every other order of its steps and the templates on the first pass; the others with
      // their own builds after)
      const starts = [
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
      // (what it shows as it goes: the pass's best so far against the rotation it measures from,
      // and those with builds of their own)
      let lastTop: RotationCandidate[] | undefined
      let shown: RotationCandidate[] = []
      const progress = (p: RotationSearchProgress) => {
        if (p.top !== lastTop) {
          lastTop = p.top
          const merged = distinct(p.top)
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
      onStage?.({ pass, phase: 'search' })
      search = await searchRotations({
        seed: from,
        starts,
        plan: seed,
        reference: { ...passFrom, jitterWarnings: [...jitterWarnings] },
        members: names,
        score: player.score,
        verify: player.verify,
        deadline: searchDeadline,
        maxRounds: 40,
        keep: FULL_KEEP,
        widen: 24,
        funded,
        caps,
        erCost,
        objective: fight && ((s) => fight(s)?.dps),
        prices,
        kinds,
        fixedCadence: handSetCadence(base.setup),
        weapons: heldWeapons(base.setup),
        constellations: base.setup.constellations,
        isCancelled,
        onProgress: progress,
      })
      played += search.played
      rounds += search.rounds
      if (search.ended === 'cancelled' || search.ended === 'time')
        ended = search.ended
      const [top] = distinct(search.best)
      if (openers && top && !stopSearch()) {
        onStage?.({ pass, phase: 'opener' })
        const opened = await searchOpeners({
          text: top.text,
          opener: base.setup.opener,
          ...openers,
          members: names,
          score: player.score,
          estimate: (s) => worth(s) - erCost(s, reference),
          fits: energyFits(reference, 20, funded, caps),
          kinds,
          constellations: base.setup.constellations,
          deadline: Math.min(searchDeadline, Date.now() + OPENER_MS),
          isCancelled,
          onTrying: onOpenerTrying,
        }).catch(() => undefined)
        if (opened) played += opened.played
        opener =
          opened && opened.gain > 1e-4
            ? {
                text: top.text,
                opener: opened.best,
                gain: opened.gain,
                counted: opened.bestCounted,
                turnsCounted: opened.bestCounted && !openers.counted,
              }
            : undefined
        openerKept =
          opened && !opener
            ? { counted: openers.counted, played: opened.played }
            : undefined
      }
    } finally {
      player.release()
      onThreads?.(0)
    }
    last = distinct(search?.best ?? [])
    for (const c of last) found.set(c.text, c)
    // (a search out of its own time still has the confirmation reserve for its best)
    if (stop() || ended === 'cancelled') {
      ended = isCancelled() ? 'cancelled' : 'time'
      break
    }
    // (the best few that beat the pass's start and have no builds of their own yet)
    const refBase = lastFrom!
    const best = plansFirst(
      last.filter(
        (c) =>
          c.text !== written &&
          !(c.text in confirmed) &&
          c.estimate > refBase.estimate * (1 + 1e-4) &&
          candidateRank(c) > candidateRank(refBase) * (1 + 1e-4)
      ),
      CONFIRMED,
      names
    )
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
    ...(opener && { opener }),
    ...(openerKept && { openerKept }),
  }
}
