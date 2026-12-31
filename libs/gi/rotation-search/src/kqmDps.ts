import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'

/** A KQM result's team DPS, as the KQM tab shows it */
export const kqmResultDps = (result: KqmResult) => {
  const time = result.played?.rotationTime
  return time ? result.after.total / time : 0
}

/**
 * A KQM result's team DPS over its rotation's exact time, as a rotation search plays rotations: its
 * builds' are then compared with those found for other rotations without the 0.1 s rounding. A play
 * without a time of its own is at the team's rotation time (`teamTime`)
 */
export const kqmExactDps = (result: KqmResult, teamTime?: number) => {
  const time =
    result.played?.exactTime ?? result.played?.rotationTime ?? teamTime
  return time ? result.after.total / time : 0
}
