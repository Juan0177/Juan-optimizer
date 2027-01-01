import { readStored, store } from './browser'
import { dayOf, firstsOf } from './firsts'
import type { FirstOf, GuestName, StepName } from './names'

const KEY = 'stellar-usage'
/** …and of the guides (guides.ts) */
const GUIDES_KEY = 'stellar-guides'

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
export function forgetSeen() {
  for (const key of [KEY, GUIDES_KEY]) store('localStorage', key, undefined)
}

/** Notes a visit: what it is this browser's first one of */
export function noteVisit(hadData: boolean): FirstOf[] {
  const today = dayOf()
  const seen = read()
  // (with data, but no visit noted: here since before the counts, so no newcomer)
  const firsts = firstsOf(seen?.last, today).filter(
    (first) => first !== 'ever' || !hadData
  )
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

/** Who looks at the guides, and whether for the first time today; `begins`: a visit does with it */
export function noteGuest(begins: boolean) {
  const today = dayOf()
  const seen = readStored<Omit<Seen, 'done'>>('localStorage', GUIDES_KEY)
  const first = seen?.first ?? today
  if (begins) store('localStorage', GUIDES_KEY, { first, last: today })
  const who: GuestName =
    (read() && 'player') || (first === today ? 'new' : 'back')
  return { who, isFirstToday: begins && seen?.last !== today }
}
