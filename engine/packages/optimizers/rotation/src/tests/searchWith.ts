import type { RotationScore } from '../rotationCandidate'
import type { RotationSearchJob } from '../rotationRules'
import { searchRotations } from '../rotationSearch'
import type { RotationPlay } from '../rotationSearchPool'

/** Searches with a made-up player, for so many plays; what it played, in that order */
export async function searchWith(
  score: (play: RotationPlay) => RotationScore | undefined,
  {
    job,
    ...options
  }: Partial<Omit<Parameters<typeof searchRotations>[0], 'job'>> & {
    job: Omit<RotationSearchJob, 'base'> & { base?: RotationScore }
  }
) {
  const plays: RotationPlay[] = []
  const result = await searchRotations({
    job: { ...job, base: job.base ?? score({ text: job.starts[0] })! },
    player: {
      threads: () => 4,
      play: async (play) => {
        plays.push(play)
        return score(play)
      },
    },
    deadline: Number.POSITIVE_INFINITY,
    plays: 250,
    ...options,
  })
  return { ...result, plays }
}
