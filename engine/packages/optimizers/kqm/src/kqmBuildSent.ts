/** A builder's large inputs, sent once: by number, with the thing itself when it is not there yet */
export interface Sent<T> {
  id: number
  value?: T
}

/**
 * The latest `limit` things sent to a builder, by number. Kept alike on both sides, which see them
 * used in the same order: each knows what the other still has.
 */
export class Recent<T> {
  private readonly kept = new Map<number, T>()
  private readonly limit: number
  constructor(limit: number) {
    this.limit = limit
  }
  /** What number `id` is (`value` when it is not known yet) */
  use(id: number, value?: T): T | undefined {
    const known = this.kept.get(id) ?? value
    this.kept.delete(id)
    if (known === undefined) return undefined
    this.kept.set(id, known)
    if (this.kept.size > this.limit)
      this.kept.delete(this.kept.keys().next().value!)
    return known
  }
  has(id: number) {
    return this.kept.has(id)
  }
}

/** Setups and rotations a builder keeps */
export const SETUPS_SENT = 2
export const PLAYS_SENT = 12
