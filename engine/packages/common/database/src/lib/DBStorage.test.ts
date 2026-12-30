import { copyKeyOf, DB_SLOTS, slotOfCopy } from './DBStorage'

describe('the saved copies of the databases', () => {
  it('are told apart by their keys', () => {
    expect(DB_SLOTS.map((slot) => slotOfCopy(copyKeyOf(slot)))).toEqual([
      ...DB_SLOTS,
    ])
    expect(new Set(DB_SLOTS.map(copyKeyOf)).size).toBe(10)
  })

  it.each([
    'extraDatabase_',
    'extraDatabase_0',
    'extraDatabase_11',
    'team_1',
  ])('and "%s" is none of them', (key) =>
    expect(slotOfCopy(key)).toBeUndefined())
})
