import {
  DBCachedStorage,
  getAppStorage,
} from '@genshin-optimizer/common/database'
import { isChanged } from './compare'
import { savesNothing } from './device'
import { DriveError } from './drive'
import { followInput, wasUsed } from './inUse'
import { placeOf, runsIn } from './runs'
import { getShown, type Problem, show } from './shown'
import {
  type Choice,
  type Env,
  type SlotResult,
  syncAll,
  type Taken,
} from './sync'
import { syncRuns } from './syncRuns'
import { SLOTS, type Slot } from './versions'

/*
 * When a round of the sync runs: as the page opens and each time it is shown again, a few seconds
 * after a change, and soon after another device saved something. While the page is shown it asks
 * Drive for that every few seconds, with a request far smaller than a round's. One tab has a round
 * at a time: the others see its changes as they see any it makes.
 */

const LOCK = 'stellar-drive'
const START = 1_000
/** How often it asks for news, and how often where nothing was done or came in for a while */
const ASK = 5_000
const ASK_IDLE = 20_000
const IDLE_AFTER = 10 * 60_000
/** A round is due so long after Drive last had no news, and so long after the last one anyway */
const EVERY = 60_000
const EVERY_AT_MOST = 5 * 60_000
/** Shown again so soon after a round, it needs none */
const RECENT = 15_000
/** Rounds wait for a pause in the changes, but not for ever */
const AFTER_CHANGE = 3_000
const AFTER_CHANGE_AT_MOST = 15_000
/** ...and this many times as long as the last one took: a slow line has other things to do too */
const REST = 2
/** Another tab has its round now: looked at again */
const LOOK_AGAIN = 3_000
/** Something is to be taken in later: whether it can be now */
const FREE_AGAIN = 1_000
/** The same device's changes, coming in one after the other, are told of only so often */
const TELL_AGAIN = 2 * 60_000
/** What went wrong is tried again after a while, a longer one each time */
const PAUSES = [30_000, 60_000, 120_000, 300_000]
/** A round that takes no longer than this does not show */
const SHOWN_AFTER = 700

/** Only one round at a time, in all of the site's tabs. `isWaiting`: until the others are done */
export async function alone<T>(
  isWaiting: boolean,
  act: () => Promise<T>
): Promise<{ done: T } | undefined> {
  return navigator.locks.request(
    LOCK,
    { ifAvailable: !isWaiting },
    async (lock) => (lock ? { done: await act() } : undefined)
  )
}

type Results = ReadonlyMap<Slot, SlotResult>
/** Whether a later round is to do it */
export const isOpen = (result: SlotResult | undefined) =>
  !result || result === 'waiting' || result === 'failed'

interface Options {
  env: Env
  /** Whether the player asked for the round that runs now (see `isFree`) */
  onAsked(isAsked: boolean): void
  /** The sign-in no longer holds: nothing more is tried */
  onSignedOut(): void
}

export class Driver {
  private stops: (() => void)[] = []
  private isStopped = false
  private timer: ReturnType<typeof setTimeout> | undefined
  /** Something is to be taken in: looks for a moment to do it */
  private isWaiting = false
  private waiting: ReturnType<typeof setTimeout> | undefined
  /** When the next round is due anyway, when for a change made here, and when it asks for news */
  private lookAt = Number.POSITIVE_INFINITY
  private changeAt = Number.POSITIVE_INFINITY
  private askAt = Number.POSITIVE_INFINITY
  private changedSince: number | undefined
  /** No round for a change before this */
  private restsUntil = Number.NEGATIVE_INFINITY
  /** When the page was last opened or shown, or something came in */
  private activeAt = Date.now()
  private lastRound = Number.NEGATIVE_INFINITY
  private rounds = 0
  private isRunning = false
  private running: Promise<unknown> = Promise.resolve()
  private failures = 0
  /** What the player answered, until a round has done it */
  private answers = new Map<Slot, Choice>()
  /** The saved copies of the databases that are not the active one, as of the last round */
  private copies = new Map<Slot, string | undefined>()

  constructor(private options: Options) {}

  start() {
    const listen = (target: EventTarget, name: string, act: () => void) => {
      target.addEventListener(name, act)
      this.stops.push(() => target.removeEventListener(name, act))
    }
    listen(document, 'visibilitychange', () => this.onVisibility())
    listen(window, 'online', () => this.look(0))
    const storage = getAppStorage()
    if (storage instanceof DBCachedStorage)
      this.stops.push(storage.follow(() => this.onSave()))
    this.stops.push(followInput())
    this.look(START)
  }
  stop() {
    this.isStopped = true
    clearTimeout(this.timer)
    clearTimeout(this.waiting)
    for (const stop of this.stops.splice(0)) stop()
  }

