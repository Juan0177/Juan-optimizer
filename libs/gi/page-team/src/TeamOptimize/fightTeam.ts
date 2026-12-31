// juanlab: what the Stygian Onslaught page (bestTeams/stygian) plays outside a page. Stellar's own
// are in libs/gi/team-play (`fightApplications`, `cocoonEvaluations`); these add the Stygian
// opening (`stygian`), the members without Energy in the second rotation (`late`) and a Burst every
// Nth rotation (`burstEvery`), and keep the names the Stygian code and its tests use.
import { firstRotations } from '@genshin-optimizer/engine/sim'
import type {
  FightApplications,
  WrittenOptions,
} from '@genshin-optimizer/engine/team'
import {
  applicationsOf,
  cycleOf,
  playedHits,
  simulateWrittenAsync,
  writtenSeconds,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { CocoonEvaluations } from '@genshin-optimizer/gi/team-play'
import { cocoonEvaluations } from '@genshin-optimizer/gi/team-play'

export { fightTeamOf } from '@genshin-optimizer/gi/team-play'

/**
 * The evaluations of `useCocoonEvaluations`, one a step (a full evaluation of the team each):
 * `value` holds them all once every step has run, in order
 */
export const fightEvaluationSteps = cocoonEvaluations

/** Every evaluation of `fightEvaluationSteps` at once */
export function fightEvaluations(
  ...args: Parameters<typeof cocoonEvaluations>
): CocoonEvaluations {
  const { value, steps } = cocoonEvaluations(...args)
  for (const step of steps) step()
  return value
}

export type ApplicationsArgs = Pick<
  WrittenOptions,
  | 'kqm'
  | 'text'
  | 'opener'
  | 'timing'
  | 'frameData'
  | 'team'
  | 'names'
  | 'members'
  | 'database'
  | 'teamId'
  | 'gender'
  // (builds that are not the members' own: their stats, and the switches their damage is worked
  // out with, so that the first rotation's attacks carry what differs from those)
  | 'calculation'
  | 'buildConditionals'
  | 'burstEvery'
>

/**
 * `useRotationApplications` outside a page: the rotation played at its steady pace and, after
 * `pause`, its first one from no energy. Nothing to play, or cancelled: undefined. Throws when it
 * cannot be played. juanlab, `stygian` (the Stygian Onslaught page only): the first rotation from no
 * Energy loses a written opener's Bursts too (`stygianOpening`), and its own Swirls count against
 * the Glacial Wolf's ward (`FightCycle.opening`); 'asWritten': its opener's are played, only those
 * that take no Energy are there. `late`: members with no Energy for their Burst in
 * the second rotation either: the opening is then both
 */
export async function playedApplications(
  args: ApplicationsArgs,
  isCancelled: () => boolean,
  pause?: () => Promise<void>,
  stygian: boolean | 'asWritten' = false,
  late: readonly CharacterKey[] = []
): Promise<FightApplications | undefined> {
  const stygianOpening = stygian === true
  const played = await simulateWrittenAsync(
    {
      ...args,
      stygianOpening,
      openerWarning: (warning) => warning,
      // (applications only: a few samples are enough)
      samples: 4,
    },
    isCancelled
  )
  if (isCancelled()) return undefined
  const sim = played?.sim
  if (!sim || sim.frames <= 0) return undefined
  // (a Burst every Nth rotation: what is applied over all those counted, not the last alone)
  const all = (args.burstEvery && played.counted?.sim) || sim
  const base: FightApplications = {
    ...applicationsOf(all.hits, all.frames, all.start, all),
    played: {
      seconds: sim.frames / 60,
      hits: playedHits(sim.hits, sim.start, sim.frames),
    },
  }
  await pause?.()
  if (isCancelled()) return undefined
  const opening = await simulateWrittenAsync(
    {
      ...args,
      openerWarning: (warning) => warning,
      samples: 4,
      repeats: 1,
      keep: 'all',
      ...(late.length
        ? {
            // (the first rotation, a written opener or not, and the next one without theirs)
            timing: { ...args.timing, rotations: 2, countOpener: true },
            zeroEnergy: true,
            burstEvery: {
              ...args.burstEvery,
              ...Object.fromEntries(late.map((k) => [k, 2])),
            },
          }
        : {
            timing: { ...args.timing, rotations: 0 },
            startingEmpty: 'first' as const,
          }),
      stygianOpening,
    },
    isCancelled
  )
  if (isCancelled()) return undefined
  // (counted from the first rotation: one at its steady pace too, for what follows that one)
  const steady =
    firstRotations(args.timing) !== undefined
      ? await simulateWrittenAsync(
          {
            ...args,
            timing: { ...args.timing, rotations: 0 },
            openerWarning: (warning) => warning,
            samples: 4,
            stygianOpening,
          },
          isCancelled
        )
      : undefined
  if (isCancelled()) return undefined
  const steadyPart: Pick<FightApplications, 'steady'> =
    steady?.sim && steady.sim.frames > 0
      ? {
          steady: {
            attacks: steady.attacks,
            seconds: writtenSeconds(steady) ?? steady.sim.frames / 60,
            hits: playedHits(
              steady.sim.hits,
              steady.sim.start,
              steady.sim.frames
            ),
          },
        }
      : {}
  const span = opening?.sim && opening.sim.start + opening.sim.frames
  if (!opening?.sim || !opening.attacks || !span || span <= 0)
    return { ...base, ...steadyPart }
  const { cycle } = applicationsOf(opening.sim.hits, span, 0, opening.sim)
  // (the first rotation from no Energy as played, nothing left over from one before)
  const empty = cycleOf(opening.sim.hits, span, 0, opening.sim, true)
  return {
    ...base,
    ...steadyPart,
    ...(empty && { firstCycle: { ...base.firstCycle, empty } }),
    ...(!!stygian &&
      base.cycle &&
      cycle && {
        cycle: {
          ...base.cycle,
          opening: { seconds: cycle.seconds, swirls: cycle.swirls },
        },
      }),
    opening: {
      attacks: opening.attacks,
      seconds: span / 60,
      hits: playedHits(opening.sim.hits, 0, span),
    },
  }
}
