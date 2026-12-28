import { Heap } from './heap'

describe('Heap', () => {
  it('gives its items in order, whenever they were added', () => {
    const heap = new Heap<number>((a, b) => a < b)
    const add = (...items: number[]) => {
      for (const item of items) heap.push(item)
    }
    add(5, 1, 4, 1, 9, 2)
    expect(heap.peek()).toBe(1)
    expect([heap.pop(), heap.pop(), heap.pop()]).toEqual([1, 1, 2])
    add(3, 0, 7)
    expect(heap.size).toBe(6)
    const rest: number[] = []
    while (heap.size) rest.push(heap.pop()!)
    expect(rest).toEqual([0, 3, 4, 5, 7, 9])
  })

  it('has nothing to give when it is empty', () => {
    const heap = new Heap<string>((a, b) => a < b)
    expect(heap.pop()).toBeUndefined()
    expect(heap.peek()).toBeUndefined()
    heap.push('a')
    expect(heap.pop()).toBe('a')
    expect(heap.size).toBe(0)
  })
})
