import type { SimBuffOwner } from './types'

type BuffRef = { owner: SimBuffOwner; path: string[] }
type BuffState = BuffRef & { value: string }
type BuffOff = BuffRef & { hits: number }

/**
 * The lists of buff states attacks, their snapshots and their reaction contributors take, one
 * object for each distinct list: attacks are compared by their lists' numbers, not by the lists
 */
export class StateLists {
  private readonly entries: Map<string, BuffState>[]
  private readonly turnedOff: BuffOff[]
  private readonly lists = new Map<string, BuffState[] | BuffOff[]>()
  private readonly numbers = new Map<object, number>()

  constructor(private readonly refs: readonly BuffRef[]) {
    this.entries = refs.map(() => new Map())
    this.turnedOff = refs.map(({ owner, path }) => ({ owner, path, hits: 0 }))
  }

  /** The `taken` buffs (their places among the buffs) as `values` has them */
  on(taken: readonly number[], values: readonly string[]): BuffState[] {
    let key = 'on'
    for (const i of taken) key += `|${i}=${values[i]}`
    return this.shared(key, () => taken.map((i) => this.entry(i, values[i])))
  }

  /** The `taken` buffs turned off */
  off(taken: readonly number[]): BuffOff[] {
    return this.shared(`off|${taken.join('|')}`, () =>
      taken.map((i) => this.turnedOff[i])
    )
  }

  /** A list's number: the same for the same states (undefined: not a list from here) */
  numberOf(list: object | undefined) {
    return list && this.numbers.get(list)
  }

  private entry(i: number, value: string) {
    let entry = this.entries[i].get(value)
    if (!entry) {
      const { owner, path } = this.refs[i]
      this.entries[i].set(value, (entry = { owner, path, value }))
    }
    return entry
  }

  private shared<T extends BuffState[] | BuffOff[]>(
    key: string,
    list: () => T
  ) {
    let found = this.lists.get(key) as T | undefined
    if (!found) {
      this.lists.set(key, (found = list()))
      this.numbers.set(found, this.numbers.size)
    }
    return found
  }
}
