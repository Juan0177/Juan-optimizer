/** juanlab: the roll standard of a search's TC builds, as picked in the roll selector */
import { allKqmStandardKeys } from '@genshin-optimizer/gi/consts'
import { kqmStandardOf, sameKqmStandard } from '@genshin-optimizer/gi/solver'
import { describe, expect, it } from 'vitest'
import {
  defaultRollChoice,
  exceedsMain,
  rollChoiceKey,
  rollChoiceStandard,
  standardRolls,
} from './rollChoice'
import type { MainRolls } from './usefulRolls'

const main28: MainRolls = {
  rolls: 28,
  raw: 28,
  clamped: false,
  useful: ['critRate_', 'critDMG_', 'hp_', 'eleMas'],
}

describe('rollChoice', () => {
  it.each(
    allKqmStandardKeys
  )('%s is the standard KQM TC’s own entry gives', (key) => {
    expect(rollChoiceStandard({ kind: 'standard', key }, main28)).toBe(
      kqmStandardOf(key)
    )
  })

  it('Come il main is Custom with the main’s rolls', () => {
    expect(
      sameKqmStandard(
        rollChoiceStandard({ kind: 'main' }, main28),
        kqmStandardOf({ rolls: 28 })
      )
    ).toBe(true)
  })

  it('a custom number stays in 10-45', () => {
    expect(
      standardRolls(
        rollChoiceStandard({ kind: 'custom', rolls: 99 }, main28),
        4
      )
    ).toBe(45)
    expect(
      standardRolls(rollChoiceStandard({ kind: 'custom', rolls: 3 }, main28), 4)
    ).toBe(10)
  })

  it('counts a standard’s useful rolls', () => {
    // the tiers' pieces summed; KQMS: 20 placed freely and 2 fixed on each useful stat
    expect(standardRolls('casual', 4)).toBe(20)
    expect(standardRolls('good', 4)).toBe(31)
    expect(standardRolls('great', 4)).toBe(36)
    expect(standardRolls('top', 4)).toBe(45)
    expect(standardRolls('perfect', 4)).toBe(45)
    expect(standardRolls('kqms', 4)).toBe(28)
    expect(standardRolls('kqms', 2)).toBe(24)
  })

  it('an unbuilt main starts from the team’s KQM standard and cannot choose Come il main', () => {
    expect(defaultRollChoice(undefined, 'great')).toEqual({
      kind: 'standard',
      key: 'great',
    })
    expect(defaultRollChoice(undefined, kqmStandardOf({ rolls: 33 }))).toEqual({
      kind: 'custom',
      rolls: 33,
    })
    expect(() => rollChoiceStandard({ kind: 'main' }, undefined)).toThrow(
      'The main has no build of its own.'
    )
    expect(defaultRollChoice(main28, 'great')).toEqual({ kind: 'main' })
  })

  it('takes the number of a Custom team standard with more set, or its own rolls’ sum', () => {
    expect(
      defaultRollChoice(undefined, { rolls: 30, liners: 3 } as const)
    ).toEqual({ kind: 'custom', rolls: 30 })
    expect(
      defaultRollChoice(undefined, { subs: { critRate_: 12, critDMG_: 14 } })
    ).toEqual({ kind: 'custom', rolls: 26 })
  })

  it('keeps the sum of a team’s own rolls in 10-45', () => {
    expect(
      defaultRollChoice(undefined, { subs: { critRate_: 30, critDMG_: 30 } })
    ).toEqual({ kind: 'custom', rolls: 45 })
    expect(defaultRollChoice(undefined, { subs: { critRate_: 2 } })).toEqual({
      kind: 'custom',
      rolls: 10,
    })
  })

  it('always warns for Perfect: its rolls are the highest, the main’s average', () => {
    const main45: MainRolls = { ...main28, rolls: 45, raw: 45 }
    expect(exceedsMain({ kind: 'standard', key: 'perfect' }, main45)).toBe(true)
    expect(exceedsMain({ kind: 'standard', key: 'top' }, main45)).toBe(false)
  })

  it('warns only when the choice gives more useful rolls than the main has', () => {
    expect(exceedsMain({ kind: 'standard', key: 'top' }, main28)).toBe(true) // 45 > 28
    expect(exceedsMain({ kind: 'standard', key: 'casual' }, main28)).toBe(false) // 20
    expect(exceedsMain({ kind: 'custom', rolls: 28 }, main28)).toBe(false)
    expect(exceedsMain({ kind: 'main' }, main28)).toBe(false)
    expect(exceedsMain({ kind: 'standard', key: 'top' }, undefined)).toBe(false)
  })

  it('results made with another choice are stale', () => {
    expect(rollChoiceKey({ kind: 'main' }, main28)).not.toBe(
      rollChoiceKey({ kind: 'custom', rolls: 28 }, main28)
    )
    expect(rollChoiceKey({ kind: 'main' }, main28)).not.toBe(
      rollChoiceKey({ kind: 'main' }, { ...main28, rolls: 30 })
    )
  })
})
