import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import {
  parseRotation,
  rotationWords,
  wordsRotationText,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationCandidate, RotationScore } from './rotationCandidate'
import { candidateRank, samePlay } from './rotationCandidate'
import type { RotationDiagnostics } from './rotationDiagnostics'
import { rotationDiagnostics } from './rotationDiagnostics'
import {
  diverseBeam,
  rotationPlan,
  simplestFirst,
  withinKinds,
} from './rotationDiversity'
import type { RotationEditKinds } from './rotationEdits'
import {
  allRotationEdits,
  keepsPlayable,
  mainMember,
  rotationEdits,
  rotationGuard,
  rotationVocabulary,
  teamPlunges,
} from './rotationEdits'
import { macroEdits } from './rotationMacroEdits'
import { mesoEdits } from './rotationMesoEdits'
import type { ErPrice } from './rotationSearchEr'
import type { OpenerPlay } from './rotationSearchScore'
import type { RotationVerifier } from './rotationVerify'
import { byRank, topVerifier } from './rotationVerify'

export type { RotationCandidate, RotationScore } from './rotationCandidate'
export { candidateRank, samePlay } from './rotationCandidate'
export type { RotationVerifier } from './rotationVerify'

/** A rotation just played, as a search shows it: its estimate's gain over the search's start */
export interface TriedRotation {
  text: string
  /** Undefined: it didn't play */
  gain?: number
  /** Whether it can be kept (its energy funded, no new warning, the carry kept) */
  kept: boolean
}

/**
 * Plays rotations with the search's builds, several at once; `stop` ends it early (the rotations
 * not played yet are undefined); `opener`: played with them instead of the setup's
 */
export type RotationScorer = (
  texts: string[],
  progress?: (
    played: number,
    part?: { texts: string[]; scores: (RotationScore | undefined)[] }
  ) => void,
  stop?: () => boolean,
  opener?: OpenerPlay
) => Promise<(RotationScore | undefined)[]>

/**
 * Whether a rotation's Energy Recharge needs can be funded: each member's at most the most its
 * builds can reach (`caps`, `erCaps`) or, where that is not known, what its build has (`funded`)
 * or `slack` points over what the rotation the search starts from needs (or over 100%); never less
 * than that rotation needs. The simulation plays every Burst whatever the energy, so without it a
 * search adds Bursts the team cannot fund.
 */
export function energyFits(
  seed: RotationScore,
  slack = 20,
  funded: Partial<Record<CharacterKey, number>> = {},
  caps: Partial<Record<CharacterKey, number>> = {}
) {
  return (score: RotationScore) =>
    Object.entries(score.er).every(([key, need]) => {
      const k = key as CharacterKey
      const seedNeed = seed.er[k] ?? 100
      const cap = caps[k]
      return (
        (need ?? 0) <=
        (cap === undefined
          ? Math.max(funded[k] ?? 0, Math.max(seedNeed, 100) + slack)
          : Math.max(cap, seedNeed))
      )
    })
}

/** The best rotations a search reports and keeps (the parents of a round are fewer, `keep`) */
const KEPT = 30
/**
 * The main DPS keeps its role: at least this share of its field time in the rotation searched
 * from, or `ROLE_DAMAGE` of its share of the damage
 */
const ROLE_FIELD = 0.45
const ROLE_DAMAGE = 0.6

/**
 * Whether a played rotation keeps the main DPS's role in the one searched from (`ROLE_FIELD`,
 * `ROLE_DAMAGE`): a support does not take the field over. Unprofiled plays keep it.
 */
function roleKept(from: RotationScore, carry: CharacterKey | undefined) {
  return (score: RotationScore) => {
    const was = from.profile
    const now = score.profile
    if (!carry || !was || !now) return true
    return (
      (now.field[carry] ?? 0) >= ROLE_FIELD * (was.field[carry] ?? 0) ||
      (now.damage[carry] ?? 0) >= ROLE_DAMAGE * (was.damage[carry] ?? 0)
    )
  }
}

/** Each member's share of a played rotation's field time */
const fieldShares = (score: RotationScore) => {
  const field = score.profile?.field ?? {}
  const total = Object.values(field).reduce((n, s) => n + (s ?? 0), 0)
  return Object.fromEntries(
    Object.entries(field).map(([k, s]) => [k, total > 0 ? (s ?? 0) / total : 0])
  ) as Partial<Record<CharacterKey, number>>
}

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

