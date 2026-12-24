// juanlab: find the best teams, who brings a real build and who gets a TC build
import {
  kqmConstellation,
  kqmWeapons,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOptKqm,
  TeamOptLockedWeapon,
} from '@genshin-optimizer/gi/db'
import { getCharWeaponType, getWeaponStat } from '@genshin-optimizer/gi/stats'

export type MemberSource =
  | {
      kind: 'own'
      from: 'team' | 'equipped'
      weaponId: string
      artifactIds: string[]
    }
  | { kind: 'tc'; owned: boolean; constellation: number }

type Sources = Partial<Record<CharacterKey, MemberSource>>

/** A real build, when it has a weapon of the character's type and five artifacts */
function ownSource(
  database: ArtCharDatabase,
  characterKey: CharacterKey,
  from: 'team' | 'equipped',
  weaponId: string | undefined,
  artifacts: Record<string, string | undefined>
): MemberSource | undefined {
  const weapon = weaponId ? database.weapons.get(weaponId) : undefined
  if (
    !weapon ||
    getWeaponStat(weapon.key).weaponType !== getCharWeaponType(characterKey)
  )
    return undefined
  const artifactIds = allArtifactSlotKeys.flatMap((slot) => {
    const id = artifacts[slot]
    return id && database.arts.get(id) ? [id] : []
  })
  if (artifactIds.length !== allArtifactSlotKeys.length) return undefined
  return { kind: 'own', from, weaponId: weapon.id, artifactIds }
}

/**
 * A character's source outside any team: own when it has a weapon and 5 artifacts equipped.
 * A member of `openTeamId` uses the saved build chosen there, when it is complete.
 */
export function memberSource(
  database: ArtCharDatabase,
  characterKey: CharacterKey,
  openTeamId?: string
): MemberSource {
  const datum = openTeamId
    ? teamOptMembers(database, openTeamId).find(
        (m) => m.characterKey === characterKey
      )?.loadoutDatum
    : undefined
  // (a TC build chosen there is no real build: the equipped gear counts)
  const chosen =
    datum?.buildType === 'real'
      ? ownSource(
          database,
          characterKey,
          'team',
          database.teams.getLoadoutWeaponId(datum),
          database.teams.getLoadoutArtifactIds(datum)
        )
      : undefined
  if (chosen) return chosen
  const char = database.chars.get(characterKey)
  const equipped =
    char &&
    ownSource(
      database,
      characterKey,
      'equipped',
      char.equippedWeapon,
      char.equippedArtifacts
    )
  return (
    equipped ?? {
      kind: 'tc',
      owned: !!char,
      constellation: char?.constellation ?? kqmConstellation(characterKey),
    }
  )
}

/** The members wearing a piece or a weapon another member wears too */
function sharing(sources: Sources): CharacterKey[] {
  const wearers = new Map<string, CharacterKey[]>()
  for (const [key, source] of Object.entries(sources) as [
    CharacterKey,
    MemberSource,
  ][])
    if (source.kind === 'own')
      for (const id of [source.weaponId, ...source.artifactIds])
        wearers.set(id, [...(wearers.get(id) ?? []), key])
  return [...new Set([...wearers.values()].filter((w) => w.length > 1).flat())]
}

/** The sources of one candidate team after conflicts; undefined: two real builds share a piece or a weapon */
export function teamSources(
  database: ArtCharDatabase,
  members: readonly CharacterKey[],
  openTeamId?: string
): Sources | undefined {
  const sources: Sources = Object.fromEntries(
    members.map((key) => [key, memberSource(database, key, openTeamId)])
  )
  for (;;) {
    const shared = sharing(sources)
    if (!shared.length) return sources
    const chosen = shared.filter((key) => {
      const source = sources[key]!
      return source.kind === 'own' && source.from === 'team'
    })
    if (!chosen.length) return undefined
    for (const key of chosen) sources[key] = memberSource(database, key)
  }
}

/** KQM settings for the TC members of a team: constellations, and owned weapons as `lockedWeapons` */
export function tcKqmSettings(
  database: ArtCharDatabase,
  sources: Sources,
  kqm: TeamOptKqm
): Pick<
  TeamOptKqm,
  'constellations' | 'lockedWeapons' | 'excludedWeaponMembers'
> {
  const entries = Object.entries(sources) as [CharacterKey, MemberSource][]
  const held = new Set(
    entries.flatMap(([, s]) => (s.kind === 'own' ? [s.weaponId] : []))
  )
  // the refinements of the copies no own member holds, the highest first
  const copies = new Map<WeaponKey, number[]>()
  for (const { id, key, refinement } of database.weapons.values)
    if (!held.has(id)) copies.set(key, [...(copies.get(key) ?? []), refinement])
  for (const refinements of copies.values()) refinements.sort((a, b) => b - a)
  const ownedKeys = new Set(database.weapons.values.map((w) => w.key))

  const constellations = { ...kqm.constellations }
  const lockedWeapons = { ...kqm.lockedWeapons }
  const excluded = { ...kqm.excludedWeaponMembers }
  const taken = new Map<WeaponKey, number>()
  for (const [characterKey, source] of entries) {
    if (source.kind !== 'tc') continue
    constellations[characterKey] = source.constellation
    if (!source.owned) continue
    const mayTake = kqmWeapons(characterKey, kqm).filter(({ key }) =>
      ownedKeys.has(key)
    )
    if (!mayTake.length) continue
    const locks: TeamOptLockedWeapon[] = []
    for (const { key } of mayTake) {
      const used = taken.get(key) ?? 0
      const refinement = copies.get(key)?.[used]
      if (refinement === undefined) {
        excluded[key] = [...new Set([...(excluded[key] ?? []), characterKey])]
        continue
      }
      taken.set(key, used + 1)
      locks.push({ key, refinement })
    }
    if (locks.length) lockedWeapons[characterKey] = locks
    else delete lockedWeapons[characterKey]
  }
  const filled = <T extends object>(record: T) =>
    Object.keys(record).length ? record : undefined
  return {
    constellations: filled(constellations),
    lockedWeapons: filled(lockedWeapons),
    excludedWeaponMembers: filled(excluded),
  }
}
