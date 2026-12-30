import type { Choice, Question } from '../sync'
import type { Slot } from '../versions'

/** Which of the two databases stay, by the slot they are in */
export type Answers = ReadonlyMap<Slot, Choice>
export type Side = Exclude<Choice, 'both'>

const OTHER = { device: 'drive', drive: 'device' } as const

export const isKept = (choice: Choice | undefined, side: Side) =>
  choice === 'both' || choice === side

const freeIn = (questions: readonly Question[]) =>
  questions[0]?.free.filter((slot) =>
    questions.every(({ free }) => free.includes(slot))
  ) ?? []
/** Whether there is a free slot for one more that moves */
export const hasRoom = (questions: readonly Question[], answers: Answers) =>
  freeIn(questions).length >
  [...answers.values()].filter((choice) => choice === 'both').length

/** `given`, and for the questions without an answer yet: both, as long as there is a free slot */
export function answersTo(questions: readonly Question[], given: Answers) {
  const answers = new Map<Slot, Choice>()
  for (const { slot } of questions)
    if (given.has(slot)) answers.set(slot, given.get(slot)!)
  for (const { slot } of questions)
    if (!answers.has(slot))
      answers.set(slot, hasRoom(questions, answers) ? 'both' : 'drive')
  return answers
}

/** Ticks one of the two, or not. One always stays, and both only where there is a free slot */
export function withTick(
  questions: readonly Question[],
  answers: Answers,
  slot: Slot,
  side: Side,
  isTicked: boolean
): Answers {
  let choice: Choice = OTHER[side]
  if (isTicked)
    choice =
      answers.get(slot) !== OTHER[side]
        ? answers.get(slot)!
        : hasRoom(questions, answers)
          ? 'both'
          : side
  return new Map(answers).set(slot, choice)
}

/** Where those from this device move to, in the order in which the sync goes through them */
export function placesOf(questions: readonly Question[], answers: Answers) {
  const free = freeIn(questions)
  const places = new Map<Slot, Slot>()
  for (const { slot } of questions) {
    const [place] = free
    if (answers.get(slot) !== 'both' || !place) continue
    places.set(slot, place)
    free.shift()
  }
  return places
}
