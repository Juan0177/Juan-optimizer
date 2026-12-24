import { describe, expect, it } from 'vitest'
import { tryingOrder } from './tryingOrder'

type Team = { name: string; rotation: { kind: 'library' | 'adapted' } }
const some = (kind: Team['rotation']['kind'], n: number): Team[] =>
  Array.from({ length: n }, (_, i) => ({
    name: `${kind[0]}${i + 1}`,
    rotation: { kind },
  }))
const open: Team = { name: 'open', rotation: { kind: 'library' } }

/** All the teams' names as they are tried; `short`: whether the plan is, after so many */
function tried(
  ready: number,
  adapted: number,
  short: (made: number) => boolean
) {
  const order = tryingOrder(
    [...some('library', ready), open, ...some('adapted', adapted)],
    (c) => c === open
  )
  const names: string[] = []
  while (order.left()) names.push(order.next(short(names.length))!.name)
  expect(order.next(false)).toBeUndefined()
  return names.join(' ')
}

describe('the order the teams are tried in', () => {
  it('with time for many: the open team, then an adapted one after every 4 ready', () => {
    expect(tried(10, 4, () => false)).toBe(
      'open l1 l2 l3 l4 a1 l5 l6 l7 l8 a2 l9 l10 a3 a4'
    )
  })

  it('with time for few: the first adapted one after 8 ready, then as ever', () => {
    expect(tried(14, 3, () => true)).toBe(
      'open l1 l2 l3 l4 l5 l6 l7 l8 a1 l9 l10 l11 l12 a2 l13 l14 a3'
    )
  })

  it('adapted ones fill the places of the ready ones there are not', () => {
    expect(tried(3, 3, () => true)).toBe('open l1 l2 l3 a1 a2 a3')
    expect(tried(0, 2, () => true)).toBe('open a1 a2')
  })

  it('a plan that changes on the way tries every team once', () => {
    // (short from the third on; long again after the seventh)
    expect(tried(10, 2, (n) => n >= 3 && n < 7)).toBe(
      'open l1 l2 l3 l4 l5 l6 a1 l7 l8 l9 l10 a2'
    )
    // (short once one adapted was tried: as ever)
    expect(tried(9, 2, (n) => n >= 6)).toBe(
      'open l1 l2 l3 l4 a1 l5 l6 l7 l8 a2 l9'
    )
  })
})
