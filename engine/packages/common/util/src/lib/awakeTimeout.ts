/** (a longer chain of timers runs once a minute in a tab that Chrome has had hidden for a while) */
const STEPS = 4

/**
 * A `setTimeout` for limits on what other threads do, over only after most of its time was spent
 * awake: a phone that sleeps stops those threads as well, and a plain timer is over the moment it
 * wakes, before they had a turn. Returns what stops it.
 */
export function awakeTimeout(run: () => void, ms: number): () => void {
  let left = STEPS
  let timer: ReturnType<typeof setTimeout>
  const wait = () => {
    timer = setTimeout(() => {
      if (--left) wait()
      else run()
    }, ms / STEPS)
  }
  wait()
  return () => clearTimeout(timer)
}
