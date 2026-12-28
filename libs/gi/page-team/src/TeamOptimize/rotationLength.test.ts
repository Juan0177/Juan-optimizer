import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import { siteDecimal } from './format'
import {
  firstLength,
  firstRotationNote,
  paceInfo,
  shownField,
  shownLength,
} from './rotationLength'
import { rotationTimeReadout } from './useTeamOpt'

const t = ((_: string, o: { defaultValue: string }) =>
  o.defaultValue.replace(/\{\{(\w+)\}\}/g, (_m, k) =>
    String((o as Record<string, unknown>)[k])
  )) as unknown as TFunction
// juanlab: the first rotation's length is written as the site's language writes decimals
const dec = (text: string) => text.replace('.', siteDecimal(0.5)[1])
const pace = { first: 16.55, loop: 21.1667, field: { HuTao: 11.2 } }

describe('the length of a rotation counted from the start of the fight', () => {
  it('is that of the ones after the first', () => {
    expect(shownLength(20.4, pace)).toBe(21.2)
    expect(shownLength(20.4)).toBe(20.4)
    expect(shownLength(undefined, pace)).toBe(21.2)
    expect(shownLength(undefined)).toBeUndefined()
  })
  it('says how long the first one is, unless it is as long', () => {
    expect(firstLength(pace)).toBe(dec('16.6'))
    expect(paceInfo(t, pace)).toContain(
      `${dec('16.6')} s, the ones after it ${dec('21.2')} s`
    )
    expect(firstRotationNote(t, pace)).toBe(`First rotation ${dec('16.6')}s`)
    const even = { first: 21.17, loop: 21.1667 }
    expect(firstLength(even)).toBeUndefined()
    expect(paceInfo(t, even)).toBeFalsy()
    expect(firstRotationNote(t, even)).toBeUndefined()
  })
  it('has the field times that add up to it', () => {
    const fieldTime = { HuTao: 10.1 }
    expect(shownField({ pace, fieldTime })).toEqual({ HuTao: 11.2 })
    expect(shownField({ fieldTime })).toEqual({ HuTao: 10.1 })
  })
  it('stands on the rotation’s line as measured, not to be typed over', () => {
    expect(rotationTimeReadout(20.4, undefined, undefined, pace)).toEqual({
      value: 21.2,
      played: true,
      pace,
    })
    expect(rotationTimeReadout(20.4, undefined)).toMatchObject({
      value: 20.4,
      played: false,
    })
  })
})
