import { isOutOfMemory } from '@genshin-optimizer/common/util'
import type {
  BurstPaces,
  ClimbThread,
  ErPrice,
  FightScore,
  FightStart,
  OpenerPlay,
  PlayedAtSwaps,
  RotationCandidate,
  RotationEditKinds,
  RotationScore,
  RotationSearchPlayer,
  RotationSearchPool,
  RotationSearchResult,
  RotationSearchSetup,
  TriedRotation,
  WrittenRotation,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  automaticOpener,
  burstModeOf,
  erCostOf,
  fromItsSetup,
  handSetCadence,
  heldWeapons,
  isSetUpApart,
  keepRule,
  keepsPaces,
  likelyRotations,
  loopKey,
  loopSeconds,
  mainMember,
  plainOpener,
  planKey,
  playedAtSwaps,
  playedInTime,
  samePlay,
  searchFirstRotation,
  searchRotations,
  setupsFor,
  shapesFirst,
  wholeLoopKey,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { searchReach } from './rotationSearchReach'
import type {
  BuildsWay,
  ErShort,
  FindBuilds,
  FoundBuilds,
  FoundRun,
  RotationPlayed,
  RotationSearchSource,
} from './rotationSearchSource'
import type {
  CheckedNow,
  FoundRotation,
  SearchOutcome,
  SearchStage,
  SearchView,
  TriedNow,
} from './rotationSearchView'
import {
  gainOver,
  MOST_LISTED,
  NO_GAIN,
  yoursToBeat,
} from './rotationSearchView'
import type { RunFailure } from './runFailure'
import { loggedFailure, mainFailure, unknownFailure } from './runFailure'

/** First rotations tried until builds are found for one */
const FIRST_TRIES = 3
/** The likely rotations a lap is looked for in, one with everyone but the main DPS once */
const LAPS_ASKED = 12
/** A rotation may take this much longer than the team's usual lap, where that is over the limit (s) */
const LAP_MORE = 1
/** Rotations are tried for this long before the best one gets builds (ms) */
const LOOK_MS = 1_000
/** One expected to beat the best by this much gets builds next… */
const LIKELY = 1.002
/** …else one of a plan that has none yet, unless it is expected this far behind… */
const BEHIND = 0.03
/** …else the next best, if it is as good but for this much: what builds come to varies as much… */
const NEAR = 0.015
/** …until one waits that is expected to beat the best by this much */
const MUCH = 0.01
/**
 * Where the tab's builds take longer than this (ms), rotations get quick ones, chosen from the
 * weapons and sets that were best for the last one that got the tab's: the next gets those again
 * once the best one is worth this much more than that one…
 */
const QUICK_FROM = 3_000
const GREW = 0.1
/**
 * …and the best one, with quick ones, gets the tab's where nothing leads it: once the others are
 * tried, and each time others had this many times as long as those take
 */
const REST_EVERY = 3
/** The tab's are not begun with less than this much of what they take left */
const WHOLE_FITS = 1.1
/**
 * With builds for another way to use its Burst, one is judged by gear that is not made for it: the
 * main DPS's best of each way gets its own, even this far behind, in turn with those that lead
 */
const BURSTS_BEHIND = 0.1
/** …if it is worth what it looked like once it is played at every swap time, but for this much */
const LUCKY = 0.02
/**
 * With none looked for in this many times as long as builds take (at least so long, ms), what the
 * last ones came to is no reason to look for no more: the best guess without gets some, or one of a
 * plan that has none, even this far behind
 */
const IDLE_TIMES = 4
const IDLE_MS = 1_500
const IDLE_BEHIND = 0.1
/** From where the memory ran out: the players end while builds are found */
const NOTHING_BESIDE = { threads: 0, letGo: true }
/** What builds came to beside what was expected: the last few tell what to expect next */
const REMEMBERED = 3
/** The search goes on with better builds once they are worth this much more… */
const BETTER = 0.005
/** …after this share of its time with those before (at least so long, ms)… */
const LEAST_SHARE = 0.1
const LEAST_MS = 3_000
/** …while there is this share of it left */
const LEFT_SHARE = 0.25
/** It then starts from this many of the best so far, of different plans */
const CARRIED_ON = 12
/**
 * The end of its time is kept for the best one's builds: this many times what they took so far, and
 * the moment in which those of another are let go for them
 */
const LAST_BUILDS = 1.5
const LAST_MS = 1_000
const LAST_SHARE = 0.25
/** The share of its time one rotation's first round may take to find, at least so long (ms) */
const FIRST_SHARE = 0.08
const FIRST_MS = 3_000
/** Where nothing else goes on while builds are found, the search then has this many times as long */
const REST = 1.2
/**
 * With Energy Recharge typed in, yours may need this much more than its builds have (%), about an ER
 * Sands: a player who says that is enough may know better, but not by more
 */
const TYPED_SHORT = 52
/** After its time those listed get what is set up before them for so long (ms), or once stopped */
const SET_UPS_MS = 10_000
const STOPPED_MS = 1_000
/** What it is at is told at most this often (ms) */
const SHOWN_MS = 100
/** As the tab plays a rotation with no opener written */
const NO_OPENER: OpenerPlay = { text: '' }

/** No first rotation got builds: what stopped them */
export class NoFirstBuilds extends Error {
  constructor(readonly failure: RunFailure) {
    super('No builds for a rotation to start with')
  }
}

/** The builds a search begins with, and the rotation they are for */
type FirstBuilds = RotationPlayed & {
  source: RotationSearchSource
  er?: FoundBuilds['er']
  run?: FoundRun
}

export interface RotationSearchRun {
  /** Plays rotations: its workers go on, warm, from one set of builds to the next */
  pool: Pick<RotationSearchPool, 'player' | 'limit' | 'spare'>
  /** Works out what to play next */
  thread: ClimbThread
  names: RotationMember[]
  main: CharacterKey
  /** The rotation written, and its first rotation (an empty one: none) */
  written?: { text: string; opener: OpenerPlay }
  only?: RotationEditKinds
  /**
   * The longest a rotation may be (s), unless only yours is changed, or one lap of the team takes
   * longer; none: any length
   */
  longest?: number
  /** …or yours does, where that is longer still */
  asLongAsYours?: boolean
  /** How often members use their Bursts in what it finds, unless only yours is changed */
  bursts?: BurstPaces
  /** How the tab's fight begins, and how long it lasts (s) */
  start: FightStart
  fightSeconds: number
  /** The builds of the tab's last run, found for the rotation written */
  source?: RotationSearchSource
  /** How long that run took */
  buildSeconds?: number
  findBuilds: FindBuilds
  /** The pool's threads that go on while builds are found; `letGo`: the others end meanwhile */
  beside: { threads: number; letGo?: boolean }
  /** The fight against the tab's enemy: rotations are ranked by their clear time */
  fight?: (score: RotationScore) => FightScore | undefined
  /** How long it may take, from when it has builds to play with */
  seconds: number
  /** Lets the page paint and take input */
  pause: () => Promise<void>
  /** Told to stop: only the best one's builds are waited for… */
  isStopped?: () => boolean
  /** …or not even those */
  isCancelled: () => boolean
  onStage?: (stage: SearchStage) => void
  /** It has builds: its time runs from now */
  onStarted?: () => void
  onView?: (view: SearchView) => void
  /** The rotations just played, newest first */
  onTried?: (tried: TriedNow[]) => void
}

/** A rotation with builds of its own, as the search goes by it */
interface Built {
  row: FoundRotation
  /**
   * What it is ranked by: its DPS over its exact time (its row's is over the tab's, rounded), or
   * what its clear time is worth where the fight is scored (`FightScore.dps`)
   */
  worth: number
  source: RotationSearchSource
  /** With quick builds: the tab's run, left to do, may find better */
  isUnfinished?: boolean
}

/** What rotations are tried with: builds, and the rotation they are for */
interface Tries {
  base: Built
  player: RotationSearchPlayer
  prices: Partial<Record<CharacterKey, ErPrice>>
  /** That rotation's play, with the first rotation any other is tried with rather than its own */
  reference: PlayedAtSwaps
  /** The rotations builds were looked for, as it plays them */
  known: Known[]
}

type Known = { loop: string } & Pick<RotationCandidate, 'time' | 'estimate'>

/** A rotation with the first rotation it begins best with, and its play */
type Begun = RotationPlayed & { play: RotationCandidate }

/** One that is to get builds of its own */
interface Waiting {
  loop: string
  /** What it would be worth with them, about */
  hoped: number
  /** What a climb found… */
  candidate?: RotationCandidate
  /** …or the best one's rotation, begun better */
  begun?: Begun
  /** …or the best one itself, for the tab's builds instead of its quick ones */
  rest?: Built
  /** It is only about as good as the best: its builds make way for one that leads */
  isNear?: true
  /** …or not even that: it gets some because nothing else does */
  isIdle?: true
}

/** What a climb starts from besides the rotation its builds are for */
interface ClimbStarts {
  more?: string[]
  fromKits?: boolean
  goesOn?: boolean
}

/** Rotations tried with one set of builds, from a few on to whatever gains the most */
interface Climb extends Tries {
  starts: ClimbStarts
  began: number
  /** The builds that had fallen short when it began (`searchReach`) */
  misses: number
  /** Its best so far, best first */
  top: readonly RotationCandidate[]
  ended?: RotationSearchResult['ended']
  error?: unknown
  stop: () => void
}

const average = (values: readonly number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length

/** Lets one wait for the next thing to happen */
class Signal {
  private fired = () => {}
  private waiting?: Promise<void>

  next() {
    this.waiting ??= new Promise((resolve) => {
      this.fired = resolve
    })
    return this.waiting
  }

  readonly fire = () => {
    this.waiting = undefined
    this.fired()
  }
}

/** Whether no support plays twice in a rotation */
const isOneLap = (steps: readonly RotationWordStep[], main: CharacterKey) => {
  const supports = steps.flatMap(({ characterKey, words }) =>
    words.length && characterKey !== main ? [characterKey] : []
  )
  return new Set(supports).size === supports.length
}

/** A figure worked out per rotation, kept */
function perText<T>(work: (text: string) => T) {
  const kept = new Map<string, T>()
  return (text: string): T => {
    if (!kept.has(text)) kept.set(text, work(text))
    return kept.get(text)!
  }
}

class RotationSearch {
  private readonly wordsOf
  /** A rotation's loop: the same one written from another visit is no other rotation */
  private readonly loopOf
  private readonly planOf
  private readonly burstsOf
  /** The rotation written, where the main DPS plays it */
  private readonly own
  /** Only yours is changed, and it has a first rotation: all are played with that */
  private readonly keptOpener
  private readonly objective
  private readonly reach

  /** Those with builds of their own, one of each loop… */
  private readonly built = new Map<string, Built>()
  /** …those too far behind to be listed, without their builds (megabytes each)… */
  private readonly behind = new Map<string, FoundRotation>()
  /** …and yours as it is written */
  private mine?: Built
  /** The one the first builds are for, where it is none a search may find */
  private outside?: Built
  /** What those tried are changes of: yours, or with `only` what its first builds are for */
  private written?: WrittenRotation
  /** The loops there is nothing more to find out about, and the plans that have builds */
  private readonly done = new Set<string>()
  private readonly plans = new Set<string>()
  /** The ways the main DPS uses its Burst that have builds, and whether the last were for a lead */
  private readonly bursts = new Set<string>()
  private hasLed = false
  /** The best one's rotation, while it has no builds for the first rotation it begins better with */
  private begun?: Waiting
  /** Those whose first rotation was looked for */
  private readonly begins = new Set<string>()
  /** Those for which what is set up before them was, to the end */
  private readonly setUps = new Set<string>()
  /** What the last builds came to beside what was expected of them, by how the Burst is used */
  private readonly cameTo = new Map<string, number[]>()
  /** What stopped the first builds of each rotation tried for them */
  private readonly failures: RunFailure[] = []
  private hasTried = false
  private readonly news = new Signal()
  private readonly players = new Set<RotationSearchPlayer>()
  private phase?: SearchStage['phase']
  private checking?: CheckedNow
  private played = 0
  /** How long one takes to get its first rotation and the tab's builds */
  private checkMs: number
  /** …or quick ones (0: none did yet) */
  private quickMs = 0
  /** When those were last looked for, and what the rotation they are for is worth */
  private builtAt = Date.now()
  private builtFor = 0
  /** When builds were last looked for, the tab's or quick ones */
  private soughtAt = Date.now()
  /** Until when rotations are tried before the next builds, where nothing went on beside the last */
  private restUntil = 0
  private deadline = Number.POSITIVE_INFINITY
  /** The longest a rotation may be (s) */
  private longest = Number.POSITIVE_INFINITY
  private beside: RotationSearchRun['beside']

  constructor(private readonly args: RotationSearchRun) {
    this.beside = args.beside
    const { names, main, written, only, fight, buildSeconds = 0 } = args
    this.wordsOf = perText((text) => rotationWords(text, names))
    this.loopOf = perText((text) => loopKey(this.wordsOf(text)))
    this.planOf = perText((text) => planKey(this.wordsOf(text), main))
    this.burstsOf = perText((text) => burstModeOf(this.wordsOf(text), main))
    this.own =
      written && mainMember(this.wordsOf(written.text)) === main
        ? written
        : undefined
    this.keptOpener =
      only && this.own?.opener.text.trim() ? this.own.opener : undefined
    this.objective = fight && ((score: RotationScore) => fight(score)?.dps)
    this.reach = searchReach(names, !only || only.cadence)
    this.checkMs = buildSeconds * 1000
  }

  async run(): Promise<SearchOutcome> {
    const first = await this.firstBuilds()
    this.checking = undefined
    if (!first || this.isCancelled()) {
      if (!this.isOver()) throw new NoFirstBuilds(this.whyNone())
      return { found: [], played: 0, ended: 'cancelled' }
    }
    this.args.onStarted?.()
    this.stage('starting')
    this.deadline = Date.now() + this.args.seconds * 1000
    let ended: SearchOutcome['ended'] = 'time'
    try {
      ended = await this.search(first)
    } catch (error) {
      // (cancelled, nothing plays any more: what was under way may fail)
      if (!this.isCancelled()) throw error
    } finally {
      for (const player of [...this.players]) player.release()
      this.checking = undefined
    }
    return { ...this.view(), ended: this.isStopped() ? 'cancelled' : ended }
  }

  private async search(first: FirstBuilds): Promise<SearchOutcome['ended']> {
    let climb = this.climbFrom(await this.begin(first), {
      fromKits: !this.args.only,
    })
    try {
      this.stage('search')
      if (this.mine && this.counts(this.mine)) await this.beginBetter(climb)
      while (!this.isCancelled()) {
        if (climb.error) {
          if (!this.goesOnWithLess(climb.error)) throw climb.error
          // (what it found out may be half written: another one begins, at its best)
          const { fromKits, more = [] } = climb.starts
          climb = this.climbFrom(climb, {
            more: [...this.carriedOn(climb), ...more],
            fromKits,
          })
          continue
        }
        const waiting = this.nextOf(climb)
        const next = this.goesOnFrom(climb, !waiting || !!waiting.isIdle)
        if (next) {
          climb = await this.goOnFrom(next, climb)
          continue
        }
        const isEnding = !!climb.ended || this.isOver()
        const mayBegin =
          (!waiting || waiting.isNear) && this.mayBeginBetter(climb)
        // (nothing is started once its time is up)
        if (isEnding && !mayBegin && (!waiting || this.left() <= 0)) break
        if (isEnding) this.stage('finishing')
        if (mayBegin) {
          await this.beginBetter(climb)
          continue
        }
        if (!waiting) {
          await this.news.next()
          continue
        }
        const isThrough = await this.checkOne(climb, waiting)
        this.soughtAt = Date.now()
        this.check()
        if (isThrough && this.isStopped()) break
      }
      await this.setUpListed(climb)
    } finally {
      climb.stop()
    }
    return climb.ended === 'converged' ? 'converged' : 'time'
  }

  private isCancelled() {
    return this.args.isCancelled()
  }

  private isStopped() {
    return this.isCancelled() || !!this.args.isStopped?.()
  }

  private left() {
    return this.deadline - Date.now()
  }

  private isOver() {
    return this.isStopped() || this.left() <= 0
  }

  /** The time kept at the end for the best one's builds */
  private reserve() {
    return Math.min(
      this.args.seconds * 1000 * LAST_SHARE,
      (this.quickMs || this.checkMs) * LAST_BUILDS + LAST_MS
    )
  }

  /** Told to stop, or with its time as good as up: only the best one still gets builds */
  private isLast() {
    return this.isStopped() || this.left() <= Math.min(LAST_MS, this.reserve())
  }

  /** The best that can be played as it is counted; none yet: yours */
  private best(): Built {
    const { mine } = this
    return (
      [
        ...(mine && this.counts(mine) ? [mine] : []),
        ...this.built.values(),
      ].reduce<Built | undefined>(
        (a, b) => (a && b.worth <= a.worth ? a : b),
        undefined
      ) ??
      mine ??
      this.outside!
    )
  }

  /**
   * Whether others are measured by it: not where it is none they may be, or yours and its Bursts
   * can't be ready
   */
  private counts({ row }: Built) {
    return !!yoursToBeat(row, !!this.args.only)
  }

  /** Whether a play is longer than a rotation may be */
  private isLong(play: RotationScore) {
    return loopSeconds(play) > this.longest
  }

  /** Whether its members use their Bursts as often as they are to */
  private keepsBursts(text: string) {
    const { only, bursts } = this.args
    return !!only || !bursts || keepsPaces(this.wordsOf(text), bursts)
  }

  private isOutside(text: string, play: RotationScore) {
    return this.isLong(play) || !this.keepsBursts(text)
  }

  /**
   * The limit a search has, or a little more than one lap of the team takes where that is longer:
   * one that waits for a 25 s cooldown takes 25.3 s. It has to be one the search keeps: one it does
   * not may be shorter than all of those, which would then be too long
   */
  private async longestOf(player: RotationSearchPlayer) {
    const { thread, names: members, main, bursts, only, longest } = this.args
    if (only || !longest) return Number.POSITIVE_INFINITY
    const texts = await this.withLess(() =>
      likelyRotations(thread, { members, main, bursts }, LAPS_ASKED)
    )
    const single = texts.filter((text) => isOneLap(this.wordsOf(text), main))
    const played = await Promise.all(
      (single.length ? single : texts).map((text) =>
        player.play(this.plainly(text))
      )
    )
    const keeps = keepRule({ main, written: this.written })
    const laps = played.filter((lap) => !!lap)
    const kept = laps.filter((lap) => keeps(lap))
    const times = (kept.length ? kept : laps)
      .slice(0, FIRST_TRIES)
      .map(loopSeconds)
    return times.length
      ? Math.max(longest, Math.min(...times) + LAP_MORE)
      : longest
  }

  /** What another has to be worth to be the best */
  private most() {
    const best = this.best()
    return this.counts(best) ? best.worth : 0
  }

  /** Who has too little Energy Recharge for yours with its builds */
  private shortOf(
    { funded, manualEr, short }: RotationSearchSource,
    er: RotationScore['er']
  ): ErShort | undefined {
    if (!manualEr) return short
    const far = Object.entries(er).flatMap(([k, needs = 0]) => {
      const reached = Math.max(100, funded[k as CharacterKey] ?? 0)
      return needs > reached + TYPED_SHORT ? [[k, { needs, reached }]] : []
    })
    return far.length ? Object.fromEntries(far) : undefined
  }

  private view(): SearchView {
    return {
      found: [
        ...[...this.built.values()].map((b) => b.row),
        ...this.behind.values(),
      ].sort((a, b) => gainOver(b, a)),
      yours: this.mine?.row,
      played: this.played,
      ...(this.checking && { checking: this.checking }),
    }
  }

  private show() {
    this.args.onView?.(this.view())
  }

  private check(now?: CheckedNow) {
    this.checking = now
    this.show()
  }

  private stage(phase: SearchStage['phase']) {
    if (phase === this.phase) return
    this.phase = phase
    this.args.onStage?.({ phase })
  }

  /** A player that plays nothing more once it is released or the search cancelled */
  private playerWith(setup: RotationSearchSetup): RotationSearchPlayer {
    const player = this.args.pool.player(setup)
    const { players } = this
    const own: RotationSearchPlayer = {
      ...player,
      play: async (play) =>
        players.has(own) && !this.isCancelled() ? player.play(play) : undefined,
      release: () => {
        if (players.delete(own)) player.release()
      },
    }
    players.add(own)
    return own
  }

  /**
   * The tab's builds for a rotation, or quick ones, unless it is `late` first; else who has too
   * little Energy Recharge for it. Builds with less than it needs count for the one written, as the
   * tab shows them too, and where only that one is changed, for others that need no more than it.
   */
  private async build(
    rotation: RotationPlayed,
    late: () => boolean,
    /** Builds to begin at, where rotations are tried beside it */
    from?: RotationSearchSource,
    way?: BuildsWay
  ): Promise<{
    found?: FoundBuilds
    short?: CharacterKey[]
    failure?: RunFailure
  }> {
    if (late()) return {}
    const { pool, findBuilds } = this.args
    const { beside } = this
    const isAlone = !from || beside.threads === 0
    const began = Date.now()
    let abort: (() => void) | undefined
    const timer = setInterval(() => late() && abort?.(), 100)
    pool.limit(beside.threads, beside.letGo)
    let found: Awaited<ReturnType<FindBuilds>>
    let isCramped = false
    try {
      found = await findBuilds(rotation, {
        isCancelled: late,
        isAlone,
        from,
        way,
        onAbort: (next) => {
          abort = next
        },
      })
    } catch (error) {
      if (late()) return {}
      isCramped = !beside.letGo && this.goesOnWithLess(error)
      if (!isCramped) return { failure: loggedFailure(error) }
    } finally {
      clearInterval(timer)
      pool.limit()
      if (from && isAlone)
        this.restUntil = Date.now() + (Date.now() - began) * REST
      if (way !== 'quick') this.builtAt = Date.now()
    }
    if (isCramped) return this.build(rotation, late, from, way)
    if (!found) return {}
    if ('next' in found) {
      this.reach.reached(found.next.funded)
      return { found }
    }
    const { failure } = found
    // (with all there is to choose from they may not fall short)
    if (way === 'quick' || !('short' in found)) return { failure }
    const short = Object.entries(found.short) as [
      CharacterKey,
      { needs: number },
    ][]
    const { only } = this.args
    const yourEr = only && this.mine && this.written?.score.er
    const asYours =
      rotation.text === this.own?.text ||
      short.every(([k, { needs }]) => needs <= (yourEr?.[k] ?? 0) + 1)
    if (found.nearest && asYours) {
      this.reach.reached(found.nearest.next.funded)
      if (only)
        this.reach.reached(
          Object.fromEntries(short.map(([k, { needs }]) => [k, needs]))
        )
      else this.reach.missed(found.short)
      return { found: found.nearest }
    }
    this.reach.missed(found.short)
    return { short: short.map(([k]) => k), failure }
  }

  /** A rotation before its first round is looked for */
  private plainly(text: string): RotationPlayed {
    const { start } = this.args
    const opener = this.keptOpener ?? plainOpener(this.wordsOf(text), start)
    return { text, opener }
  }

  /** What first builds are looked for: the rotation written, else those its team would likely play */
  private async *firstTries(): AsyncGenerator<RotationPlayed> {
    const { thread, names: members, main, bursts, only } = this.args
    if (this.own) yield this.own
    if (only) return
    const team = { members, main, bursts }
    const texts = await this.withLess(() =>
      likelyRotations(thread, team, FIRST_TRIES)
    )
    for (const text of texts) yield this.plainly(text)
  }

  private whyNone(): RunFailure {
    if (!this.hasTried) return { type: 'unplayable' }
    return (
      mainFailure(this.failures) ??
      unknownFailure('No builds were found for a rotation to start with')
    )
  }

  /** The builds it begins with, and the rotation they are for */
  private async firstBuilds(): Promise<FirstBuilds | undefined> {
    const { source, pause } = this.args
    if (source && this.own) {
      this.reach.reached(source.funded)
      if (source.short && !this.args.only) this.reach.missed(source.short)
      return { ...this.own, source }
    }
    this.stage('firstBuilds')
    await pause()
    const tried = new Set<string>()
    for await (const first of this.firstTries()) {
      let next: RotationPlayed | undefined = first
      while (next && !tried.has(next.text)) {
        if (this.isOver()) return undefined
        tried.add(next.text)
        this.hasTried = true
        this.check({ ...next, step: 'builds' })
        const began = Date.now()
        // (nothing can be played without builds: these don't count against its time)
        const { found, short, failure } = await this.build(next, () =>
          this.isOver()
        )
        if (found) {
          this.checkMs = Date.now() - began
          const { next: source, er, run } = found
          return { ...next, source, er, run }
        }
        if (failure)
          this.failures.push(
            failure.type === 'unplayable'
              ? { ...failure, isWritten: next.text === this.own?.text }
              : failure
          )
        // (the same for any rotation)
        if (failure?.type === 'slots') return undefined
        const eased: string | undefined = this.reach.eased(
          next.text,
          short ?? []
        )
        next = eased === undefined ? undefined : this.plainly(eased)
      }
    }
    return undefined
  }

  /** Rotations can be tried with the first builds: what they are for is the first one it knows */
  private async begin({
    source,
    er,
    run,
    ...rotation
  }: FirstBuilds): Promise<Tries> {
    const { text, opener } = rotation
    const tries = await this.triesWith(source, text)
    const own = await this.ownPlay(tries, rotation)
    const isYours = text === this.own?.text
    if (isYours || this.args.only) this.written = { text, ...own }
    this.longest = await this.longestOf(tries.player)
    const { play } = own
    const { dps, time, pace } = source.shown
    const base = await this.builtWith(source, tries.player, {
      text,
      opener,
      dps,
      time,
      play: { ...play, time, pace, er: { ...play.er, ...er } },
      run,
    })
    if (isYours && this.args.asLongAsYours)
      this.longest = Math.max(this.longest, loopSeconds(base.row.play))
    this.builtFor = base.worth
    base.row.isLong = this.isLong(base.row.play)
    base.row.hasOtherBursts = !this.keepsBursts(text)
    if (isYours) {
      base.row.short = this.shortOf(source, base.row.play.er)
      this.mine = base
    } else if (this.isOutside(text, base.row.play)) this.outside = base
    else this.built.set(this.loopOf(text), base)
    // (others may need as much Energy as yours, unless nobody can play that)
    const { short } = base.row
    if (this.written && short && !this.args.only)
      this.written.score = {
        ...own.score,
        er: Object.fromEntries(
          Object.entries(own.score.er).filter(([k]) => !(k in short))
        ),
      }
    this.done.add(this.loopOf(text))
    this.plans.add(this.planOf(text))
    this.bursts.add(this.burstsOf(text))
    this.show()
    return { ...tries, base }
  }

  /** A rotation with its builds, `player`'s: how soon they defeat the tab's enemy, if that counts */
  private async builtWith(
    source: RotationSearchSource,
    player: RotationSearchPlayer | undefined,
    row: FoundRotation
  ): Promise<Built> {
    const { fight } = this.args
    const { text, opener = NO_OPENER } = row
    const score = fight && (await player?.play({ text, opener }))
    const fought = score && fight?.(score)
    return {
      source,
      worth: fought?.dps ?? source.dps,
      row: { ...row, clear: fought?.seconds },
    }
  }

  private async triesWith(
    source: RotationSearchSource,
    text: string
  ): Promise<Omit<Tries, 'base'>> {
    const { pause, fight } = this.args
    const prices = await source.prices(pause).catch(() => ({}))
    const player = this.playerWith({
      ...source.setup,
      ...(!this.keptOpener && { automaticOpeners: true }),
      ...(fight && { fight: true }),
    })
    const reference = await playedAtSwaps(
      player,
      { text, opener: this.keptOpener },
      this.objective
    )
    if (!reference) throw new Error('The rotation could not be played.')
    const { time, estimate } = reference.play
    const known = [{ loop: this.loopOf(text), time, estimate }]
    return { player, prices, reference, known }
  }

  /** The play of the rotation builds are for with the first rotation it has */
  private async ownPlay(
    { player, reference }: Pick<Tries, 'player' | 'reference'>,
    { text, opener = NO_OPENER }: RotationPlayed
  ): Promise<PlayedAtSwaps> {
    if (this.openerKey(opener) === this.openerKey(this.triedWith(text)))
      return reference
    const own = await playedAtSwaps(player, { text, opener }, this.objective)
    return own ?? reference
  }

  private climbFrom(
    { base, player, prices, reference, known }: Tries,
    starts: ClimbStarts
  ): Climb {
    const { more = [], fromKits, goesOn } = starts
    const { names, main, only, bursts, thread, onTried } = this.args
    const { longest } = this
    const { setup, funded } = base.source
    let stopped = false
    let count = 0
    let toldAt = 0
    const climb: Climb = {
      base,
      player,
      prices,
      reference,
      known,
      starts,
      began: Date.now(),
      misses: this.reach.misses,
      top: [],
      stop: () => {
        stopped = true
      },
    }
    const counted = (plays: number) => {
      this.played += plays - count
      count = plays
    }
    void searchRotations({
      job: {
        members: names,
        main,
        starts: [...new Set([base.row.text, ...more])],
        fromKits,
        base: reference.score,
        written: this.written,
        only,
        longest,
        bursts,
        prices: this.reach.priced(prices),
        funded,
        fixedCadence: handSetCadence(setup),
        weapons: heldWeapons(setup),
        constellations: setup.constellations,
      },
      goesOn,
      player,
      thread,
      objective: this.objective,
      deadline: () => this.deadline - this.reserve(),
      isCancelled: () => stopped || this.isStopped(),
      onProgress: ({ played, top, recent }) => {
        counted(played)
        climb.top = top
        const now = Date.now()
        if (now - toldAt >= SHOWN_MS && !stopped) {
          toldAt = now
          this.show()
          onTried?.(recent.map((tried) => this.triedNow(climb, tried)))
        }
        this.news.fire()
      },
    })
      .then(({ best, played, ended }) => {
        counted(played)
        climb.top = best
        climb.ended = ended
      })
      .catch((error) => {
        climb.error = error
      })
      .finally(this.news.fire)
    return climb
  }

  /** What a rotation a climb tried would be worth with builds of its own, about */
  private expected(climb: Climb, text: string, estimate: number) {
    const cameTo = this.cameTo.get(this.burstsOf(text))
    return this.gained(climb, estimate) * (cameTo ? average(cameTo) : 1)
  }

  private gained(
    { base, reference }: Pick<Tries, 'base' | 'reference'>,
    estimate: number
  ) {
    return (base.worth * estimate) / reference.play.estimate
  }

  /** What a rotation played at every swap time comes to, as a climb's `estimate` counts it */
  private estimateOf(
    { prices, reference }: Tries,
    { score, play }: PlayedAtSwaps
  ) {
    const cost = erCostOf(prices)
    const base = reference.score
    return play.estimate + cost(base, base) - cost(score, base)
  }

  /** The first rotation one is tried with */
  private triedWith(text: string) {
    return (
      this.keptOpener ?? automaticOpener(this.wordsOf(text), this.args.start)
    )
  }

  private triedNow(
    climb: Climb,
    { text, estimate, low }: TriedRotation
  ): TriedNow {
    const as =
      estimate === undefined
        ? low
          ? 'low'
          : 'out'
        : this.expected(climb, text, estimate) > this.most()
          ? 'better'
          : 'behind'
    return { text, opener: this.triedWith(text), as }
  }

  /** Whether one plays out as another one builds were looked for, written differently */
  private isKnown({ known }: Tries, one: Known) {
    return known.some((own) => own.loop !== one.loop && samePlay(own, one))
  }

  /** What a climb found that nothing more is known of yet, best first */
  private openOf(climb: Climb) {
    return climb.top.filter((own) => {
      const loop = this.loopOf(own.text)
      return (
        !this.done.has(loop) &&
        !this.reach.outOfReach(own).length &&
        !this.isKnown(climb, { ...own, loop })
      )
    })
  }

  /** What would be the best with builds of its own, about */
  private leadOf(climb: Climb): Waiting | undefined {
    const { begun } = this
    const most = this.most() * LIKELY
    const lead = this.waitingOf(climb, (hoped) => hoped > most)
    return begun && begun.hoped > most && begun.hoped >= (lead?.hoped ?? 0)
      ? begun
      : lead
  }

  /** The first one a climb found that is worth so much, about */
  private waitingOf(
    climb: Climb,
    isWorth: (hoped: number, text: string) => boolean
  ): Waiting | undefined {
    for (const candidate of this.openOf(climb)) {
      const { text, estimate } = candidate
      const hoped = this.expected(climb, text, estimate)
      if (isWorth(hoped, text))
        return { loop: this.loopOf(text), hoped, candidate }
    }
    return undefined
  }

  /** Too little was tried since a climb began, or since builds were found with nothing beside */
  private isLooking({ ended, began }: Climb) {
    const now = Date.now()
    return !ended && (now < this.restUntil || now - began < LOOK_MS)
  }

  /** Whether the tab's builds were last found for one worth much less than the best */
  private hasGrown() {
    return this.most() > this.builtFor * (1 + GREW)
  }

  /** Whether the time left is enough for the tab's builds */
  private isTime() {
    return !this.isStopped() && this.left() > this.checkMs * WHOLE_FITS
  }

  /** The best one, where it has quick builds and the tab's are due */
  private restOf({ ended }: Climb): Waiting | undefined {
    const best = this.best()
    const isDue =
      ended ||
      this.hasGrown() ||
      Date.now() - this.builtAt > this.checkMs * REST_EVERY
    if (!best.isUnfinished || !isDue || !this.isTime()) return undefined
    const loop = this.loopOf(best.row.text)
    return { loop, hoped: best.worth, rest: best, isNear: true }
  }

  /**
   * What gets builds next: what would be the best, else the best one the tab's instead of quick
   * ones, else one of a plan that has none yet
   */
  private nextOf(climb: Climb): Waiting | undefined {
    const isLast = this.isLast()
    if (!isLast && this.isLooking(climb)) return undefined
    const lead = this.leadOf(climb)
    const rest = lead ? undefined : this.restOf(climb)
    if (isLast || rest) return lead ?? rest
    const most = this.most()
    const other = this.waitingOf(
      climb,
      (hoped, text) =>
        hoped > most * (1 - BURSTS_BEHIND) &&
        !this.bursts.has(this.burstsOf(text))
    )
    this.hasLed = !!lead && !(other && this.hasLed)
    const next =
      (this.hasLed ? lead : other) ??
      this.waitingOf(
        climb,
        (hoped, text) =>
          hoped > most * (1 - BEHIND) && !this.plans.has(this.planOf(text))
      )
    if (next) return next
    const near = this.waitingOf(climb, (hoped) => hoped > most * (1 - NEAR))
    return near ? { ...near, isNear: true } : this.idleOf(climb)
  }

  /** What gets builds where none were looked for in a while, though little is expected of it */
  private idleOf(climb: Climb): Waiting | undefined {
    const took = this.quickMs || this.checkMs
    if (Date.now() - this.soughtAt < Math.max(IDLE_MS, IDLE_TIMES * took))
      return undefined
    const most = this.most()
    for (const candidate of this.openOf(climb)) {
      const { text, estimate } = candidate
      const isNew = !this.plans.has(this.planOf(text))
      const least = most * (isNew ? 1 - IDLE_BEHIND : LIKELY)
      if (this.gained(climb, estimate) <= least) continue
      const hoped = this.expected(climb, text, estimate)
      const loop = this.loopOf(text)
      return { loop, hoped, candidate, isNear: true, isIdle: true }
    }
    return undefined
  }

  /**
   * Whether to let go of one being checked: told to stop or with its time as good as up, unless it
   * is the best to come, or for one much better. Once the time is up nothing else is started: it is
   * finished if it may be the best. For the best one, with quick builds, the tab's are not waited
   * for once told to stop: the tab finds them where that one is used.
   */
  private isLate(climb: Climb, { loop, hoped, isNear, rest }: Waiting) {
    if (this.isCancelled() || (rest && this.isStopped())) return true
    const isLast = !rest && this.isLast()
    if (!isLast && !isNear) return false
    const most = this.most()
    if (isLast && hoped <= most) return true
    const lead = this.left() > 0 ? this.leadOf(climb) : undefined
    if (!lead || lead.loop === loop) return false
    return lead.hoped > (isLast ? hoped * LIKELY : most * (1 + MUCH))
  }

  /**
   * The first rotation and the builds of one waiting for them. False: it was let go, or it is none
   * (`withFirst`): another may get them
   */
  private async checkOne(climb: Climb, waiting: Waiting): Promise<boolean> {
    const { loop, candidate, begun, rest } = waiting
    const began = Date.now()
    const late = () => this.isLate(climb, waiting)
    const rotation =
      rest?.row ??
      begun ??
      (candidate && (await this.withFirst(climb, waiting, candidate, late)))
    if (!rotation || late()) return false
    const own = await this.list(rotation, climb, late, rest)
    if (!own && late()) return false
    if (begun) this.begun = undefined
    if (rest) rest.isUnfinished = false
    this.done.add(loop)
    if (!own) return true
    if (candidate) {
      const bursts = this.burstsOf(candidate.text)
      const came = own.worth / this.gained(climb, candidate.estimate)
      this.cameTo.set(bursts, [
        ...(this.cameTo.get(bursts) ?? []).slice(1 - REMEMBERED),
        came,
      ])
    }
    const took = Date.now() - began
    if (own.isUnfinished) this.quickMs = average([this.quickMs || took, took])
    else this.checkMs = average([this.checkMs || took, took])
    return true
  }

  /**
   * One a climb found, with the first rotation it begins best with. Undefined: it was `late`, or it
   * is none: it only wins by a frame, or plays out as another one builds were looked for
   */
  private async withFirst(
    climb: Climb,
    { loop, hoped }: Waiting,
    candidate: RotationCandidate,
    late: () => boolean
  ): Promise<Begun | undefined> {
    const { names, main, only } = this.args
    const { player, known } = climb
    const { keptOpener, objective } = this
    this.check({
      text: candidate.text,
      opener: this.triedWith(candidate.text),
      step: 'first',
    })
    // (changes of a rotation written keep its start)
    const written = this.written
      ? candidate.text
      : await fromItsSetup(candidate.text, {
          members: names,
          main,
          player,
          objective,
        })
    const rotation = { text: written, opener: keptOpener }
    // (where only yours is changed, what is left out of it is yours too)
    const at = only
      ? await playedAtSwaps(player, rotation, objective)
      : await playedInTime(player, rotation, names, objective)
    if (late()) return undefined
    const text = at?.play.text ?? written
    const own = at && {
      loop,
      time: at.play.time,
      estimate: this.estimateOf(climb, at),
    }
    const most = this.most()
    const least = hoped > most ? most : hoped * (1 - LUCKY)
    if (
      !at ||
      !own ||
      this.isOutside(text, at.play) ||
      this.isKnown(climb, own) ||
      this.expected(climb, text, own.estimate) <= least
    ) {
      this.done.add(loop)
      return undefined
    }
    known.push(own)
    // (one that begins with its Energy gains little by another: only the best one gets it, later)
    if (keptOpener || !this.args.start.zeroEnergy)
      return { text, opener: this.triedWith(text), play: at.play }
    const { opener, best } = await this.firstRotationOf(
      text,
      climb,
      at.score,
      late,
      true
    )
    return { text, opener, play: best ?? at.play }
  }

  /** Whether nothing leads the best one, whose first rotation nobody looked for yet */
  private mayBeginBetter(climb: Climb) {
    const { base } = climb
    return (
      !this.begins.has(base.row.text) &&
      this.best() === base &&
      this.counts(base) &&
      this.isSettled(climb) &&
      !this.isLooking(climb) &&
      !this.isStopped() &&
      this.left() > this.reserve()
    )
  }

  /** Whether rotations were tried with its builds for a while */
  private isSettled({ ended, began }: Climb) {
    const least = this.args.seconds * 1000 * LEAST_SHARE
    return !!ended || Date.now() - began > Math.max(LEAST_MS, least)
  }

  /**
   * The first rotation the best one begins best with: where it is worth more with that than as it
   * was played, builds are looked for with it (`begun`)
   */
  private async beginBetter(climb: Climb) {
    const { start } = this.args
    const { base } = climb
    const { text, opener } = base.row
    this.begins.add(text)
    if (this.keptOpener) return
    // (the end of its time is for the best one's builds)
    const late = () => this.isOver() || this.left() <= this.reserve()
    if (this.isApart() && base !== this.mine) {
      await this.setUp(climb, base, late, true)
      return
    }
    this.check({ text, opener, step: 'first' })
    const reference = await this.ownPlay(climb, base.row)
    const { opener: found, best } = await this.firstRotationOf(
      text,
      climb,
      reference.score,
      late
    )
    this.check()
    const words = this.wordsOf(text)
    // (none written: the tab plays its first round without its Bursts where they have no Energy)
    const had = opener?.text.trim()
      ? opener
      : automaticOpener(words, start)
        ? undefined
        : plainOpener(words, start)
    if (!best || this.openerKey(found) === this.openerKey(had)) return
    // (at the pace it keeps its worth has the fight's beginning in it, which the tab's DPS has not)
    const paced = start.zeroEnergy && !start.counted
    const hoped = this.gained(
      { base, reference },
      paced ? (this.objective?.(best) ?? best.dps) : best.estimate
    )
    this.begun = {
      loop: this.loopOf(text),
      hoped,
      begun: { text, opener: found, play: best },
    }
  }

  /** Whether what is played before a rotation is only a setup its DPS tells nothing of */
  private isApart() {
    return !this.keptOpener && isSetUpApart(this.args.start)
  }

  /**
   * Gives one listed what is best set up before it, with builds for that: how long the last of
   * those took (undefined: none were looked for)
   */
  private async setUp(
    climb: Climb,
    own: Built,
    late: () => boolean,
    thorough?: boolean
  ) {
    const { names: members, main, start, fightSeconds } = this.args
    const { base, player, prices } = climb
    const { text, opener } = own.row
    const { opener: like } = this.best().row
    this.check({ text, opener, step: 'first' })
    const now = { text, opener: opener ?? NO_OPENER }
    const played = await playedAtSwaps(player, now, this.objective)
    if (!played) {
      this.check()
      return undefined
    }
    const setups = setupsFor({
      text,
      members,
      main,
      start,
      opener,
      base: played,
      player: {
        play: (play) => {
          this.played++
          return player.play(play)
        },
      },
      fightSeconds,
      objective: this.objective,
      prices: this.reach.priced(prices),
      funded: base.source.funded,
      like: like?.text ? [like.text] : undefined,
      thorough,
    })
    /** What builds came to, as a share of what was expected of them: the next ones' will too */
    let came: number | undefined
    let took: number | undefined
    for await (const { isWorth, ...begins } of setups) {
      if (late()) break
      if (came && !isWorth(begins.pace * came)) continue
      const began = Date.now()
      const next = await this.withBuilds({ text, ...begins }, own.source, late)
      took = Date.now() - began
      if (!next) continue
      const pace = next.worth / own.worth
      came = pace / begins.pace
      if (!isWorth(pace)) continue
      this.built.set(this.loopOf(text), next)
      break
    }
    if (!late()) this.setUps.add(text)
    this.check()
    return took
  }

  /** …all of them once its time is up, the best first: most need none, and builds are quick then */
  private async setUpListed(climb: Climb) {
    if (!this.isApart() || this.isCancelled()) return
    climb.stop()
    this.stage('finishing')
    const began = Date.now()
    const most = Math.max(SET_UPS_MS, this.reserve())
    const left = () =>
      began + (this.isStopped() ? STOPPED_MS : most) - Date.now()
    const late = () => this.isCancelled() || left() <= 0
    const listed = [...this.built.values()].sort((a, b) =>
      gainOver(b.row, a.row)
    )
    const loops = new Set<string>()
    for (const own of listed) {
      const { text } = own.row
      // (at its pace it is the same rotation wherever in a visit it begins)
      const loop = wholeLoopKey(this.wordsOf(text))
      if (loops.has(loop)) this.built.delete(this.loopOf(text))
      loops.add(loop)
    }
    let took: number | undefined
    for (const own of listed) {
      if (late()) return
      const { text } = own.row
      if (!this.built.has(this.loopOf(text)) || this.setUps.has(text)) continue
      // (builds took longer while the search went on beside them)
      const takes = took ?? (this.isQuick(text) ? this.quickMs : this.checkMs)
      if (takes >= left()) continue
      took = (await this.setUp(climb, own, late, own === listed[0])) ?? took
    }
  }

  private openerKey(opener: OpenerPlay | undefined) {
    const steps = this.wordsOf(opener?.text ?? '').filter((s) => s.words.length)
    return steps.length
      ? `${!!opener?.counted} ${wordsRotationText(steps)}`
      : ''
  }

  /**
   * The first rotation one begins best with, shown as they are tried; `quick`: of the likeliest and
   * one like the best one's
   */
  private async firstRotationOf(
    text: string,
    { base, player, prices }: Tries,
    score: RotationScore,
    late: () => boolean,
    quick?: boolean
  ) {
    const { names, main, start, thread, fightSeconds, seconds } = this.args
    const { setup, funded } = base.source
    const { row: best } = this.best()
    let shownAt = 0
    const found = await this.withLess(() =>
      searchFirstRotation({
        job: {
          members: names,
          main,
          text,
          start,
          base: score,
          given: text === this.own?.text ? this.yourFirst() : undefined,
          ...(quick && {
            quick,
            like: best.opener && { text: best.text, opener: best.opener.text },
          }),
          prices: this.reach.priced(prices),
          funded,
          weapons: heldWeapons(setup),
          constellations: setup.constellations,
        },
        player,
        thread,
        fightSeconds,
        objective: this.objective,
        deadline: Date.now() + Math.max(FIRST_MS, FIRST_SHARE * seconds * 1000),
        isCancelled: late,
        onTrying: (tried) => {
          const now = Date.now()
          if (now - shownAt < SHOWN_MS) return
          shownAt = now
          this.check({
            text,
            opener: { text: tried, counted: start.counted },
            step: 'first',
          })
        },
      })
    )
    this.played += found.played
    return found
  }

  /** Your own first rotation */
  private yourFirst() {
    const text = this.own?.opener.text
    return text?.trim() ? [text] : undefined
  }

  /**
   * Whether quick builds do for one at first: the tab's take long, and what those are chosen from
   * was found for one about as good that uses its Burst alike, or no time is left for more
   */
  private isQuick(text: string) {
    if (this.checkMs < QUICK_FROM || !this.best().source.quickRun) return false
    const isAlike = this.bursts.has(this.burstsOf(text)) && !this.hasGrown()
    return isAlike || !this.isTime()
  }

  /**
   * Builds for a rotation, listed with them; undefined: none, or it was `late`. `rest`: it has
   * quick ones, and gets the tab's
   */
  private async list(
    begins: Begun,
    { base }: Tries,
    late: () => boolean,
    rest?: Built
  ): Promise<Built | undefined> {
    const { text } = begins
    const { source } = rest ?? base
    const own = await this.withBuilds(begins, source, late, !!rest)
    if (!own) return undefined
    if (!own.isUnfinished) this.builtFor = own.worth
    const loop = this.loopOf(text)
    const had = this.built.get(loop)
    if (!had || own.worth >= had.worth) this.built.set(loop, own)
    this.behind.delete(loop)
    this.letGo()
    this.plans.add(this.planOf(text))
    this.bursts.add(this.burstsOf(text))
    this.done.add(loop)
    return own
  }

  /** …which begin at those of `from` */
  private async withBuilds(
    { text, opener, play }: Begun,
    from: RotationSearchSource,
    late: () => boolean,
    rest?: boolean
  ): Promise<Built | undefined> {
    this.check({ text, opener, step: 'builds' })
    const rotation = { text, opener }
    const quick =
      !rest && this.isQuick(text)
        ? await this.build(rotation, late, this.best().source, 'quick')
        : {}
    const { found } = quick.found
      ? quick
      : await this.build(rotation, late, from, rest ? 'rest' : undefined)
    if (!found) return undefined
    const { next: source, er, run } = found
    const { dps, time, pace } = source.shown
    const player =
      this.args.fight && this.playerWith({ ...source.setup, fight: true })
    const own = await this.builtWith(source, player, {
      text,
      opener,
      dps,
      time,
      play: { ...play, text, time, pace, er: { ...play.er, ...er } },
      run,
    })
    player?.release()
    if (this.isOutside(text, own.row.play)) return undefined
    own.isUnfinished = !!quick.found
    return own
  }

  /** Lets go of the builds of those too far behind to be listed */
  private letGo() {
    const best = this.best()
    const ranked = [...this.built].sort(([, a], [, b]) =>
      gainOver(b.row, a.row)
    )
    for (const [loop, own] of ranked.slice(MOST_LISTED)) {
      if (own === best) continue
      const { run: _, ...row } = own.row
      this.behind.set(loop, row)
      this.built.delete(loop)
    }
  }

  /**
   * What to go on from: better builds, or the same where a rotation needed more than any have and
   * what it finds is of that sort
   */
  private goesOnFrom(climb: Climb, isIdle: boolean): Built | undefined {
    const { ended, base, misses, top } = climb
    if (this.isOver() || (ended && ended !== 'converged')) return undefined
    const all = this.args.seconds * 1000
    if (this.left() <= (ended ? 2 * this.reserve() : all * LEFT_SHARE))
      return undefined
    const next = this.best()
    const gain =
      next !== base && !this.counts(base)
        ? Number.POSITIVE_INFINITY
        : next.worth / base.worth - 1
    if (this.isSettled(climb) && gain > (ended || isIdle ? NO_GAIN : BETTER))
      return next
    const isStuck =
      this.reach.misses > misses &&
      top.some((own) => this.reach.outOfReach(own).length) &&
      !this.leadOf(climb)
    return isStuck ? base : undefined
  }

  /** What another climb starts from: the best this one found, with Bursts builds have Energy for */
  private carriedOn({ top }: Climb) {
    const { names, main } = this.args
    return shapesFirst(top, CARRIED_ON, names, main).map(
      (own) =>
        this.reach.eased(own.text, this.reach.outOfReach(own)) ?? own.text
    )
  }

  /**
   * Whether the browser only ran out of memory, and the search can take less: fewer players, and
   * builds are found with nothing beside them
   */
  private goesOnWithLess(error: unknown) {
    if (!isOutOfMemory(error) || !this.args.pool.spare()) return false
    console.warn('A search goes on with less memory:', error)
    this.beside = NOTHING_BESIDE
    return true
  }

  /** Does something, once more for as long as the search can take less memory where that ran out */
  private async withLess<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work()
    } catch (error) {
      if (!this.goesOnWithLess(error)) throw error
      return this.withLess(work)
    }
  }

  private async goOnFrom(next: Built, climb: Climb): Promise<Climb> {
    this.stage('search')
    if (next === climb.base) {
      climb.stop()
      return this.climbFrom(climb, {
        more: this.carriedOn(climb),
        goesOn: true,
      })
    }
    // (a long step: rotations are tried with the builds before meanwhile)
    await next.source.prices(this.args.pause).catch(() => ({}))
    if (this.isOver()) return climb
    climb.stop()
    const tries = await this.triesWith(next.source, next.row.text)
    // (told to stop meanwhile: what was found before may still have the best one)
    if (this.isOver()) {
      tries.player.release()
      return climb
    }
    climb.player.release()
    // (what others were judged with was other gear)
    this.cameTo.clear()
    return this.climbFrom(
      { ...tries, base: next },
      { more: this.carriedOn(climb), goesOn: true }
    )
  }
}

/**
 * A tab's rotation search. It needs nothing but the team and its main DPS: with no builds to play
 * rotations with (`source`), it first finds some for the rotation written, or for the likeliest one
 * its kits and templates give, with fewer Bursts where no builds have the Energy Recharge for all
 * of them. It tries rotations with those (`searchRotations`); beside that the best of them get a
 * first rotation (`searchFirstRotation`) and builds of their own, and only those are listed: what
 * they deal is what the tab shows once they are used. Where the tab's builds take long these are
 * quick ones at first, and the best one gets the tab's. It goes on with the best one's builds. With
 * its time up those listed at their steady pace get what is set up before them (`setupsFor`).
 * `only`: nothing but such changes of the rotation written.
 */
export const runRotationSearch = (
  args: RotationSearchRun
): Promise<SearchOutcome> => new RotationSearch(args).run()
