import type { Question } from '../sync'
import type { Slot } from '../versions'
import {
  type Answers,
  answersTo,
  hasRoom,
  placesOf,
  type Side,
  withTick,
} from './answers'

/** The questions of these slots, with these free */
const asked = (slots: Slot[], ...free: Slot[]) =>
  slots.map((slot) => ({ slot, free }) as unknown as Question)
const none: Answers = new Map()

it('keeps both at first, as long as there are free slots', () => {
  const questions = asked([1, 3, 4], 2, 5)
  const answers = answersTo(questions, none)
  expect([...answers]).toEqual([
    [1, 'both'],
    [3, 'both'],
    [4, 'drive'],
  ])
  expect([...placesOf(questions, answers)]).toEqual([
    [1, 2],
    [3, 5],
  ])
  expect([...answersTo(asked([1, 2]), none).values()]).toEqual([
    'drive',
    'drive',
  ])
})

it('gives a slot to those that move, in their order', () => {
  const questions = asked([1, 3, 4], 2, 5, 6)
  const answers = new Map([
    [4, 'both'],
    [1, 'device'],
    [3, 'both'],
  ]) as Answers
  expect([...placesOf(questions, answers)]).toEqual([
    [3, 2],
    [4, 5],
  ])
})

it('counts as free only what was free for each question', () => {
  const questions = [...asked([1], 2, 5), ...asked([3], 5)]
  expect([...placesOf(questions, answersTo(questions, none))]).toEqual([[1, 5]])
})

describe('a tick', () => {
  const questions = asked([1, 3], 2)
  const ticked = (
    answers: [Slot, string][],
    slot: Slot,
    side: Side,
    isTicked: boolean
  ) => [
    ...withTick(
      questions,
      new Map(answers) as Answers,
      slot,
      side,
      isTicked
    ).values(),
  ]

  it('taken off leaves the other one', () => {
    const answers: [Slot, string][] = [
      [1, 'both'],
      [3, 'drive'],
    ]
    expect(ticked(answers, 1, 'device', false)).toEqual(['drive', 'drive'])
    expect(ticked(answers, 1, 'drive', false)).toEqual(['device', 'drive'])
    // (one always stays)
    expect(ticked(answers, 3, 'drive', false)).toEqual(['both', 'device'])
  })

  it('added keeps both, or where no slot is free only this one', () => {
    const one: [Slot, string][] = [
      [1, 'drive'],
      [3, 'drive'],
    ]
    expect(ticked(one, 3, 'device', true)).toEqual(['drive', 'both'])
    const full: [Slot, string][] = [
      [1, 'both'],
      [3, 'drive'],
    ]
    expect(hasRoom(questions, new Map(full) as Answers)).toBe(false)
    expect(ticked(full, 3, 'device', true)).toEqual(['both', 'device'])
    expect(ticked(full, 1, 'device', true)).toEqual(['both', 'drive'])
  })
})

it('keeps what the player ticked when another question comes up', () => {
  const given: Answers = new Map([[1, 'device']])
  expect([...answersTo(asked([1, 2], 3), given)]).toEqual([
    [1, 'device'],
    [2, 'both'],
  ])
  expect([...answersTo(asked([2], 3), given)]).toEqual([[2, 'both']])
})
