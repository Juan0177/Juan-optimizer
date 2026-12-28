import { readStored, store } from './browser'
import type { FirstOf, StepName } from './names'

const KEY = 'stellar-usage'

/**
 * What this browser remembers for the counts, and never sends: the days (UTC) of its first and last
 * visit, and what it has done
 */
interface Seen {
  first: string
  last: string
  done: StepName[]
}

const read = () => readStored<Seen>('localStorage', KEY)
const write = (seen: Seen) => store('localStorage', KEY, seen)
export const forgetSeen = () => store('localStorage', KEY, undefined)

/** Notes a visit: what it is this browser's first one of */
export function noteVisit(hadData: boolean): FirstOf[] {
  const today = new Date().toISOString().slice(0, 10)
  const seen = read()
  const firsts: FirstOf[] = []
  if (seen?.last !== today) firsts.push('day')
  if (!seen || weekOf(seen.last) !== weekOf(today)) firsts.push('week')
  if (seen?.last.slice(0, 7) !== today.slice(0, 7)) firsts.push('month')
  // (with data, but no visit noted: here since before the counts, so no newcomer)
  if (!seen && !hadData) firsts.push('ever')
  write({
    first: seen?.first ?? today,
    last: today,
    done: seen?.done ?? (hadData ? ['data', 'team', 'run', 'return'] : []),
  })
  return firsts
}

/** Whether this browser came back: there was a visit on an earlier day */
export function isBack() {
  const seen = read()
  return !!seen && seen.first !== seen.last
}

/** Notes a step: true the first time this browser takes it */
export function noteStep(step: StepName) {
  const seen = read()
  if (!seen || seen.done.includes(step)) return false
  write({ ...seen, done: [...seen.done, step] })
  return true
}

/** The week (from Monday) a day is in */
const weekOf = (day: string) =>
  Math.floor((Date.parse(day) / (24 * 60 * 60 * 1000) + 3) / 7)
