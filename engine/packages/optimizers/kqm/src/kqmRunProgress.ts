import type { KqmStage, KqmStep } from './kqmTypes'

const STAGES: readonly KqmStage[] = ['find', 'improve', 'rank', 'check']
const IMPROVE = STAGES.indexOf('improve')
/** Where each stage starts on a run's line, then the end: as Quick and Full runs spend their time */
const QUICK = [0, 0.45, 0.67, 0.71, 0.98]
const FULL = [0, 0.2, 0.7, 0.87, 0.98]
/** A run that ranks nothing: its rounds only */
const ROUNDS_ONLY = [0, 0.6, 0.98, 0.98, 0.98]

/**
 * How far a run is. How many rounds and passes it takes to settle is not known before it does:
 * each part covers a share of what is left of its stage, and a stage once left never comes back.
 */
export function createKqmRunProgress({
  full,
  ranks,
  members,
  settling = () => false,
  onStep,
}: {
  full: boolean
  ranks: boolean
  /** How many get a build in a round */
  members: number
  /**
   * Whether a full run is still settling on its contenders: what it ranks and checks then only
   * improves the builds, it ranks everything after that
   */
  settling?: () => boolean
  onStep: (
    step: Omit<KqmStep, 'tried' | 'best'>
  ) => void | Promise<void> | undefined
}) {
  const starts = ranks ? (full ? FULL : QUICK) : ROUNDS_ONLY
  let at = 0
  let from = 0
  let to = 0
  let shown = 0
  /** Parts still to come while a full run settles: a ranking, its check and a round with everything */
  const toSettle = (stage: KqmStage, expected: number) =>
    stage === 'rank'
      ? 4
      : stage === 'check'
        ? 3
        : stage === 'improve'
          ? expected + 2 * members
          : expected
  return {
    /** The next part, one of `expected` like it still to come in its stage */
    begin(stage: KqmStage, expected: number) {
      const early = settling()
      const wanted = STAGES.indexOf(stage)
      const next = Math.max(at, early ? Math.min(wanted, IMPROVE) : wanted)
      from = next === at ? to : starts[next]
      at = next
      const parts = early ? toSettle(stage, expected) : expected
      to = from + (starts[at + 1] - from) / parts
    },
    /** Reports the part, `done` of it (0 to 1) behind it */
    report(
      step: Pick<KqmStep, 'characterKey' | 'found' | 'count'> = {},
      done = 0
    ) {
      shown = Math.max(shown, from + (to - from) * done)
      return onStep({
        ...step,
        stage: STAGES[at],
        progress: shown,
        covers: to - shown,
      })
    },
    /** Whether the first rankings are in */
    checking: () => STAGES[at] === 'check',
  }
}
