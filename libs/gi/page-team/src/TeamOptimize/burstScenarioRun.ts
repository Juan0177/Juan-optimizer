import type {
  BurstEvery,
  BurstPlan,
  RotationScore,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  burstWorth,
  nextBurstPlan,
  singleKeys,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { playedBurstsOf } from './burstSettings'
import type {
  ErShort,
  FindBuilds,
  FoundRun,
  RotationSearchBase,
  RotationSearchSource,
} from './rotationSearchSource'
import type { RunFailure } from './runFailure'
import { runFailureOf } from './runFailure'

/** A rotation's Burst plan with builds of its own, or why it has none */
export type PlanBuilds = {
  /** What it needs of each member's Energy Recharge with them (%) */
  er?: Partial<Record<CharacterKey, number>>
  /** The members no builds have what they need for */
  short?: ErShort
} & (
  | {
      /** Its DPS and length as the tab shows them once it is used */
      shown: { dps: number; time: number }
      /** The builds themselves */
      result: RotationSearchBase['result']
      /** …to play other plans with */
      source: RotationSearchSource
      /** How often each member's Burst is used in it (absent: every rotation) */
      every: BurstEvery
      /** The run that found them; none: they are the tab's already */
      run?: FoundRun
      failure?: undefined
    }
  | { failure: RunFailure; shown?: undefined }
)

/** Builds that have the Energy Recharge their plan needs */
export type ReadyBuilds = Extract<PlanBuilds, { every: BurstEvery }>
export const isReady = (
  builds: PlanBuilds | undefined
): builds is ReadyBuilds => !!builds?.shown && !builds.short

/** Combinations a comparison finds builds for unasked, at most… */
export const MOST_COMBINATIONS = 8
/** …while they are expected this close to the best, a share of its DPS */
export const NEAR_BEST = 0.02
/** Combinations made and played at once, the page painting between them */
const AT_ONCE = 12

type Scores = readonly (RotationScore | undefined)[]

/** Builds plans are played with, and the plan they were found for */
export interface PlayedWith {
  plan: BurstPlan
  source: RotationSearchSource
}

export interface BurstComparison {
  /**
   * The rotation as it is first, then its plans; read again at each step, as what is found and what
   * the player picks change them
   */
  plans: () => readonly BurstPlan[]
  /**
   * The changes of several members at once (`of`: of all of these), one at a time. The same as long
   * as `plans` are.
   */
  combinations: (of?: readonly CharacterKey[]) => Iterable<BurstPlan>
  /** The builds a plan has */
  built: (plan: BurstPlan) => PlanBuilds | undefined
  keep: (plan: BurstPlan, builds: PlanBuilds) => void
  /** A plan's builds, as the tab's own run finds them once it is used */
  find: (
    plan: BurstPlan,
    options: Parameters<FindBuilds>[1]
  ) => ReturnType<FindBuilds>
  /** Plays plans with builds that are there, several at once */
  play: (plans: readonly BurstPlan[], builds: PlayedWith) => Promise<Scores>
  /** Before the first plans are played: decides what is played in Bursts' places */
  settle?: (
    play: (plans: readonly BurstPlan[]) => Promise<Scores>
  ) => Promise<void>
  /** The plans the player asked for, the first one first */
  asked?: () => readonly BurstPlan[]
  /** No others get builds */
  onlyAsked?: () => boolean
  most?: number
  near?: number
  /** Plans builds are found for at once, from when the first ones are there */
  atOnce?: number
  /** Too few cores or too little memory to play plans while builds are found */
  takesTurns?: boolean
  /** Lets the page paint and take input */
  pause: () => Promise<void>
  isCancelled: () => boolean
  /** The plans builds are being found for (none: plans are played, or it ended) */
  onNow?: (plans: readonly BurstPlan[]) => void
  /** What plans need and do with these builds, by their keys */
  onPlayed?: (
    scores: ReadonlyMap<string, RotationScore | undefined>,
    builds: PlayedWith
  ) => void
  /**
   * Gives what is to be called when something else is asked for, or it is cancelled: builds no
   * longer wanted stop at once, and those asked for begin where a run is free
   */
  onStart?: (askedAgain: () => void) => void
}

/** What `find` found, as a comparison keeps it */
export async function planBuilds(
  find: () => ReturnType<FindBuilds>
): Promise<PlanBuilds | undefined> {
  let found: Awaited<ReturnType<FindBuilds>>
  try {
    found = await find()
  } catch (error) {
    // (one plan that fails is no reason to give up the others)
    console.error(error)
    return { failure: runFailureOf(error) }
  }
  if (!found) return undefined
  const short = 'short' in found ? found.short : undefined
  const builds = 'next' in found ? found : 'nearest' in found && found.nearest
  if (!builds)
    return {
      failure: (found as { failure: RunFailure }).failure,
      ...(short && { short }),
    }
  const { run, next, er } = builds
  return {
    er,
    ...(short && { short }),
    shown: next.shown,
    every: playedBurstsOf(run.tab, run.teamOpt),
    result: run.result,
    source: next,
    run,
  }
}

/** The combinations there are now, as far as they have been played */
interface Combined {
  of: Iterable<BurstPlan>
  plans: BurstPlan[]
  /** Until all of them are */
  playing?: Promise<void>
}

/** A plan builds are being found for */
interface Going {
  plan: BurstPlan
  /** Once they are kept */
  done: Promise<void>
  abort?: () => void
}

/**
 * Finds builds for a rotation's Burst plans: the rotation as it is, each change of one member's
 * Burst, and the combinations that may be the best (`nextBurstPlan`), told by plays with the first
 * builds there are. True once no other may be the best; false: cancelled.
 */
export async function compareBursts({
  plans,
  combinations,
  built,
  keep,
  find,
  play,
  settle,
  asked = () => [],
  onlyAsked = () => false,
  most = MOST_COMBINATIONS,
  near = NEAR_BEST,
  atOnce = 1,
  takesTurns = false,
  pause,
  isCancelled,
  onNow,
  onPlayed,
  onStart,
}: BurstComparison): Promise<boolean> {
  let builds: PlayedWith | undefined
  const scores = new Map<string, RotationScore | undefined>()
  let worth: ((score: RotationScore) => number) | undefined
  let combined: Combined | undefined
  /** Combinations that got builds unasked */
  let tried = 0
  const going = new Map<string, Going>()
  /** One that was wanted ended without builds: it was cancelled */
  let gaveUp = false
  /** Looks again what is asked for */
  let wake = () => {}

  /** The builds plans are played with: the rotation's own; where it has none, the first there are */
  const firstBuilds = (): PlayedWith | undefined => {
    if (!built(plans()[0])) return undefined
    for (const plan of [...plans(), ...asked()]) {
      const own = built(plan)
      if (isReady(own)) return { plan, source: own.source }
    }
    return undefined
  }
  const playWith = async (own: PlayedWith, some: readonly BurstPlan[]) => {
    const open = some.filter(({ key }) => !scores.has(key))
    if (!open.length || isCancelled()) return
    const played = await play(open, own)
    if (isCancelled()) return
    open.forEach(({ key }, i) => scores.set(key, played[i]))
    onPlayed?.(new Map(scores), own)
  }
  const worthWith = async ({ plan, source }: PlayedWith) => {
    // (what Energy Recharge costs tells KQM plans apart better, Team optimize's no better)
    const isPriced = source.tab === 'kqm'
    const prices = isPriced ? await source.prices(pause).catch(() => ({})) : {}
    const base = scores.get(plan.key)
    return base
      ? burstWorth(base, isPriced ? { prices, funded: source.funded } : {})
      : ({ dps }: RotationScore) => dps
  }
  const playCombined = async (own: PlayedWith, all: Combined) => {
    const isOld = () => isCancelled() || combined !== all
    let some: BurstPlan[] = []
    const flush = async () => {
      await playWith(own, some)
      if (!isOld()) all.plans.push(...some)
      some = []
      await pause()
    }
    for (const plan of all.of) {
      if (isOld()) return
      some.push(plan)
      if (some.length >= AT_ONCE) await flush()
    }
    if (some.length) await flush()
  }

  const nextPlan = () => {
    const short = Object.keys(built(plans()[0])?.short ?? {}) as CharacterKey[]
    const own = asked()
    const all = new Map<string, BurstPlan>()
    for (const plan of [
      ...plans(),
      // (once all of them are played: how fast that goes makes no difference)
      ...(builds
        ? (!combined?.playing && combined?.plans) || []
        : short.length > 1
          ? combinations(short)
          : []),
      ...own,
    ])
      all.set(plan.key, plan)
    const dps = new Map<string, number | null>()
    const worths = new Map<string, number>()
    for (const [key, plan] of all) {
      const has = built(plan)
      if (has) dps.set(key, isReady(has) ? has.shown.dps : null)
      const score = scores.get(key)
      if (score && worth) worths.set(key, worth(score))
    }
    return nextBurstPlan(
      [...all.values()],
      { dps, worth: worths, anchor: builds?.plan.key },
      {
        short,
        asked: own.map(({ key }) => key),
        onlyAsked: onlyAsked(),
        more: most - tried,
        near,
        ...(atOnce > 1 && { going: new Set(going.keys()) }),
      }
    )
  }
  const isAsked = ({ key }: BurstPlan) => asked().some((p) => p.key === key)
  const isWanted = (plan: BurstPlan) =>
    !isCancelled() && (!onlyAsked() || isAsked(plan))
  const start = (plan: BurstPlan) => {
    // (with those of the rotation as it is still to find, nothing else goes on)
    const isAlone = !combined?.playing && (atOnce === 1 || !builds)
    const own: Going = { plan, done: Promise.resolve() }
    going.set(plan.key, own)
    onNow?.(plansGoing())
    if (!isAsked(plan) && singleKeys(plan).length > 1) tried++
    own.done = planBuilds(() =>
      find(plan, {
        isCancelled: () => !isWanted(plan),
        isAlone,
        onAbort: (abort) => {
          own.abort = abort
        },
        from: builds?.source,
      })
    ).then((found) => {
      going.delete(plan.key)
      onNow?.(plansGoing())
      if (found) keep(plan, found)
      else if (isWanted(plan)) gaveUp = true
    })
  }
  const plansGoing = () => [...going.values()].map(({ plan }) => plan)

  onStart?.(() => {
    for (const { plan, abort } of going.values()) if (!isWanted(plan)) abort?.()
    wake()
  })
  try {
    while (!isCancelled()) {
      if (!builds) {
        builds = firstBuilds()
        const own = builds
        if (own) await settle?.((some) => play(some, own))
      }
      if (builds) {
        const own = builds
        await playWith(own, plans())
        if (!onlyAsked()) {
          worth ??= await worthWith(own)
          const of = combinations()
          if (combined?.of !== of) {
            const all: Combined = { of, plans: [] }
            combined = all
            all.playing = playCombined(own, all)
              .catch((error) => console.error(error))
              .finally(() => {
                all.playing = undefined
              })
          }
          if (takesTurns) await combined.playing
        }
      }
      if (isCancelled()) return false
      const now = built(plans()[0])
      // (what stops the rotation as it is, other than Energy, stops its plans too)
      if (now?.failure && !now.short) return true
      const next = going.size < (builds ? atOnce : 1) ? nextPlan() : undefined
      const waitsFor = [...going.values()].map(({ done }) => done)
      // (one of the combinations may be the best)
      if (combined?.playing) waitsFor.push(combined.playing)
      if (next) start(next)
      else if (waitsFor.length)
        await Promise.race([
          ...waitsFor,
          new Promise<void>((resolve) => {
            wake = resolve
          }),
        ])
      else return true
      if (gaveUp) return false
    }
    return false
  } finally {
    for (const { abort } of going.values()) abort?.()
    onNow?.([])
  }
}
