import {
  DBCachedStorage,
  getAppStorage,
} from '@genshin-optimizer/common/database'
import { savesNothing } from './device'
import { DriveError } from './drive'
import { hasSameData } from './entries'
import { followInput } from './inUse'
import { getShown, type Problem, show } from './shown'
import {
  type Choice,
  type Env,
  type SlotResult,
  syncAll,
  type Taken,
} from './sync'
import { SLOTS, type Slot } from './versions'

/*
 * When a round of the sync runs: as the page opens and each time it is shown again, a few seconds
 * after a change, and each minute while it is shown. One tab at a time: the others see its changes
 * as they see any it makes.
 */

const LOCK = 'stellar-drive'
const START = 1_000
const EVERY = 60_000
/** Shown again so soon after a round, it needs none */
const RECENT = 15_000
/** Rounds wait for a pause in the changes, but not for ever */
const AFTER_CHANGE = 5_000
const AFTER_CHANGE_AT_MOST = 30_000
/** Another tab has its round now, or something is to be taken in later: looked at again */
const LOOK_AGAIN = 3_000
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
  /** Looks for a moment to take in what waits */
  private waiting: ReturnType<typeof setTimeout> | undefined
  /** When the next round is due anyway, and when for a change made here */
  private lookAt = Number.POSITIVE_INFINITY
  private changeAt = Number.POSITIVE_INFINITY
  private changedSince: number | undefined
  private lastRound = Number.NEGATIVE_INFINITY
  private running: Promise<unknown> = Promise.resolve()
  private failures = 0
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

  /** A round now, as the player asks for it, and what came of it (nothing: it broke off) */
  ask(choices?: ReadonlyMap<Slot, Choice>): Promise<Results | undefined> {
    return this.run(true, choices)
  }

  private onVisibility() {
    const isShown = document.visibilityState === 'visible'
    if (!isShown) {
      // (it may be closed next)
      if (this.changedSince !== undefined) this.run()
    } else if (Date.now() - this.lastRound > RECENT) this.look(0)
    else if (getShown().isWaiting) this.takeInLater()
    else this.look(EVERY)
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
  private arm() {
    clearTimeout(this.timer)
    const at = Math.min(this.lookAt, this.changeAt)
    if (this.isStopped || at === Number.POSITIVE_INFINITY) return
    this.timer = setTimeout(
      () => {
        if (this.lookAt <= Date.now() || this.hasChanged()) {
          this.run()
          return
        }
        this.changedSince = undefined
        this.changeAt = Number.POSITIVE_INFINITY
        this.arm()
      },
      Math.max(0, at - Date.now())
    )
  }

  /** Whether a database is no longer as the last round left it */
  private hasChanged() {
    const { device, recent } = this.options.env
    const active = device.activeSlot()
    return SLOTS.some((slot) => {
      const held = device.read(slot)
      if (slot !== active) return held.copy !== this.copies.get(slot)
      const last = recent.get(slot)
      return !last || !hasSameData(held.texts, last.before)
    })
  }

  private run(isAsked = false, choices?: ReadonlyMap<Slot, Choice>) {
    const round = this.running.then(() => this.round(isAsked, choices))
    this.running = round
    return round
  }

  private async round(
    isAsked: boolean,
    choices?: ReadonlyMap<Slot, Choice>
  ): Promise<Results | undefined> {
    if (savesNothing()) this.stop()
    if (this.isStopped) return undefined
    clearTimeout(this.timer)
    clearTimeout(this.waiting)
    // (what is changed from here on is for the next one)
    this.lookAt = this.changeAt = Number.POSITIVE_INFINITY
    this.changedSince = undefined
    const { env, onAsked } = this.options
    const showing = setTimeout(
      () => show({ isSyncing: true }),
      isAsked ? 0 : SHOWN_AFTER
    )
    onAsked(isAsked)
    try {
      const results = await alone(isAsked, () => syncAll(env, choices))
      if (this.isStopped) return undefined
      if (results) this.onResults(results.done)
      else this.look(LOOK_AGAIN)
      return results?.done
    } catch (e) {
      if (!this.isStopped) this.onError(e)
      return undefined
    } finally {
      onAsked(false)
      clearTimeout(showing)
      if (!this.isStopped) show({ isSyncing: false })
    }
  }

  private onResults(results: Results) {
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
    const from = taken.find((result) => result.from)?.from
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
      ...(from && {
        news: {
          id: this.lastRound,
          from,
          isMuchGone: taken.some(({ isMuchGone }) => isMuchGone),
          isReplaced: taken.some(({ isReplaced }) => isReplaced),
        },
      }),
    })
    if (isWaiting) this.takeInLater()
    if (hasFailed) this.tryAgain()
    else {
      this.failures = 0
      // (a question is asked once more only when the page is shown again: each time Drive's is read)
      if (
        !isWaiting &&
        !questions.length &&
        document.visibilityState === 'visible'
      )
        this.look(EVERY)
    }
  }
  /** (nothing is asked of Drive before there is such a moment) */
  private takeInLater() {
    clearTimeout(this.waiting)
    if (this.isStopped || document.visibilityState !== 'visible') return
    this.waiting = setTimeout(async () => {
      if (await this.options.env.device.isFree()) this.look(0)
      else this.takeInLater()
    }, LOOK_AGAIN)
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
    this.look(delay)
  }
}
