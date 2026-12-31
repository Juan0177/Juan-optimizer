import type { RotationTimingSettings } from '@genshin-optimizer/engine/sim'
import { withPing, withSwapFrames } from '@genshin-optimizer/engine/sim'
import type { TeamLinkTeam } from './types'

/** How a link's rotation is played, as the team's own timing settings say it */
export function teamLinkTiming({
  pingMs,
  swapFrames,
  rotations,
  countOpener,
  playerSkill,
}: NonNullable<TeamLinkTeam['rotation']>): RotationTimingSettings {
  const usual: RotationTimingSettings = { edits: {} }
  const swapped =
    swapFrames !== undefined
      ? withSwapFrames(usual, swapFrames)
      : pingMs !== undefined
        ? withPing(usual, pingMs)
        : usual
  return {
    ...swapped,
    ...(rotations && { rotations, ...(countOpener && { countOpener }) }),
    ...(playerSkill && { playerSkill }),
  }
}
