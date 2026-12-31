/** The calls of an agent that are running, for the page to show and to stop */
interface Work {
  progress: number
  stop: () => void
}

const works = new Set<Work>()
const listeners = new Set<() => void>()
let shown: { count: number; progress: number } | undefined

/** Told only as something is seen to change: a call tells its progress twice a second */
function look() {
  const progress = works.size
    ? Math.round(
        ([...works].reduce((sum, work) => sum + work.progress, 0) /
          works.size) *
          100
      )
    : 0
  if (works.size === (shown?.count ?? 0) && progress === shown?.progress) return
  shown = works.size ? { count: works.size, progress } : undefined
  for (const listener of listeners) listener()
}

export const agentWork = {
  start(stop: () => void) {
    const work: Work = { progress: 0, stop }
    works.add(work)
    look()
    return {
      progress(progress: number) {
        work.progress = progress
        look()
      },
      end() {
        works.delete(work)
        look()
      },
    }
  },
  stopAll() {
    for (const { stop } of works) stop()
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
  now: () => shown,
}
