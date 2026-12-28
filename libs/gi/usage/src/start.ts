import type { EarlyProblem } from './early'
import { watchProblems } from './problems'
import type { UsageOptions } from './visit'
import { startVisits, stopVisits } from './visit'

let unwatch: (() => void) | undefined

/** Starts counting this visit and watching for errors: once, before the app is drawn */
export function startUsage(options: UsageOptions, early?: EarlyProblem[]) {
  stopUsage()
  startVisits(options)
  unwatch = watchProblems(early)
}

export function stopUsage() {
  unwatch?.()
  unwatch = undefined
  stopVisits()
}
