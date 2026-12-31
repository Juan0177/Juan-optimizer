import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import type { ComboInvestments } from '@genshin-optimizer/gi/team-play'
import {
  comboIdentityKey,
  MAX_COMBOS,
  versionCombos,
} from '@genshin-optimizer/gi/team-play'
import { act, renderHook } from '@testing-library/react'
import type { i18n } from 'i18next'
import { describe, expect, it } from 'vitest'
import { chosenText } from './OptionPill'
import { useComboPool } from './useComboPool'
import { versionChanges } from './versionRows'

const MEMBERS: CharacterKey[] = ['Mavuika', 'Bennett', 'Citlali', 'Rosaria']
const usualCons = (k: CharacterKey) =>
  k === 'Bennett' || k === 'Rosaria' ? 6 : 0
const keyOf = (
  members: CharacterKey[],
  cons: Partial<Record<CharacterKey, number>> = {},
  sig: Partial<Record<CharacterKey, number>> = {}
) =>
  comboIdentityKey(
    members,
    (k) => cons[k] ?? usualCons(k),
    (k) => sig[k]
  )
const combosOf = (
  {
    pool = MEMBERS,
    locked = [],
    ...investments
  }: Partial<ComboInvestments> & {
    pool?: CharacterKey[]
    locked?: CharacterKey[]
  },
  existing: string[] = [keyOf(MEMBERS)]
) =>
  versionCombos({
    pool,
    locked,
    rootMembers: MEMBERS,
    mainDps: 'Mavuika',
    investments: { cons: {}, sig: {}, ...investments },
    usualCons,
    existing: new Set(existing),
  })

describe('the variants a pool of characters makes', () => {
  it('nothing but the original: nothing to make, and it is not said to exist', () => {
    expect(combosOf({})).toEqual({ combos: [], total: 0, inFamily: 0 })
  })

  it('the same members at every constellation with every weapon ticked, less those there are', () => {
    const { combos, total, inFamily } = combosOf(
      { cons: { Mavuika: [0, 1, 2] }, sig: { Mavuika: [undefined, 1] } },
      [keyOf(MEMBERS), keyOf(MEMBERS, { Mavuika: 1 })]
    )
    expect(
      combos.map(({ cons, sig, swaps }) => ({ cons, sig, swaps }))
    ).toEqual([
      { cons: {}, sig: { Mavuika: 1 }, swaps: [] },
      { cons: { Mavuika: 1 }, sig: { Mavuika: 1 }, swaps: [] },
      { cons: { Mavuika: 2 }, sig: {}, swaps: [] },
      { cons: { Mavuika: 2 }, sig: { Mavuika: 1 }, swaps: [] },
    ])
    expect({ total, inFamily }).toEqual({ total: 4, inFamily: 1 })
  })

  it('teams of the pool, those with fewer swaps first, each with what is ticked for its members', () => {
    const { combos } = combosOf({
      pool: [...MEMBERS, 'Xilonen'],
      locked: ['Mavuika', 'Citlali'],
      cons: { Xilonen: [0, 2] },
    })
    expect(combos.map((c) => [c.members.join(), c.cons.Xilonen])).toEqual([
      ['Mavuika,Bennett,Citlali,Xilonen', undefined],
      ['Mavuika,Bennett,Citlali,Xilonen', 2],
      ['Mavuika,Xilonen,Citlali,Rosaria', undefined],
      ['Mavuika,Xilonen,Citlali,Rosaria', 2],
    ])
  })

  it('a weapon ticked for a character without a signature weapon makes no team twice', () => {
    expect(combosOf({ sig: { Rosaria: [undefined, 1] } }).combos).toHaveLength(
      0
    )
  })

  it('lists the first ones of many, and says how many there are', () => {
    const every = [0, 1, 2, 3, 4, 5, 6]
    const { combos, total } = combosOf({
      cons: { Mavuika: every, Bennett: every, Citlali: every },
    })
    expect(combos).toHaveLength(MAX_COMBOS)
    expect(total).toBe(7 ** 3 - 1)
    expect(new Set(combos.map((c) => c.key)).size).toBe(MAX_COMBOS)
  })
})

