import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import { automaticEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type {
  BurstEvery,
  KqmPlayed,
  KqmReplayInput,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import { measuredEnergyAsync } from '@genshin-optimizer/engine/team'
import type { TeamOpt, TeamOptEnergyCalculator } from '@genshin-optimizer/gi/db'
import { kqmMemberConstellation } from './kqmSettings'
import { kqmWeapons } from './kqmWeapons'

/*
 * KQM's Automatic ER: a rotation's Energy played before its run, with the weapons the run may give
 * each member, and the calculator filled from it
 */

/** What a rotation's Energy is played with: each member's KQM constellation and weapons */
export const kqmEnergyInput = (members: TeamOptMember[], teamOpt: TeamOpt) => ({
  constellations: Object.fromEntries(
    members.map((m) => [
      m.characterKey,
      kqmMemberConstellation(m.characterKey, teamOpt.kqm),
    ])
  ),
  gear: Object.fromEntries(
    members.map((m) => [
      m.characterKey,
      {
        candidates: {
          weapons: kqmWeapons(m.characterKey, teamOpt.kqm).map((w) => w.key),
        },
      },
    ])
  ),
  overrides: {},
})

/**
 * KQM's Automatic ER calculator: every member's inputs from the written rotation as KQM plays it
 * (`energy`, at its measured Burst cadence), only the fight's own settings kept from the saved one
 */
export function kqmAutomaticCalculator(
  members: TeamOptMember[],
  teamOpt: TeamOpt,
  energy: RotationEnergy | undefined,
  rotationTime: number
) {
  const keys = members.map((m) => m.characterKey)
  return automaticEnergyCalculator(
    keys,
    teamOpt.kqm?.energyCalculator,
    rotationTime,
    teamOpt.onField ?? keys[0],
    Object.fromEntries(
      keys.map((key) => [key, kqmMemberConstellation(key, teamOpt.kqm)])
    ),
    energy
  )
}

/** A rotation's Automatic ER as worked out before its run */
export interface KqmMeasuredEnergy {
  energy: RotationEnergy
  /** The rotation's length as its Energy was played (s) */
  energyTime?: number
  /** The calculator filled from it */
  calculator: TeamOptEnergyCalculator
}

/** A run's settings with its Automatic ER worked out from the rotation it plays */
export const withMeasuredEnergy = (
  teamOpt: TeamOpt,
  measured: KqmMeasuredEnergy | undefined
): TeamOpt =>
  measured && teamOpt.kqm
    ? {
        ...teamOpt,
        kqm: { ...teamOpt.kqm, energyCalculator: measured.calculator },
      }
    : teamOpt

/**
 * The Automatic ER of a rotation that is not written, played (`replay`) with the settings of
 * `teamOpt`; undefined: its requirements are typed in, or it has no Energy to work out
 */
export async function kqmMeasuredEnergy({
  members,
  teamOpt,
  replay,
  fixed,
}: {
  members: TeamOptMember[]
  teamOpt: TeamOpt
  replay?: (
    input: KqmReplayInput
  ) => KqmPlayed | undefined | Promise<KqmPlayed | undefined>
  /** Members whose Burst cadence is set by hand: played so, the rest measured */
  fixed?: BurstEvery
}): Promise<KqmMeasuredEnergy | undefined> {
  const { kqm } = teamOpt
  if (kqm?.energySource !== 'calculator' || !replay) return undefined
  const input = kqmEnergyInput(members, teamOpt)
  const played = await measuredEnergyAsync(
    members.map((m) => m.characterKey),
    async (burstEvery) => replay({ ...input, burstEvery: burstEvery ?? {} }),
    fixed
  )
  if (!played?.energy) return undefined
  const { energy, rotationTime } = played
  return {
    energy,
    energyTime: rotationTime,
    calculator: kqmAutomaticCalculator(
      members,
      teamOpt,
      energy,
      rotationTime ||
        kqm.energyCalculator?.rotationTime ||
        teamOpt.rotationTime ||
        20
    ),
  }
}
