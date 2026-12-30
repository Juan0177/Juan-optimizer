import { packRefLists, unpackRefLists } from './refLists'

const state = (owner: string, condition: string, value: string) => ({
  owner,
  path: [owner, condition],
  value,
})
const limit = (owner: string, hits: number) => ({
  owner,
  path: [owner, 'burst'],
  hits,
})
const throughJson = <T>(data: T): T => JSON.parse(JSON.stringify(data))

describe('packRefLists', () => {
  it('writes each buff, value and list once, and gives the data back', () => {
    const data = {
      attacks: [
        { states: [state('Bennett', 'q', 'on'), state('Yelan', 'a4', '3')] },
        { states: [state('Bennett', 'q', 'on')], limits: [limit('Yelan', 2)] },
        { states: [state('Bennett', 'q', 'on'), state('Yelan', 'a4', '3')] },
      ],
    }
    const packed = packRefLists(data)
    expect(packed).toEqual({
      refs: [
        'Bennett\u0000Bennett\u0001q',
        'Yelan\u0000Yelan\u0001a4',
        'Yelan\u0000Yelan\u0001burst',
      ],
      values: ['on', '3'],
      lists: [
        [0, 0, 1, 1],
        [0, 0],
        [2, 2],
      ],
      data: {
        attacks: [
          { states: { $s: 0 } },
          { states: { $s: 1 }, limits: { $l: 2 } },
          { states: { $s: 0 } },
        ],
      },
    })
    expect(unpackRefLists(throughJson(packed))).toEqual(data)
  })

  it('writes the same whether equal lists are one object or many', () => {
    const states = [state('Bennett', 'q', 'on'), state('Yelan', 'a4', '3')]
    const snapshot = { stat: 'atk', states }
    const attack = { states, statSnapshots: [snapshot, snapshot] }
    const shared = { a: [attack, attack, { ...attack, states: [states[1]] }] }
    expect(packRefLists(shared)).toEqual(packRefLists(throughJson(shared)))
  })

  it('reads a list that many attacks share once', () => {
    let reads = 0
    const counted = {
      get owner() {
        reads++
        return 'Bennett'
      },
      path: ['Bennett', 'q'],
      value: 'on',
    }
    const states = [counted, counted]
    packRefLists(Array.from({ length: 1000 }, () => ({ states })))
    expect(reads).toBeLessThan(5)
  })

  it('makes a list that was in many places once', () => {
    const states = [state('Bennett', 'q', 'on')]
    const more = [...states, state('Yelan', 'a4', '')]
    const packed = packRefLists([{ states }, { states }, { states: more }])
    const [a, b, c] = unpackRefLists(throughJson(packed)) as {
      states: unknown[]
    }[]
    expect(c.states).toEqual(more)
    expect(a.states).toBe(b.states)
    expect(c.states[0]).toBe(a.states[0])
  })

  it('keeps lists of anything else as they are', () => {
    const odd = {
      empty: [],
      mixed: [state('Bennett', 'q', 'on'), limit('Bennett', 1)],
      longer: [{ ...state('Bennett', 'q', 'on'), extra: 1 }],
      nested: [[state('Bennett', 'q', 'on')], 'text', null, 1],
      number: [{ owner: 'Bennett', path: ['q'], value: 1 }],
    }
    const packed = packRefLists(odd)
    expect(packed.lists).toHaveLength(1)
    expect(packed.data).toEqual({
      ...odd,
      nested: [{ $s: 0 }, 'text', null, 1],
    })
    expect(unpackRefLists(throughJson(packed))).toEqual(odd)
  })

  it('leaves out the fields not kept, wherever they are', () => {
    const data = { a: 1, trace: [1], in: [{ trace: 2, b: null }] }
    const packed = packRefLists(data, (key) => key !== 'trace')
    expect(packed.data).toEqual({ a: 1, in: [{ b: null }] })
  })
})