/**
 * Where a search is: playing the starts and the moves its diagnosis of the seed suggests
 * (`macro`), climbing from the best of each plan (`climb`), or a last round from more of the best
 * (`widen`)
 */
export type RotationSearchStage = 'macro' | 'climb' | 'widen'

export interface RotationSearchProgress {
  round: number
  stage: RotationSearchStage
  /** Rotations played so far */
  played: number
  /** Of this round */
  roundPlayed: number
  roundSize: number
  seed: RotationCandidate
  best: RotationCandidate
  /** The best rotations so far, best first (the seed among them until something beats it) */
  top: RotationCandidate[]
  /** The last rotations played, newest first (at most `RECENT_SHOWN`) */
  recent?: TriedRotation[]
}

/** The rotations just played a search's progress lists */
export const RECENT_SHOWN = 5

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
 * A search from a written rotation. It first plays the rotations to start from (`starts`: other
 * orders, templates) and the moves its diagnosis of the seed suggests (`macroEdits`: Burst
 * cadences, particles funneled, buff order), then climbs: each round plays every rotation one
 * change away from the best few (`rotationEdits`, kept to `rotationGuard`), and the moves for each
 * new one's diagnosis, at most `perPlan` of one plan (`rotationPlan`) among them so the climb
 * keeps other plans in reach (one of each in the first round). It keeps those whose Energy Recharge
 * needs fit (`energyFits`) and that bring no warning the seed does not have, and stops when three
 * rounds in a row find nothing better (and, with `widen`, a round from more of the best does not
 * either), at `deadline` (ms) or after `maxRounds`. Rotations are ranked by their `estimate`: with
 * `erCost`, the Energy Recharge a rotation needs is paid in the damage stats it takes from the
 * builds (one that lowers a need gains what it frees); of those tied, the simplest goes first.
 */