  /**
   * A round now, as the player asks for it, and what came of it (nothing: it broke off, and what
   * the player answered is done by a later one). `isNews`: whether what comes in is told of
   */
  ask(
    choices?: ReadonlyMap<Slot, Choice>,
    isNews = true
  ): Promise<Results | undefined> {
    for (const [slot, choice] of choices ?? []) this.answers.set(slot, choice)
    return this.run(true, isNews)
  }

  private onVisibility() {
    if (document.visibilityState !== 'visible') {
      this.askAt = Number.POSITIVE_INFINITY
      // (it may be closed next)
      if (this.changedSince !== undefined) this.run()
      return
    }
    this.activeAt = Date.now()
    if (this.activeAt - this.lastRound > RECENT) {
      this.look(0)
      return
    }
    if (this.isWaiting) this.takeInLater()
    if (!this.failures && !getShown().isWaiting) this.lookOn()
  }
  private onSave() {
    const now = Date.now()
    this.changedSince ??= now
    this.changeAt = Math.min(
      now + AFTER_CHANGE,
      this.changedSince + AFTER_CHANGE_AT_MOST
    )
    this.arm()
  }
  private look(delay: number) {
    this.lookAt = Math.min(this.lookAt, Date.now() + delay)
    this.arm()
  }
  /** A round after `delay`. It asks for no news before that: they would bring it sooner, or put it off */
  private comeBack(delay: number) {
    this.askAt = Number.POSITIVE_INFINITY
    this.look(delay)
  }
  /** While all is well and the page is shown */
  private lookOn() {
    if (document.visibilityState !== 'visible') return
    const isIdle =
      !wasUsed(IDLE_AFTER) && Date.now() - this.activeAt > IDLE_AFTER
    this.askAt = Date.now() + (isIdle ? ASK_IDLE : ASK)
    this.look(EVERY)
  }
  /** (after a round that is going on) */
  private arm() {
    clearTimeout(this.timer)
    const at = Math.min(this.lookAt, this.saveAt, this.askAt)
    if (this.isStopped || this.isRunning || at === Number.POSITIVE_INFINITY)
      return
    this.timer = setTimeout(() => this.onTime(), Math.max(0, at - Date.now()))
  }
  private get saveAt() {
    return Math.max(this.changeAt, this.restsUntil)
  }
  private onTime() {
    const now = Date.now()
    const isChange = this.saveAt <= now
    if (this.lookAt <= now || (isChange && this.hasChanged())) {
      this.run()
      return
    }
    if (isChange) {
      this.changedSince = undefined
      this.changeAt = Number.POSITIVE_INFINITY
    }
    if (this.askAt <= now) void this.askForNews()
    this.arm()
  }

  /** (where Drive does not answer, the next round says so) */
  private async askForNews() {
    this.askAt = Number.POSITIVE_INFINITY
    const { rounds } = this
    const hasNews = await this.options.env.drive
      .hasNews()
      .catch(() => undefined)
    if (this.isStopped || this.rounds !== rounds || hasNews === undefined)
      return
    if (hasNews) {
      this.run()
      return
    }
    const now = Date.now()
    if (now - (getShown().syncedAt ?? 0) >= EVERY) show({ syncedAt: now })
    this.lookAt = Math.min(now + EVERY, this.lastRound + EVERY_AT_MOST)
    this.lookOn()
  }

  /** Whether a database is no longer as the last round left it, or a run found something */
  private hasChanged() {
    const { device, recent, runs } = this.options.env
    const active = device.activeSlot()
    const isDatabase = SLOTS.some((slot) => {
      const held = device.read(slot)
      if (slot !== active) return held.copy !== this.copies.get(slot)
      const last = recent.get(slot)
      return !last || isChanged(last.before, held.texts, last.byPages)
    })
    return (
      isDatabase ||
      runsIn(device.stored).some(
        (run) => runs.known.get(placeOf(run)) !== run.at
      )
    )
  }

  /** (its answer comes once the databases are done: what runs found can take longer) */
  private run(isAsked = false, isNews = true): Promise<Results | undefined> {
    return new Promise((resolve) => {
      this.running = this.running
        .then(() => this.round(isAsked, isNews, resolve))
        .then(() => resolve(undefined))
    })
  }

