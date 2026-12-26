// juanlab: three teams for Stygian Onslaught, what a team holds that no other may use with it
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { CandidateTeam } from '../candidateTeam'
import { memberSource } from '../memberSource'
import type { BestTeamRow } from '../searchRows'
import { farShort } from '../uncharged'
import type { TimedTeam } from './types'

export interface OwnedWeapon {
  id: string
  key: WeaponKey
  refinement: number
}

/** The same for the same members in any order; another for another main, as the team plays otherwise */
export const teamId = (
  main: CharacterKey,
  members: readonly CharacterKey[]
): string => `${main}:${[...members].sort().join('|')}`

/** The gear (weapon and artifact ids) of a row's real builds, those made of the free pieces apart */
export function gearIds({
  gear,
  sources,
}: Pick<BestTeamRow, 'gear' | 'sources'>) {
  const worn: string[] = []
  const made: string[] = []
  for (const [k, { weaponId, artifactIds }] of Object.entries(gear)) {
    const source = sources?.[k as CharacterKey]
    const isMade = source?.kind === 'own' && source.from === 'free'
    // (a saved TC build wears nothing)
    ;(isMade ? made : worn).push(
      ...[weaponId, ...artifactIds].filter((id) => id)
    )
  }
  return { worn, made }
}

/** A team found, with its times against the bosses */
export const timedTeam = (
  row: BestTeamRow,
  seconds: (number | undefined)[],
  full: boolean[],
  unowned: boolean
): TimedTeam => ({
  id: teamId(row.members[0]!, row.members),
  main: row.members[0]!,
  characters: row.members.map(charKeyToLocCharKey),
  // (one made of the free pieces is made again of those the other two teams leave)
  gear: gearIds(row).worn,
  seconds,
  full,
  erShort: farShort(row),
  unowned,
})

/** The weapons (ids) of those who wear a whole build */
export const wornWeapons = (
  database: ArtCharDatabase,
  characters: readonly CharacterKey[]
): string[] => [
  // (once: the Travelers wear the same)
  ...new Set(
    characters.flatMap((key) => {
      const source = memberSource(database, key)
      return source.kind === 'own' && source.weaponId ? [source.weaponId] : []
    })
  ),
]

type DealtTeam = Pick<CandidateTeam, 'tc' | 'sources' | 'teamOpt'>

/** The owned members on a TC build with its weapon, and whether they were dealt it (`lockedWeapons`) */
const ownedMembers = (
  { tc, sources, teamOpt }: DealtTeam,
  { result }: Pick<BestTeamRow, 'result'>
) =>
  tc.flatMap((key) => {
    const source = sources[key]
    const weapon = result.builds[key]?.weapon
    if (source?.kind !== 'tc' || !source.owned || !weapon) return []
    const isDealt = !!teamOpt.kqm?.lockedWeapons?.[key]?.some(
      (lock) =>
        lock.key === weapon.key &&
        (lock.refinement ?? weapon.refinement) === weapon.refinement
    )
    return [{ key, weapon, isDealt }]
  })

/**
 * The owned weapons (ids) a team's TC builds use: for each owned member whose build has a weapon it was
 * dealt, a copy of that refinement that is not `taken`, nor worn or used by another member of the
 * team. `missing`: the members no such copy is left for
 */
export function copiesOf(
  team: DealtTeam,
  row: Pick<BestTeamRow, 'result'>,
  owned: readonly OwnedWeapon[],
  taken: ReadonlySet<string>
): { copies: string[]; missing: CharacterKey[] } {
  const held = new Set(taken)
  for (const source of Object.values(team.sources))
    if (source.kind === 'own') held.add(source.weaponId)
  const copies: string[] = []
  const missing: CharacterKey[] = []
  for (const { key, weapon, isDealt } of ownedMembers(team, row)) {
    if (!isDealt) continue
    const copy = owned.find(
      (w) =>
        w.key === weapon.key &&
        w.refinement === weapon.refinement &&
        !held.has(w.id)
    )
    if (copy) {
      held.add(copy.id)
      copies.push(copy.id)
    } else missing.push(key)
  }
  return { copies, missing }
}

/** The owned members whose TC build has a weapon they were not dealt: one the user does not own */
export const unownedOf = (
  team: DealtTeam,
  row: Pick<BestTeamRow, 'result'>
): CharacterKey[] =>
  ownedMembers(team, row).flatMap(({ key, isDealt }) => (isDealt ? [] : [key]))
