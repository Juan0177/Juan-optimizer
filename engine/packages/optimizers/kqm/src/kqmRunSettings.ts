import {
  calculateEnergyRecharge,
  syncEnergyCalculator,
  upgradeConstellationModes,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import {
  TeamOptCancelled,
  TeamOptSettingsError,
} from '@genshin-optimizer/engine/optimizers/team'
import { isSacrificialWeapon } from '@genshin-optimizer/engine/sim'
import type { KqmPlayed } from '@genshin-optimizer/engine/team'
import {
  playedAttackStates,
  teamOptMembers,
  withAttackStates,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import type { KqmRunRequest } from './kqm'
import { kqmOwnConstellation } from './kqmOwnMembers'
import { kqmMemberConstellation, kqmMemberStandard } from './kqmSettings'
import { ticker } from './kqmSpace'
import type { KqmBuild, KqmRunArgs } from './kqmTypes'

/**
 * A KQM run's settings: the team's members and KQM options, the rotation as played (replayed when
 * it changes) and the energy calculator for it
 */
export function createKqmRunSettings({
  attackStates,
  comparison,
  database,
  from,
  initialPlayed,
  isCancelled,
  only,
  own: ownKeys,
  replay: replayRaw,
  teamId,
  teamOpt,
}: {
  attackStates: KqmRunRequest['attackStates']
  comparison: KqmRunRequest['comparison']
  database: KqmRunRequest['database']
  from: KqmRunRequest['from']
  initialPlayed: KqmRunRequest['initialPlayed']
  isCancelled: NonNullable<KqmRunRequest['isCancelled']>
  only: KqmRunRequest['only']
  own?: KqmRunRequest['own']
  replay: KqmRunRequest['replay']
  teamId: KqmRunRequest['teamId']
  teamOpt: KqmRunRequest['teamOpt']
}) {
  // (the played attacks carry the run's own states, and so does its result; a gear pick plays with
  // its result's)
  const states = attackStates ?? playedAttackStates(comparison?.result.played)
  const replay: KqmRunArgs['replay'] =
    replayRaw &&
    (async (input) => {
      const played = await replayRaw(input)
      if (isCancelled()) throw new TeamOptCancelled()
      return played && states?.length
        ? { ...played, attacks: withAttackStates(played.attacks, states) }
        : played
    })
  const tick = ticker(isCancelled)
  const kqm = teamOpt.kqm ?? defaultTeamOptKqm
  /** A member's artifact standard */
  const standardOf = (ck: CharacterKey) => kqmMemberStandard(ck, kqm)
  const members = teamOptMembers(database, teamId)
  const keys = members.map((m) => m.characterKey)
  // (juanlab: the members that keep their loadout's build)
  const own = keys.filter((k) => ownKeys?.includes(k))
  const constellationOf = (k: CharacterKey) =>
    own.includes(k)
      ? kqmOwnConstellation(database, teamId, k)
      : kqmMemberConstellation(k, kqm)
  const isRefit = !!(from && only !== undefined)
  // The rotation the builds are for: as played for them (`replay`), else the team's attacks. A
  // comparison keeps its run's (its `teamOpt` has them).
  const played: { value: KqmPlayed | undefined } = {
    value: initialPlayed ?? comparison?.result.played,
  }
  const attacksNow = () => played.value?.attacks ?? teamOpt.attacks
  const rotationTimeNow = () =>
    played.value?.rotationTime ?? teamOpt.rotationTime
  /** Not rounded to 0.1 s: for comparing damage per second between plays */
  const exactTimeNow = () => played.value?.exactTime ?? rotationTimeNow()
  // the calculator's settings as they fit the team now (members, rotation time, constellations
  // may have changed since they were saved)
  const calculatorFor = (
    rotationTime: number | undefined,
    simulation = played.value,
    asPlayed = false
  ) => {
    if (kqm.energySource !== 'calculator' || !kqm.energyCalculator)
      return undefined
    const kqmCons = Object.fromEntries(
      // (juanlab: own members' saved ones)
      keys.map((k) => [k, constellationOf(k)])
    ) as Partial<Record<CharacterKey, number>>
    const synced = syncEnergyCalculator(
      keys,
      kqm.energyCalculator,
      rotationTime ?? kqm.energyCalculator.rotationTime,
      teamOpt.onField ?? keys[0],
      kqmCons
    )
    const energy = isRefit || asPlayed ? simulation?.energy : undefined
    return {
      ...(energy
        ? withRotationEnergy(synced, keys, energy)
        : isRefit
          ? upgradeConstellationModes(synced, keys, kqmCons)
          : synced),
      ...(simulation?.energy && {
        opening: simulation.energy.opening,
        timeline: simulation.energy.timeline,
      }),
      rotationTime: rotationTime ?? kqm.energyCalculator.rotationTime,
    }
  }
  const calculator = {
    value: calculatorFor(played.value?.energyRotationTime ?? rotationTimeNow()),
  }
  const calculators = new WeakMap<
    KqmPlayed,
    Map<boolean, ReturnType<typeof calculatorFor>>
  >()
  /**
   * The calculator's settings for a team on a play (absent: the play now). With a Sacrificial
   * weapon its inputs are the play's own, whose Energy leaves the resets out.
   */
  const calculatorOn = (
    state: Partial<Record<CharacterKey, KqmBuild>>,
    simulation?: KqmPlayed
  ) => {
    const asPlayed = Object.values(state).some((b) =>
      isSacrificialWeapon(b.weapon.key)
    )
    const play = simulation ?? played.value
    if (!play || (!simulation && !asPlayed)) return calculator.value
    let known = calculators.get(play)
    if (!known) calculators.set(play, (known = new Map()))
    if (!known.has(asPlayed))
      known.set(
        asPlayed,
        calculatorFor(
          play.energyRotationTime ??
            (simulation ? simulation.rotationTime : rotationTimeNow()),
          play,
          asPlayed
        )
      )
    return known.get(asPlayed)
  }
  if (kqm.energySource === 'calculator') {
    if (!calculator.value)
      throw new TeamOptSettingsError(
        'Configure the ER calculator before generating KQM builds.'
      )
    const estimate = calculateEnergyRecharge(keys, calculator.value)
    if (estimate.errors.length)
      throw new TeamOptSettingsError(
        `In the ER calculator: ${estimate.errors.join(' ')}`
      )
  }

  // KQM Theorycrafting is the KQM standard for the whole team: every member gets a KQM build
  // (Team optimize's kept members are a setting of that tab only; juanlab: but `own`)
  const optimized = members.filter((m) => !own.includes(m.characterKey))

  return {
    attacksNow,
    calculator,
    calculatorFor,
    calculatorOn,
    constellationOf,
    exactTimeNow,
    isRefit,
    keys,
    kqm,
    members,
    optimized,
    own,
    played,
    replay,
    rotationTimeNow,
    standardOf,
    tick,
  }
}

export type KqmRunSettings = ReturnType<typeof createKqmRunSettings>
