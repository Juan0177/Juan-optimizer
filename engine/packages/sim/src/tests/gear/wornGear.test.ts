/** What a play asked of the gear worn (`GearAnswers`), told of another gear (`playsAs`, `otherAnswers`) */
import { describe, expect, it } from 'vitest'
import {
  type GearAnswers,
  otherAnswers,
  playsAs,
  type TeamGear,
} from '../../wornGear'

const gear: TeamGear = {
  Bennett: {
    weapon: 'SacrificialSword',
    refinement: 3,
    sets: { NoblesseOblige: 4, Instructor: 2 },
  },
}
const asked = (own: Record<string, boolean | number>): GearAnswers => ({
  Bennett: own,
})

describe('gear answers', () => {
  it.each<[question: string, answer: boolean | number]>([
    ['SacrificialSword', true],
    ['FavoniusSword', false],
    ['NoblesseOblige#4', true],
    ['Instructor#4', false],
    ['Instructor#2', true],
    ['ThunderingFury#2', false],
    ['SacrificialSword!', true],
    ['FavoniusSword!', false],
    ['NoblesseOblige#4!', true],
    ['Instructor#4!', false],
    ['SacrificialSword@', 3],
  ])('%s is %s', (question, answer) => {
    const other = typeof answer === 'number' ? answer + 1 : !answer
    // (twice: a question is taken apart once)
    for (let i = 0; i < 2; i++) {
      expect(playsAs(asked({ [question]: answer }), gear)).toBe(true)
      expect(otherAnswers(asked({ [question]: answer }), gear)).toEqual([])
      expect(playsAs(asked({ [question]: other }), gear)).toBe(false)
      expect(otherAnswers(asked({ [question]: other }), gear)).toEqual([
        ['Bennett', question, answer],
      ])
    }
  })

  it('have nothing to say of the refinement of a weapon that is not held', () => {
    expect(playsAs(asked({ 'FavoniusSword@': 5 }), gear)).toBe(true)
    expect(playsAs({ Fischl: { 'TheStringless@': 1 } }, gear)).toBe(true)
  })

  it('are all no for a member without gear', () => {
    expect(playsAs({ Fischl: { TheStringless: false } }, gear)).toBe(true)
    expect(playsAs({ Fischl: { TheStringless: true } }, gear)).toBe(false)
    expect(playsAs({ Fischl: { 'NoblesseOblige#4': true } }, gear)).toBe(false)
  })

  it('differ when any one of them does', () => {
    const same = { SacrificialSword: true, 'NoblesseOblige#4': true }
    expect(playsAs(asked({ ...same, 'SacrificialSword@': 3 }), gear)).toBe(true)
    expect(playsAs(asked({ ...same, 'SacrificialSword@': 5 }), gear)).toBe(
      false
    )
    expect(
      playsAs({ ...asked(same), Fischl: { TheStringless: true } }, gear)
    ).toBe(false)
  })
})
