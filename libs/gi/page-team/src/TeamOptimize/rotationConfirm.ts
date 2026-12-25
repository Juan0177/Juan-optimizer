import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmBuildWorkers,
  optimizeTeamKqm,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { RunAttackState } from '@genshin-optimizer/engine/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import type { i18n } from 'i18next'
import { handSetCadences } from './draftEnergy'
import {
  kqmAutomaticCalculator,
  kqmRotationEnergyInBackground,
} from './kqmEnergy'
import { kqmBackgroundReplayOf } from './useKqmRun'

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

/**
 * KQM builds for another rotation, as "Generate builds" would find them once it is written: a
 * KQM run with the settings of `teamOpt`'s, the rotation played instead of the written one and,
 * with ER from the calculator, the calculator filled from that rotation as played. Nothing is
 * saved.
 */
export async function kqmRotationRun({
  database,
  gender,
  i18n,
  teamId,
  teamOpt,
  text,
  attackStates,
  isCancelled,
}: {
  database: ArtCharDatabase
  gender: GenderKey
  i18n: i18n
  teamId: string
  teamOpt: TeamOpt
  text: string
  attackStates?: readonly RunAttackState[]
  isCancelled?: () => boolean
}): Promise<KqmResult | undefined> {
  let runTeamOpt = teamOpt
  const kqm = teamOpt.kqm
  // (the replays in the replay worker, as the KQM tab's own run plays them: the page keeps drawing)
  if (kqm?.energySource === 'calculator') {
    const members = teamOptMembers(database, teamId)
    const { energy, rotationTime } = await kqmRotationEnergyInBackground(
      database,
      gender,
      i18n,
      teamId,
      teamOpt,
      members,
      text,
      handSetCadences(kqm.energyCalculator)
    ).result
    if (isCancelled?.()) return undefined
    if (energy)
      runTeamOpt = {
        ...teamOpt,
        kqm: {
          ...kqm,
          energyCalculator: kqmAutomaticCalculator(
            members,
            teamOpt,
            energy,
            rotationTime ||
              kqm.energyCalculator?.rotationTime ||
              teamOpt.rotationTime ||
              20
          ),
        },
      }
  }
  const player = kqmBackgroundReplayOf(
    database,
    gender,
    i18n,
    teamId,
    runTeamOpt,
    text,
    true
  )
  try {
    return await optimizeTeamKqm({
      builders: kqmBuildWorkers,
      database,
      teamId,
      gender,
      teamOpt: runTeamOpt,
      replay: player?.replay,
      attackStates,
      isCancelled,
    })
  } finally {
    player?.close()
  }
}
