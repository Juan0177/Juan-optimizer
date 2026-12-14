/** Sequential charge recovery, matching kqmsim's character cooldown queue. */
export class Cooldowns {
  private queues = new Map<string, { end: number; duration: number }[]>()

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

  /** When it is ready at `now`, the spends made later in the play (`pending`, each at its `at`) counted */
  readyAtWith(
    key: string,
    now: number,
    pending: readonly { at: number; duration: number }[]
  ) {
    const due = pending.filter((p) => p.at <= now).sort((a, b) => a.at - b.at)
    const from = due.length ? Math.min(now, due[0].at) : now
    const queue = this.active(key, from).map((c) => ({ ...c }))
    for (const p of due)
      queue.push({
        end: Math.max(p.at, queue.at(-1)?.end ?? p.at) + p.duration,
        duration: p.duration,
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
}
