/** A queue that gives its items in order, the one that is `before` all others first */
export class Heap<T> {
  private readonly items: T[] = []
  constructor(private readonly before: (a: T, b: T) => boolean) {}

  get size() {
    return this.items.length
  }
  peek(): T | undefined {
    return this.items[0]
  }
  push(item: T) {
    const { items } = this
    items.push(item)
    let i = items.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (!this.before(items[i], items[parent])) break
      ;[items[i], items[parent]] = [items[parent], items[i]]
      i = parent
    }
  }
  pop(): T | undefined {
    const { items } = this
    const top = items[0]
    const last = items.pop()
    if (!items.length || last === undefined) return top
    items[0] = last
    let i = 0
    for (;;) {
      const left = 2 * i + 1
      const right = left + 1
      let first = i
      if (left < items.length && this.before(items[left], items[first]))
        first = left
      if (right < items.length && this.before(items[right], items[first]))
        first = right
      if (first === i) return top
      ;[items[i], items[first]] = [items[first], items[i]]
      i = first
    }
  }
}
