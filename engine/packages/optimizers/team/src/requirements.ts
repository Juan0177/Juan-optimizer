import {
  isCalcEnergyWeapon,
  isFavonius,
} from '@genshin-optimizer/engine/energy'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  energyNeedsFromFilters,
  isErFilter,
  keptTeamWeapons,
  teamEnergyAuto,
  teamStatFilters,
  withEnergyRelief,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ICachedWeapon,
  StatFilters,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import type { OptimizeTeamRequest } from './solve'
import type { TeamOptShortfall } from './solveTypes'
import { TeamOptRequirementsUnmet } from './solveTypes'

type Shortfalls = Partial<Record<CharacterKey, TeamOptShortfall[]>>

/**
 * Automatic ER is what a rotation's particles come to on average: where no build reaches it, one
 * short of it by less than this (%) will do
 */
const NEAR_ER = 1

const isEr = ({ path }: TeamOptShortfall) => isErFilter(JSON.stringify(path))

/** The members who only miss their Automatic ER, and that by less than `NEAR_ER` */
export const nearlyCharged = (
  shortfalls: Shortfalls | undefined,
  teamOpt: TeamOpt
): CharacterKey[] =>
  teamEnergyAuto(teamOpt)
    ? (Object.entries(shortfalls ?? {}) as [CharacterKey, TeamOptShortfall[]][])
        .filter(([, missed]) =>
          missed.every((s) => isEr(s) && (s.min - s.value) * 100 < NEAR_ER)
        )
        .map(([characterKey]) => characterKey)
    : []

/** What a run with `easedEr` says of the minimums no build reaches: with all they are */
export function withWholeNeeds(
  { shortfalls, kept, pool }: TeamOptRequirementsUnmet,
  easedEr: readonly CharacterKey[]
) {
  const whole = (of: Shortfalls): Shortfalls =>
    Object.fromEntries(
      Object.entries(of).map(([k, missed]) => [
        k,
        easedEr.includes(k as CharacterKey)
          ? missed?.map((s) =>
              isEr(s) ? { ...s, min: s.min + NEAR_ER / 100 } : s
            )
          : missed,
      ])
    )
  return new TeamOptRequirementsUnmet(whole(shortfalls), whole(kept), pool)
}

/** The members' minimums with the weapons they hold, worked out once for those that give Energy */
export function createRequirements(
  {
    database,
    teamOpt,
    easedEr = [],
  }: Pick<OptimizeTeamRequest, 'database' | 'teamOpt' | 'easedEr'>,
  members: readonly TeamOptMember[],
  statFilters: Partial<Record<CharacterKey, StatFilters>>
) {
  // The calculator and manual weapon relief depend on the ordered weapons, never artifacts (and
  // only on those that give Energy).
  const givesEnergy = ({ id, key }: ICachedWeapon) =>
    isFavonius(key) || isCalcEnergyWeapon(key) || !!teamOpt.weaponEnergy[id]
  const keptWeapons = keptTeamWeapons(database, members)
  const requirementsOf = (weapons: Parameters<typeof teamStatFilters>[1]) => {
    const held = { ...keptWeapons, ...weapons }
    const filters = teamStatFilters(statFilters, held, teamOpt)
    for (const characterKey of easedEr)
      filters[characterKey] = withEnergyRelief(
        filters[characterKey] ?? {},
        NEAR_ER
      )
    return { filters, needs: energyNeedsFromFilters(filters) }
  }
  const requirements = new Map<string, ReturnType<typeof requirementsOf>>()
  return (weapons: Partial<Record<CharacterKey, ICachedWeapon>>) => {
    const key = members
      .map(({ characterKey }) => {
        const weapon = weapons[characterKey]
        return weapon && givesEnergy(weapon)
          ? `${weapon.id}:${weapon.key}:${weapon.refinement}`
          : ''
      })
      .join('|')
    let value = requirements.get(key)
    if (!value) {
      value = requirementsOf(weapons)
      requirements.set(key, value)
      if (requirements.size > 128)
        requirements.delete(requirements.keys().next().value!)
    }
    return value
  }
}
