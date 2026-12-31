import type { KqmWeaponGroup } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  KQM_WEAPON_LIST,
  kqmDefaultExcludedWeapons,
  kqmGroupRefinementKey,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  ArtifactSetKey,
  CharacterKey,
  KqmStandardKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import type { FillInput, WeaponGroupInput } from './catalog/inputs'
import type { AgentNames } from './names'

/** How builds are found where a team came without them */
export interface AskedFill {
  standard?: KqmStandardKey
  limitedWeapons?: boolean
  weapons?: WeaponKey[]
  sets?: ArtifactSetKey[]
  refinements?: FillInput['refinements']
}

const GROUPS: Record<WeaponGroupInput, KqmWeaponGroup> = {
  battlePass: 'bp',
  limited4: 'wish4',
  standard4: 'standard4',
  limited5: 'wish5',
  standard5: 'standard5',
}

export function askedFill(
  { artifacts, limitedWeapons, leaveOut = [], refinements }: FillInput,
  names: AgentNames
): AskedFill {
  const gear = leaveOut.map(names.gear)
  const weapons = gear.flatMap(({ weapon }) => weapon ?? [])
  const sets = gear.flatMap(({ set }) => set ?? [])
  return {
    ...(artifacts && { standard: artifacts }),
    ...(limitedWeapons && { limitedWeapons }),
    ...(weapons.length && { weapons }),
    ...(sets.length && { sets }),
    ...(refinements && { refinements }),
  }
}

export function fillInputOf(
  { standard, limitedWeapons, weapons, sets, refinements }: AskedFill,
  names: AgentNames
): FillInput {
  const leaveOut = [
    ...(weapons ?? []).map(names.weaponName),
    ...(sets ?? []).map(names.setName),
  ]
  return {
    ...(standard && { artifacts: standard }),
    ...(limitedWeapons && { limitedWeapons }),
    ...(leaveOut.length && { leaveOut }),
    ...(refinements && { refinements }),
  }
}

/**
 * A KQM run's settings for it. `everyWeaponOf`: the member whose weapons are ranked, those of
 * limited banners too; the others keep to KQM's list without those, unless they may have them.
 */
export function fillSettings(
  { standard, limitedWeapons, weapons = [], sets, refinements }: AskedFill,
  keys: readonly CharacterKey[],
  everyWeaponOf?: CharacterKey
): Partial<TeamOptKqm> {
  const limited = limitedWeapons ? [] : kqmDefaultExcludedWeapons()
  const others = keys.filter((key) => key !== everyWeaponOf)
  return {
    ...((everyWeaponOf || limitedWeapons || weapons.length) && {
      weaponList: KQM_WEAPON_LIST,
      excludedWeapons: everyWeaponOf ? weapons : [...limited, ...weapons],
      ...(everyWeaponOf && {
        excludedWeaponMembers: Object.fromEntries(
          limited.map((weapon) => [weapon, others])
        ),
      }),
    }),
    ...(sets && { excludedSets: sets }),
    ...(standard && { standard }),
    ...Object.fromEntries(
      Object.entries(refinements ?? {}).map(([group, refinement]) => [
        kqmGroupRefinementKey[GROUPS[group as WeaponGroupInput]],
        refinement,
      ])
    ),
  }
}

const QUALITY: Record<KqmStandardKey, string> = {
  casual: 'casual artifacts (20 useful substat rolls)',
  kqms: '20 free substat rolls',
  good: 'good artifacts (31 useful substat rolls)',
  great: 'great artifacts (36 useful substat rolls)',
  top: 'top artifacts (all 45 substat rolls useful)',
  perfect: 'perfect artifacts (the best the game can make)',
}

/** What builds were completed with, for the player */
export const fillText = (
  { standard = 'kqms', limitedWeapons, weapons, sets }: AskedFill,
  names: AgentNames
) => {
  const without = [
    ...(weapons ?? []).map(names.weaponName),
    ...(sets ?? []).map(names.setName),
  ]
  return `${standard === 'kqms' ? 'KQM-standard ones' : 'ones'} (the best weapon${limitedWeapons ? '' : ' that is not from a limited banner'}, the best set and main stats for this team, ${QUALITY[standard]}, enough ER${without.length ? `; without ${without.join(', ')}` : ''})`
}

/** What weapons and sets are ranked with, for the player */
export const rankedWith = ({ standard = 'kqms', refinements }: AskedFill) =>
  `${standard === 'kqms' ? 'KQM-standard' : standard[0]!.toUpperCase() + standard.slice(1)} artifacts, limited 5★ weapons at R${refinements?.limited5 ?? 1}`

/** The same in a few words, on a picture */
export const fillNote = ({ standard = 'kqms' }: AskedFill) =>
  standard === 'kqms'
    ? 'KQM-standard builds'
    : `Builds with ${standard} artifacts`