describe('the pool of the Combinations window', () => {
  it('keeps what is ticked in the menus’ order, "any weapon" first, and nothing for the usual alone', () => {
    const { result } = renderHook(() =>
      useComboPool({
        rootMembers: MEMBERS,
        rootKqm: { ...defaultTeamOptKqm, constellations: {} },
        mainDps: 'Mavuika',
        familyHints: {},
      })
    )
    const usual = result.current.usualCons('Mavuika')
    const other = usual ? 0 : 2
    act(() => result.current.toggleSig('Mavuika', 1))
    act(() => result.current.toggleSig('Mavuika', 0))
    act(() => result.current.toggleCons('Mavuika', other))
    expect(result.current.investments.sig.Mavuika).toEqual([undefined, 0, 1])
    expect(result.current.investments.cons.Mavuika).toEqual(
      [usual, other].sort()
    )
    // (the last one ticked stays)
    act(() => result.current.toggleCons('Mavuika', usual))
    act(() => result.current.toggleCons('Mavuika', other))
    expect(result.current.investments.cons.Mavuika).toEqual([other])
    act(() => result.current.toggleCons('Mavuika', usual))
    act(() => result.current.toggleCons('Mavuika', other))
    expect(result.current.investments.cons.Mavuika).toBeUndefined()
    act(() => result.current.reset())
    expect(result.current.investments).toEqual({ cons: {}, sig: {} })
    expect(result.current.isChanged).toBe(false)
    // (a lock taken off or put on is a change too)
    act(() => result.current.toggleLock('Bennett'))
    expect(result.current.isChanged).toBe(true)
    act(() => result.current.toggleLock('Bennett'))
    expect(result.current.isChanged).toBe(false)
  })
})

describe('texts of a variant', () => {
  const names = {
    i18n: {
      t: (key: string, options?: string | { defaultValue?: string }) =>
        typeof options === 'string'
          ? options
          : options?.defaultValue
            ? options.defaultValue.replace(
                /{{(\w+)}}/g,
                (_, k: string) => (options as Record<string, string>)[k]
              )
            : (key.split(':').pop() ?? key),
    } as unknown as i18n,
    gender: 'F' as const,
  }
  it('what it has that the original has not', () => {
    const changes = (
      members: CharacterKey[],
      cons: Partial<Record<CharacterKey, number>> = {},
      sig: Partial<Record<CharacterKey, number>> = {}
    ) => versionChanges({ members, cons, sig }, MEMBERS, names)
    expect(changes(MEMBERS)).toEqual([])
    expect(
      changes(MEMBERS, { Mavuika: 2 }, { Mavuika: 1, Citlali: 0 })
    ).toEqual(['Mavuika C2 R1', 'Citlali no sig'])
    // (one swapped in is for the member whose slot it has, wherever that is)
    expect(
      changes(['Mavuika', 'Xilonen', 'Bennett', 'Rosaria'], { Xilonen: 2 })
    ).toEqual(['Xilonen C2 for Citlali'])
    expect(changes(['Mavuika', 'Xilonen', 'Citlali', 'Diona'])).toEqual([
      'Xilonen for Bennett',
      'Diona for Rosaria',
    ])
  })

  it('the values ticked, as their pill names them', () => {
    const options = ['C0', 'C1', 'C2', 'C3', 'C6'].map((label) => ({
      value: label,
      label,
    }))
    expect(chosenText(options, ['C0'])).toBe('C0')
    expect(chosenText(options, ['C1', 'C0'])).toBe('C0, C1')
    expect(chosenText(options, ['C0', 'C1', 'C2', 'C6'])).toBe('C0–C2, C6')
    const weapons = ['Any', 'No sig', 'R1', 'R2', 'R3'].map((label) => ({
      value: label,
      label,
    }))
    expect(chosenText(weapons, ['Any', 'No sig', 'R1'])).toBe('Any, No sig, R1')
    expect(chosenText(weapons, ['Any', 'R1', 'R2', 'R3'])).toBe('Any, R1–R3')
  })
})
