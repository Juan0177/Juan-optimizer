interface Charge {
  end: number
  duration: number
}

/** A cooldown that starts later than its action (gcsim's SetCDWithDelay, Chongyun's Skill 34 frames in) */
export interface LaterSpend {
  key: string
  at: number
  duration: number
  /** A Skill's: a reset before it starts cancels it */
  cancellable: boolean
}

/** Sequential charge recovery, matching kqmsim's character cooldown queue. */
export class Cooldowns {
  private queues = new Map<string, Charge[]>()
  private later: readonly LaterSpend[] = []

  constructor(private capacity: (key: string) => number = () => 1) {}

  /** Active charges at `now` without mutating the stored queue (safe for future lookahead reads) */
  private active(key: string, now: number) {
    return (this.queues.get(key) ?? []).filter((c) => c.end > now)
  }

  private queue(key: string, now: number) {
    const queue = this.active(key, now)
    this.queues.set(key, queue)
    return queue
  }

  readyAt(key: string, now: number) {
    const queue = this.active(key, now)
    return queue.length < this.capacity(key) ? now : queue[0].end
  }

  /** When it is ready at a later `now`, the cooldowns that start by then counted */
  readyAhead(key: string, now: number) {
    const due = this.later
      .filter((s) => s.key === key && s.at <= now)
      .sort((a, b) => a.at - b.at)
    if (!due.length) return this.readyAt(key, now)
    const queue = this.active(key, Math.min(now, due[0].at))
    for (const s of due)
      queue.push({
        end: Math.max(s.at, queue.at(-1)?.end ?? s.at) + s.duration,
        duration: s.duration,
      })
    const left = queue.filter((c) => c.end > now)
    return left.length < this.capacity(key) ? now : left[0].end
  }

  spend(key: string, now: number, duration: number, delay = 0) {
    const queue = this.queue(key, now)
    queue.push({
      end: Math.max(now + delay, queue.at(-1)?.end ?? now) + duration,
      duration,
    })
  }

  spendLater(spend: LaterSpend) {
    this.later = [...this.later, spend]
  }

  /** A later one's time has come: it starts unless a reset cancelled it */
  start(spend: LaterSpend, duration: number) {
    if (!this.later.includes(spend)) return
    this.later = this.later.filter((s) => s !== spend)
    this.spend(spend.key, spend.at, duration)
  }

  /** The last Skill's cooldown still to start never does: false when none is */
  cancelLater() {
    const last = this.later.filter((s) => s.cancellable).at(-1)
    if (last) this.later = this.later.filter((s) => s !== last)
    return !!last
  }

  set(key: string, now: number, duration: number) {
    this.queues.set(
      key,
      duration > 0 ? [{ end: now + duration, duration }] : []
    )
  }

  /** Restart the active recharge, preserve waiting durations, then consume ready charges. */
  restart(key: string, now: number, duration: number) {
    const queue = this.queue(key, now)
    if (queue.length) {
      queue.shift()
      queue.push({ end: now, duration })
    }
    while (queue.length < this.capacity(key)) queue.push({ end: now, duration })
    let end = now
    for (const charge of queue) {
      end += charge.duration
      charge.end = end
    }
  }

  reduce(key: string, now: number, frames: number) {
    const queue = this.queue(key, now)
    const shift = Math.min(frames, (queue[0]?.end ?? now) - now)
    for (const charge of queue) charge.end -= shift
  }

  reset(key: string, now: number, count = 1) {
    const queue = this.queue(key, now)
    queue.splice(0, count)
    let end = now
    for (const charge of queue) {
      end += charge.duration
      charge.end = end
    }
  }

  copy() {
    const copy = new Cooldowns(this.capacity)
    for (const [key, queue] of this.queues)
      copy.queues.set(
        key,
        queue.map((c) => ({ ...c }))
      )
    copy.later = this.later
    return copy
  }

  /** What is left of them at `now`: two that read the same go on the same */
  leftAt(now: number) {
    return JSON.stringify([
      [...this.queues.keys()].sort().flatMap((key) => {
        const active = this.active(key, now)
        return active.length ? [key, active] : []
      }),
      this.later,
    ])
  }
}
