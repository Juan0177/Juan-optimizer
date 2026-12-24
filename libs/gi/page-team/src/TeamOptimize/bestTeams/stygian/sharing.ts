// juanlab: three teams for Stygian Onslaught, what a team holds that no other may use with it
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { CandidateTeam } from '../candidateTeam'
import { memberSource } from '../memberSource'
import type { BestTeamRow } from '../searchRows'
import type { TimedTeam } from './types'

export interface OwnedWeapon {
  id: string
  key: WeaponKey
  refinement: number
}

/** The same for the same members in any order */
export const teamId = (members: readonly CharacterKey[]): string =>
  [...members].sort().join('|')

/** A team found, with its times against the bosses */
export const timedTeam = (
  row: BestTeamRow,
  seconds: (number | undefined)[],
  full: boolean[]
): TimedTeam => ({
  id: teamId(row.members),
  main: row.members[0]!,
  characters: row.members.map(charKeyToLocCharKey),
  gear: Object.values(row.gear).flatMap(({ weaponId, artifactIds }) => [
    weaponId,
    ...artifactIds,
  ]),
  seconds,
  full,
  erShort: row.erShort.length > 0,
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
      return source.kind === 'own' ? [source.weaponId] : []
    })
  ),
]

/**
 * The owned weapons (ids) a team's TC builds use: for each owned member whose build has a weapon it was
 * dealt (`lockedWeapons`), a copy of that refinement that is not `taken`, nor worn or used by another
 * member of the team
 */
export function copiesOf(
  { tc, sources, teamOpt }: Pick<CandidateTeam, 'tc' | 'sources' | 'teamOpt'>,
  { result }: Pick<BestTeamRow, 'result'>,
  owned: readonly OwnedWeapon[],
  taken: ReadonlySet<string>
): string[] {
  const held = new Set(taken)
  for (const source of Object.values(sources))
    if (source.kind === 'own') held.add(source.weaponId)
  return tc.flatMap((key) => {
    const source = sources[key]
    const weapon = result.builds[key]?.weapon
    if (source?.kind !== 'tc' || !source.owned || !weapon) return []
    const isLocked = teamOpt.kqm?.lockedWeapons?.[key]?.some(
      (lock) =>
        lock.key === weapon.key &&
        (lock.refinement ?? weapon.refinement) === weapon.refinement
    )
    const copy =
      isLocked &&
      owned.find(
        (w) =>
          w.key === weapon.key &&
          w.refinement === weapon.refinement &&
          !held.has(w.id)
      )
    if (!copy) return []
    held.add(copy.id)
    return [copy.id]
  })
}
