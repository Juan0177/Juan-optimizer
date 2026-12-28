import type {
  PlayerSkill,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import {
  simulateWrittenAsync,
  type WrittenOptions,
  writtenPace,
  writtenSeconds,
} from '@genshin-optimizer/engine/team'
import { leftOutRuns, leftOutSummary } from './playerSkillText'
import { shownLength } from './rotationLength'

/** A timing played at a player skill */
export function withPlayerSkill(
  timing: RotationTimingSettings,
  playerSkill: PlayerSkill
): RotationTimingSettings {
  const { playerSkill: _previous, ...rest } = timing
  return playerSkill === 'pro' ? rest : { ...rest, playerSkill }
}

/** What a rotation comes out at, played at a player skill */
export interface SkillPlay {
  seconds?: number
  /** What it leaves out for coming too late: how many actions, and which */
  leftOut: { count: number; text: string }
}
export type PlayAtSkill = (
  skill: PlayerSkill,
  isCancelled: () => boolean
) => Promise<SkillPlay | undefined>

/** Plays a written rotation at a player skill, for the menu they are chosen in */
export const playAtSkill =
  (args: WrittenOptions): PlayAtSkill =>
  async (skill, isCancelled) => {
    const played = await simulateWrittenAsync(
      {
        ...args,
        timing: withPlayerSkill(args.timing, skill),
        timelineOnly: true,
        auraTimeline: undefined,
      },
      isCancelled
    )
    if (!played) return undefined
    const { count, runs } = leftOutRuns(played.sim)
    return {
      seconds: shownLength(writtenSeconds(played), writtenPace(played)),
      leftOut: {
        count,
        text: leftOutSummary(
          runs,
          (key) => args.names.find((n) => n.characterKey === key)?.name ?? key
        ),
      },
    }
  }
