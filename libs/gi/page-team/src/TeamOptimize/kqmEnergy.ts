import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import {
  automaticEnergyCalculator,
  syncEnergyCalculator,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import { startsWithoutEnergy } from '@genshin-optimizer/engine/fight'
import {
  kqmMemberConstellation,
  kqmWeapons,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { BurstEvery, TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  measuredEnergy,
  measuredEnergyAsync,
} from '@genshin-optimizer/engine/team'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  Team,
  TeamOpt,
  TeamOptEnergyCalculator,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import type { i18n } from 'i18next'
import { kqmEnergyEstimate } from './energyEstimate'
import { settingsJson } from './settingsJson'
import { kqmBackgroundReplayOf, kqmReplayOf } from './useKqmRun'

/**
 * The written rotation (`playedRotationKey`) as Automatic ER is worked out and saved for it
 * (`energyRotation`): marked when the KQM tab's fight starts without Energy, which the replay plays
 */
export const kqmEnergyRotationKey = (
  written: string,
  teamOpt: TeamOpt,
  team: Team | undefined
) =>
  written && startsWithoutEnergy(teamOpt.kqm?.enemy ?? team)
    ? `${written}|0 Energy`
    : written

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

/**
 * The ER calculator's settings for the team as it is now, for Manual ER's calculator: members added
 * since get the starting assumptions, at their KQM constellation (see `syncEnergyCalculator`)
 */
export function teamCalculator(
  members: TeamOptMember[],
  teamOpt: TeamOpt,
  saved: TeamOptEnergyCalculator | undefined,
  /** The written rotation's inputs, filled in where not set by hand */
  energy?: RotationEnergy
) {
  const keys = members.map((m) => m.characterKey)
  return withRotationEnergy(
    syncEnergyCalculator(
      keys,
      saved,
      teamOpt.rotationTime ?? 20,
      teamOpt.onField ?? keys[0],
      Object.fromEntries(
        keys.map((key) => [key, kqmMemberConstellation(key, teamOpt.kqm)])
      )
    ),
    keys,
    energy
  )
}

/**
 * The ER calculator's inputs as KQM plays the written rotation (at its constellations, each
 * member's KQM weapons as candidates, as a run plays them: an energy weapon's refunds count for the
 * weapon a build holds), at the Burst cadence it measures (`measuredEnergy`), and the rotation's
 * length as played (s). Nothing written: none.
 */
export function kqmRotationEnergyOf(
  database: ArtCharDatabase,
  gender: GenderKey,
  i18n: i18n,
  teamId: string,
  teamOpt: TeamOpt,
  members: TeamOptMember[],
  /** Another rotation to play; absent: the team's written one */
  text?: string,
  /** Members whose Burst cadence is set (a Burst scenario's): played so, the rest measured */
  fixed?: BurstEvery
): { energy?: RotationEnergy; rotationTime?: number } {
  try {
    const replay = kqmReplayOf(database, gender, i18n, teamId, teamOpt, text)
    if (!replay) return {}
    const input = kqmEnergyInput(members, teamOpt)
    const played = measuredEnergy(
      members.map((m) => m.characterKey),
      (burstEvery) => replay({ ...input, burstEvery: burstEvery ?? {} }),
      fixed
    )
    return { energy: played?.energy, rotationTime: played?.rotationTime }
  } catch {
    return {}
  }
}

/** What `kqmRotationEnergyOf` plays the rotation with: each member's KQM constellation and weapons */
const kqmEnergyInput = (members: TeamOptMember[], teamOpt: TeamOpt) => ({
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
 * `kqmRotationEnergyOf` for the team's written rotation (or a draft of it), played in a background
 * worker so the page stays responsive (a full replay can take seconds); `cancel` stops it
 */
export function kqmRotationEnergyInBackground(
  database: ArtCharDatabase,
  gender: GenderKey,
  i18n: i18n,
  teamId: string,
  teamOpt: TeamOpt,
  members: TeamOptMember[],
  draft?: Parameters<typeof kqmBackgroundReplayOf>[5],
  /** Members whose Burst cadence is set by hand (their Burst chips): played so, the rest measured */
  fixed?: BurstEvery
): {
  result: Promise<{ energy?: RotationEnergy; rotationTime?: number }>
  cancel: () => void
} {
  const player = kqmBackgroundReplayOf(
    database,
    gender,
    i18n,
    teamId,
    teamOpt,
    draft
  )
  if (!player?.replay) return { result: Promise.resolve({}), cancel: () => {} }
  const { replay } = player
  const input = kqmEnergyInput(members, teamOpt)
  const result = measuredEnergyAsync(
    members.map((m) => m.characterKey),
    async (burstEvery) => replay({ ...input, burstEvery: burstEvery ?? {} }),
    fixed
  )
    .then((played) => ({
      energy: played?.energy,
      rotationTime: played?.rotationTime,
    }))
    .catch(() => ({}))
    .finally(() => player.close())
  return { result, cancel: () => player.close() }
}

/**
 * How the KQM tab's Automatic ER targets follow its written rotation: they stay current when the
 * common rotation length or the rotation's inputs change, and apply by themselves once a rotation
 * is written (its energy worked out) for a team that never chose (Manual, chosen, stays Manual).
 * The settings to write, and for the calculator's a key that is the same for the same change
 * (none: nothing changes).
 */
export function kqmEnergyUpdate({
  members,
  teamOpt,
  written,
  ready,
  updating,
  rotationEnergy,
  playedTime,
}: {
  members: TeamOptMember[]
  teamOpt: TeamOpt
  /** The written rotation as played (`playedRotationKey`); empty: none */
  written: string
  /** Its energy is worked out (`rotationEnergy`, for `written`) */
  ready: boolean
  /**
   * Its energy is still being worked out: nothing is written meanwhile (the typed rotation time,
   * then the played one, would be saved on every visit)
   */
  updating?: boolean
  rotationEnergy?: RotationEnergy
  playedTime?: number
}): { kqm: Partial<TeamOptKqm>; key?: string } | undefined {
  const kqm = teamOpt.kqm
  const source = kqm?.energySource
  if (source === 'manual' || updating) return undefined
  const newRotation = ready && kqm?.energyRotation !== written
  if (source !== 'calculator' && !(ready && !source)) return undefined
  const rotationTime = (ready && playedTime) || (teamOpt.rotationTime ?? 20)
  const energyCalculator = kqmAutomaticCalculator(
    members,
    teamOpt,
    ready ? rotationEnergy : undefined,
    rotationTime
  )
  if (!written) {
    delete energyCalculator.opening
    delete energyCalculator.timeline
  }
  const json = settingsJson(energyCalculator)
  const estimate = kqmEnergyEstimate(
    members.map((m) => m.characterKey),
    energyCalculator,
    kqm
  )
  // (its targets too: ones typed in Manual stay until they are the calculator's again)
  if (
    source === 'calculator' &&
    !newRotation &&
    json === settingsJson(kqm?.energyCalculator) &&
    settingsJson(estimate.targets) === settingsJson(kqm?.energyRecharge ?? {})
  )
    return undefined
  return {
    key: `${json}|${ready ? written : ''}`,
    kqm: {
      energySource: 'calculator',
      energyCalculator,
      energyRecharge: estimate.targets,
      ...(ready ? { energyRotation: written } : {}),
    },
  }
}