  private async round(
    isAsked: boolean,
    isNews: boolean,
    onDone: (databases: Results) => void
  ): Promise<void> {
    if (savesNothing()) this.stop()
    if (this.isStopped) return
    clearTimeout(this.timer)
    clearTimeout(this.waiting)
    this.isRunning = true
    this.isWaiting = false
    this.rounds++
    // (what is changed from here on is for the next one)
    this.lookAt = this.changeAt = this.askAt = Number.POSITIVE_INFINITY
    this.changedSince = undefined
    const { env, onAsked } = this.options
    const answers = new Map(this.answers)
    const began = Date.now()
    const showing = setTimeout(
      () => show({ isSyncing: true }),
      isAsked ? 0 : SHOWN_AFTER
    )
    onAsked(isAsked)
    try {
      const round = await alone(isAsked, async () => {
        const databases = await syncAll(env, answers)
        if (this.isStopped) return
        // (not one that was given while the round went on)
        for (const [slot, choice] of answers)
          if (!isOpen(databases.get(slot)) && this.answers.get(slot) === choice)
            this.answers.delete(slot)
        this.onResults(databases, isNews)
        onDone(databases)
        onAsked(false)
        await this.syncRuns(databases)
      })
      if (!round && !this.isStopped) this.look(LOOK_AGAIN)
    } catch (e) {
      if (!this.isStopped) this.onError(e)
    } finally {
      this.isRunning = false
      this.restsUntil = Date.now() + REST * (Date.now() - began)
      this.arm()
      onAsked(false)
      clearTimeout(showing)
      if (!this.isStopped) show({ isSyncing: false })
    }
  }

  private onResults(results: Results, isNews: boolean) {
    this.lastRound = Date.now()
    const { device } = this.options.env
    this.copies = new Map(SLOTS.map((slot) => [slot, device.read(slot).copy]))
    const all = [...results.values()]
    const questions = all.flatMap((result) =>
      typeof result === 'object' && 'question' in result
        ? [result.question]
        : []
    )
    const taken = all.filter(
      (result): result is Taken =>
        typeof result === 'object' && 'from' in result
    )
    const from = isNews && taken.find((result) => result.from)?.from
    if (from) this.activeAt = this.lastRound
    const isMuchGone = taken.some((result) => result.isMuchGone)
    const isReplaced = taken.some((result) => result.isReplaced)
    const told = getShown().news
    const isTold =
      told?.from === from &&
      this.lastRound - (told?.id ?? 0) < TELL_AGAIN &&
      !isMuchGone &&
      !isReplaced
    const isWaiting = all.includes('waiting')
    const hasFailed = all.includes('failed')
    const problem: Problem | undefined = all.includes('newer')
      ? 'newer'
      : all.includes('gone')
        ? 'gone'
        : hasFailed
          ? 'other'
          : undefined
    show({
      questions,
      isWaiting,
      problem,
      ...(!hasFailed && { syncedAt: this.lastRound }),
      ...(from &&
        !isTold && {
          news: { id: this.lastRound, from, isMuchGone, isReplaced },
        }),
    })
    if (isWaiting) this.takeInLater()
    if (hasFailed) this.tryAgain()
    else {
      this.failures = 0
      if (!isWaiting) this.lookOn()
    }
  }
  /** What runs found, after the databases: they are in order, whatever comes of it */
  private async syncRuns(databases: Results) {
    try {
      const { hasMore, isWaiting } = await syncRuns(this.options.env, databases)
      if (this.isStopped) return
      if (hasMore) this.comeBack(LOOK_AGAIN)
      if (isWaiting) this.takeInLater()
    } catch (e) {
      if (this.isStopped) return
      if (e instanceof DriveError) this.onError(e)
      else console.error(e)
    }
  }
  private takeInLater() {
    this.isWaiting = true
    clearTimeout(this.waiting)
    if (this.isStopped || document.visibilityState !== 'visible') return
    this.waiting = setTimeout(async () => {
      if (await this.options.env.device.isFree()) this.run()
      else this.takeInLater()
    }, FREE_AGAIN)
  }

  private onError(error: unknown) {
    this.lastRound = Date.now()
    const problem = error instanceof DriveError ? error.problem : 'other'
    if (problem === 'signin') {
      this.options.onSignedOut()
      return
    }
    if (problem === 'other') console.error(error)
    // (Drive's list was not up to date: another device removed or saved something just now)
    const isPassing = problem === 'missing' && !this.failures
    if (!isPassing) show({ problem })
    this.tryAgain(isPassing ? LOOK_AGAIN : undefined)
  }
  private tryAgain(delay = PAUSES[Math.min(this.failures, PAUSES.length - 1)]) {
    this.failures++
    this.comeBack(delay)
  }
}