export async function searchRotations({
  seed,
  starts = [],
  members,
  score,
  verify,
  deadline,
  maxRounds = 12,
  keep = 4,
  perPlan = 2,
  erSlack = 20,
  funded,
  caps,
  erCost,
  objective,
  prices,
  kinds = allRotationEdits,
  fixedCadence = [],
  weapons,
  plan,
  widen,
  reference,
  constellations,
  onProgress,
  isCancelled = () => false,
}: {
  seed: string
  /** Other rotations to start from, played in the first round (their own plans) */
  starts?: readonly string[]
  members: readonly RotationMember[]
  score: RotationScorer
  /** Timing-jitter verifier for top candidates (prevents overfitting single-frame cliffs) */
  verify?: RotationVerifier
  deadline: number
  maxRounds?: number
  keep?: number
  /** The most rotations of one plan a round climbs from */
  perPlan?: number
  erSlack?: number
  /** Each member's Energy Recharge with the builds the rotations are played with (%) */
  funded?: Partial<Record<CharacterKey, number>>
  /** The most Energy Recharge each member's builds can reach (%, `erCaps`) */
  caps?: Partial<Record<CharacterKey, number>>
  /** The DPS the builds give up to have the Energy Recharge a rotation needs */
  erCost?: (score: RotationScore, base?: RotationScore) => number
  /**
   * What a played rotation is worth instead of its DPS, in DPS (`fightObjective`'s, its clear time
   * against the tab's enemy); undefined for a play: its DPS
   */
  objective?: (score: RotationScore) => number | undefined
  /** What the builds pay for Energy Recharge (`erCost`'s), for the diagnosis of a rotation */
  prices?: Partial<Record<CharacterKey, ErPrice>>
  /** What it may change (`rotationEdits`) */
  kinds?: RotationEditKinds
  /** Members whose Burst cadence is set by hand: the tab plays theirs whatever is written */
  fixedCadence?: readonly CharacterKey[]
  /** The weapons the members hold: their own actions ("E!" with a Sacrificial weapon) */
  weapons?: Partial<Record<CharacterKey, string>>
  /** The rotation whose plan every rotation keeps to (`rotationGuard`); the seed by default */
  plan?: string
  /** When the best few find nothing better, one more round from this many of the best */
  widen?: number
  /**
   * What estimates and Energy Recharge fits are measured from (several searches from different
   * starts, compared): the seed's play by default. `jitterWarnings`: what its own plays at the
   * jitter offsets warn of, which a rotation's may too without being taken for fragile.
   */
  reference?: RotationScore & {
    text?: string
    robustEstimate?: number
    jitterWarnings?: readonly string[]
  }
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
  const worth = (s: RotationScore) => objective?.(s) ?? s.dps
  const estimate = (s: RotationScore) =>
    erCost ? worth(s) + seedCost - erCost(s, base) : worth(s)
  const start: RotationCandidate = {
    text: seedText,
    ...seedScore,
    estimate: estimate(seedScore),
  }
  const known = new Set([
    ...seedScore.warnings,
    ...(reference?.jitterWarnings ?? []),
  ])
  const stop = () => isCancelled() || Date.now() > deadline
  const keyOf = (text: string) => playedKey(text, members)
  const verified = new Map<string, number>()
  const seedKey = keyOf(seedText)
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
  const verifyTop = topVerifier({
    verify,
    keyOf,
    known,
    verified,
    baselineRank: reference?.robustEstimate ?? candidateRank(start),
    estimate,
    stop,
  })
  const report = (
    progress: Omit<RotationSearchProgress, 'seed' | 'best' | 'top'>,
    top: RotationCandidate[]
  ) => onProgress?.({ ...progress, seed: start, best: top[0], top })
  report(
    { round: 0, stage: 'macro', played: 1, roundPlayed: 1, roundSize: 1 },
    [start]
  )
  const fits = energyFits(base, erSlack, funded, caps)
  const ok = rotationGuard(
    plan === undefined ? seedSteps : rotationWords(plan, members),
    { cadence: kinds.cadence }
  )
  const seedDiagnostics = rotationDiagnostics(seedScore, { funded, prices })
  const carry = seedDiagnostics?.carry ?? mainMember(seedSteps)
  const keepsRole = roleKept(seedScore, carry)
  const vocabulary = rotationVocabulary(seedSteps, constellations, {
    weapons,
    fieldShare: fieldShares(seedScore),
  })
  const plunges = teamPlunges(seedSteps)
  const stepsByText = new Map<string, RotationWordStep[]>([
    [seedText, seedSteps],
  ])
  const stepsOf = (c: RotationCandidate) => {
    let steps = stepsByText.get(c.text)
    if (!steps) {
      steps = rotationWords(c.text, members)
      stepsByText.set(c.text, steps)
    }
    return steps
  }
  const planOf = (c: RotationCandidate) => rotationPlan(stepsOf(c))
  /**
   * The moves a rotation's diagnosis suggests (`macroEdits`) and its compound ones (`mesoEdits`),
   * once a rotation
   */
  const expanded = new Set<string>()
  const movesOf = (c: RotationCandidate, diagnostics?: RotationDiagnostics) => {
    if (expanded.has(c.text)) return []
    expanded.add(c.text)
    const steps = stepsOf(c)
    const diagnosed = diagnostics ?? rotationDiagnostics(c, { funded, prices })
    return [
      ...(diagnosed ? macroEdits(steps, diagnosed, kinds, fixedCadence) : []),
      ...mesoEdits(steps, {
        carry: diagnosed?.carry ?? carry,
        members,
        vocabulary,
        kinds,
        plunges,
      }),
    ].filter((move) => keepsPlayable(steps, move))
  }
  const seen = new Set([seedKey])
  /** Rotations not played yet, each once: `guarded` ones kept to the plan */
  const unseen = async (
    candidates: Iterable<{
      steps: readonly RotationWordStep[]
      guarded: boolean
    }>
  ) => {
    const texts: string[] = []
    let slice = performance.now()
    for (const { steps, guarded } of candidates) {
      if (performance.now() - slice > 8) {
        await yieldToPage()
        slice = performance.now()
      }
      if (guarded && !ok(steps)) continue
      const text = wordsRotationText(steps)
      const key = keyOf(text)
      if (seen.has(key)) continue
      seen.add(key)
      stepsByText.set(text, [...steps])
      texts.push(text)
    }
    return texts
  }
  let pool = [start]
  let played = 1
  let round = 0
  const startEstimate = start.estimate
  let recent: TriedRotation[] = []
  /**
   * One round: its rotations played, those that fit merged into the pool (of those that play the
   * same, the shortest written) and the best checked; whether it stopped short, and whether its
   * best is better than before
   */
  const playRound = async (stage: RotationSearchStage, texts: string[]) => {
    const bestBefore = candidateRank(pool[0])
    const top = pool.slice(0, KEPT)
    /** What the round has found so far that may be kept, shown before its end checks them */
    const live: RotationCandidate[] = []
    const liveTop = () => {
      const merged: RotationCandidate[] = []
      for (const c of [...top, ...live].sort(byRank))
        if (!merged.some((m) => samePlay(m, c))) merged.push(c)
      return merged.slice(0, KEPT)
    }
    const progress = (
      roundPlayed: number,
      part?: { texts: string[]; scores: (RotationScore | undefined)[] }
    ) => {
      if (part) {
        const tried = part.texts.map((text, i): TriedRotation => {
          const s = part.scores[i]
          const ok = !!s && s.dps > 0
          const kept =
            ok &&
            fits(s) &&
            keepsRole(s) &&
            s.warnings.every((w) => known.has(w))
          if (kept) live.push({ text, ...s, estimate: estimate(s) })
          return {
            text,
            gain: ok ? estimate(s) / startEstimate - 1 : undefined,
            kept,
          }
        })
        recent = [...tried.reverse(), ...recent].slice(0, RECENT_SHOWN)
      }
      report(
        {
          round,
          stage,
          played: played + roundPlayed,
          roundPlayed,
          roundSize: texts.length,
          recent,
        },
        live.length ? liveTop() : top
      )
    }
    progress(0)
    const scores = await score(texts, progress, stop)
    const found: RotationCandidate[] = []
    scores.forEach((s, i) => {
      if (!s) return
      played++
      if (
        s.dps > 0 &&
        fits(s) &&
        keepsRole(s) &&
        s.warnings.every((w) => known.has(w))
      )
        found.push({ text: texts[i], ...s, estimate: estimate(s) })
    })
    const merged: RotationCandidate[] = []
    for (const c of [...pool, ...found].sort(byRank))
      if (!merged.some((m) => samePlay(m, c))) merged.push(c)
    await verifyTop(merged, Math.max(keep, 6))
    pool = merged.slice(0, Math.max(KEPT, widen ?? 0))
    report(
      {
        round,
        stage,
        played,
        roundPlayed: texts.length,
        roundSize: texts.length,
      },
      pool.slice(0, KEPT)
    )
    return {
      // (out of time or cancelled: a rotation that fails to play scores nothing too, and is only
      // left out)
      stopped: scores.some((s) => !s) && stop(),
      better: candidateRank(pool[0]) > bestBefore * (1 + 1e-4),
    }
  }
  const endedNow = () => (isCancelled() ? 'cancelled' : 'time')
  let ended: RotationSearchResult['ended'] = 'rounds'
  const firstTexts = await unseen([
    // (a start is a move too: only one within what the search may change)
    ...starts.flatMap((text) => {
      const steps = rotationWords(text, members)
      return withinKinds(seedSteps, steps, kinds)
        ? [{ steps, guarded: false }]
        : []
    }),
    ...movesOf(start, seedDiagnostics).map((steps) => ({
      steps,
      guarded: true,
    })),
  ])
  if (stop()) ended = endedNow()
  else if (firstTexts.length) {
    round++
    if ((await playRound('macro', firstTexts)).stopped) ended = endedNow()
  }
  let climbs = 0
  let stale = 0
  let width = keep
  while (ended === 'rounds' && climbs < maxRounds) {
    if (stop()) {
      ended = endedNow()
      break
    }
    round++
    climbs++
    const parents = diverseBeam(pool, width, climbs === 1 ? 1 : perPlan, planOf)
    const texts = await unseen(
      parents.flatMap((parent) => [
        ...rotationEdits(stepsOf(parent), vocabulary, kinds).map((steps) => ({
          steps,
          guarded: true,
        })),
        ...movesOf(parent).map((steps) => ({ steps, guarded: true })),
      ])
    )
    if (!texts.length) {
      if (widen && width < widen) {
        width = widen
        continue
      }
      ended = 'converged'
      break
    }
    const { stopped, better } = await playRound(
      width === keep ? 'climb' : 'widen',
      texts
    )
    if (stopped) {
      ended = endedNow()
      break
    }
    if (better) {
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
  return {
    seed: start,
    best: simplestFirst(pool, stepsOf),
    played,
    rounds: round,
    ended,
  }
}
