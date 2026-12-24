import type { LocationCharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import {
  savedWornBy,
  type WornBy,
  type WornByChoice,
  wornByChoice,
  wornByCount,
} from './wornBy'

const everything: WornBy = {
  showEquipped: true,
  showInventory: true,
  locations: [],
}
const saved = (
  showInventory: boolean,
  showEquipped: boolean,
  ...locations: LocationCharacterKey[]
): WornBy => ({ showInventory, showEquipped, locations })

/** As the lists read it */
const shows = (filter: WornBy, wearer: LocationCharacterKey | '') =>
  wearer
    ? filter.showEquipped || filter.locations.includes(wearer)
    : filter.showInventory

/** The presses of a player, one after another, from a list that shows everything */
function filterBy(
  ...presses: ('unequipped' | 'equipped' | LocationCharacterKey[])[]
) {
  return presses.reduce((filter, press) => {
    const choice = wornByChoice(filter)
    const change: Partial<WornByChoice> = Array.isArray(press)
      ? { equipped: false, characters: press }
      : press === 'equipped'
        ? { equipped: !choice.equipped, characters: [] }
        : { unequipped: !choice.unequipped }
    return savedWornBy({ ...choice, ...change })
  }, everything)
}

describe('whose gear a list shows', () => {
  it('is everything with nothing chosen', () => {
    expect(wornByChoice(everything)).toEqual({
      equipped: false,
      unequipped: false,
      characters: [],
    })
    expect(wornByCount(everything)).toBe(0)
  })

  it.each([
    ['only unequipped pieces', ['unequipped'], ['']],
    ['only equipped pieces', ['equipped'], ['HuTao', 'Bennett']],
    ['only a character’s', [['HuTao']], ['HuTao']],
    [
      'a character’s and unequipped ones',
      [['HuTao'], 'unequipped'],
      ['HuTao', ''],
    ],
    [
      'a character’s after the equipped ones',
      ['equipped', ['HuTao']],
      ['HuTao'],
    ],
    [
      'all equipped ones after a character’s',
      [['HuTao'], 'equipped'],
      ['HuTao', 'Bennett'],
    ],
  ] as const)('is %s', (_, presses, shown) => {
    const filter = filterBy(
      ...(presses as unknown as Parameters<typeof filterBy>)
    )
    expect(
      (['HuTao', 'Bennett', ''] as const).filter((w) => shows(filter, w))
    ).toEqual(shown)
  })

  it.each([
    [['unequipped', 'unequipped']],
    [['equipped', 'equipped']],
    [['unequipped', 'equipped']],
    [['equipped', 'unequipped']],
    [[['HuTao'], []]],
  ] as const)('is everything again after %j', (presses) => {
    expect(
      filterBy(...(presses as unknown as Parameters<typeof filterBy>))
    ).toEqual(everything)
  })

  it('keeps the unequipped ones when a character is cleared', () => {
    expect(filterBy('unequipped', ['HuTao'], [])).toEqual(saved(true, false))
  })

  it('counts each filter that is on once', () => {
    expect(wornByCount(filterBy('unequipped'))).toBe(1)
    expect(wornByCount(filterBy('equipped'))).toBe(1)
    expect(wornByCount(filterBy(['HuTao', 'Bennett']))).toBe(1)
    expect(wornByCount(filterBy(['HuTao'], 'unequipped'))).toBe(2)
    // (saved before: characters that don’t count, and nothing let through)
    expect(wornByCount(saved(true, true, 'HuTao'))).toBe(0)
    expect(wornByCount(saved(false, false))).toBe(1)
  })
})
