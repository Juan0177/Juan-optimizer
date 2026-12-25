/**
 * Something that happens at a frame: of those at the same one the lower `priority` first (native
 * queues run enemy tasks, character tasks, then core tasks each frame), then the older
 */
export interface SimEvent {
  t: number
  priority: number
  seq: number
  run: (t: number) => void
}

const isAfter = (a: SimEvent, b: SimEvent) =>
  a.t !== b.t
    ? a.t > b.t
    : a.priority !== b.priority
      ? a.priority > b.priority
      : a.seq > b.seq

/** What is to happen, in order: many come up between two of a play's frames, and few of them soon */
export function createEventQueue() {
  /** The next one last */
  const list: SimEvent[] = []
  let seq = 0
  const place = (event: SimEvent) => {
    let from = 0
    let to = list.length
    while (from < to) {
      const mid = (from + to) >> 1
      if (isAfter(list[mid], event)) from = mid + 1
      else to = mid
    }
    list.splice(from, 0, event)
  }
  return {
    add(t: number, run: SimEvent['run'], priority: number) {
      const event = { t, priority, seq: seq++, run }
      place(event)
      return event
    },
    /** Moves one that is still to happen `by` frames later (one that has happened stays as it was) */
    delay(event: SimEvent, by: number) {
      const at = list.indexOf(event)
      if (at >= 0) list.splice(at, 1)
      event.t += by
      if (at >= 0) place(event)
    },
    /** The frame of the next one (none: never) */
    nextAt: () => list.at(-1)?.t ?? Number.POSITIVE_INFINITY,
    /** Takes the next one out if it is before `t` (`inclusive`: or at `t`) */
    takeUntil(t: number, inclusive: boolean) {
      const next = list.at(-1)
      if (!next || (inclusive ? next.t > t : next.t >= t)) return undefined
      return list.pop()
    },
  }
}
