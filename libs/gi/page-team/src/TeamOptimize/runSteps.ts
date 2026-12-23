/** Whose turn it is stays up this long (ms): most turns take less than it takes to read them */
const READ_MS = 400
/** A turn this long (ms) says more: the weapon it is at, how fast it goes through builds */
const LONG_TURN_MS = 1200

/** A run's step as the bar shows it, from the run's start on: each turn is up long enough to read */
export function createShownStep<Step>(
  turnOf: (step: Step) => string,
  startTime: number
) {
  let shown: Step | undefined
  let since = startTime
  return (step: Step | undefined, now: number) => {
    const next = !!step && (!shown || turnOf(step) !== turnOf(shown))
    if (step && (!next || now - since >= READ_MS)) {
      shown = step
      if (next) since = now
    }
    return { step: shown, long: now - since >= LONG_TURN_MS }
  }
}
