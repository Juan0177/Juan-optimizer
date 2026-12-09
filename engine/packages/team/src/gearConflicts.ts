import type {
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { teamOptMembers } from './members'

/**
 * A piece of gear the builds of two or more members use. One character can wear it: Team optimize
 * keeps it on the first of them and leaves the others' slot empty.
 */
export interface GearConflict {
  kind: 'artifact' | 'weapon'
  id: string
  /** The artifact's slot */
  slotKey?: ArtifactSlotKey
  /** The members whose builds use it, in team order: the first keeps it */
  members: CharacterKey[]
}

/** The pieces two or more members' builds share (equipped or saved; theorycraft builds have none) */
export function teamGearConflicts(
  database: ArtCharDatabase,
  teamId: string
): GearConflict[] {
  const members = teamOptMembers(database, teamId).filter((m) => !m.isTc)
  const artifacts = new Map<
    string,
    { slotKey: ArtifactSlotKey; members: CharacterKey[] }
  >()
  const weapons = new Map<string, CharacterKey[]>()
  for (const member of members) {
    for (const slotKey of allArtifactSlotKeys) {
      const id = member.artifactIds[slotKey]
      if (!id || !database.arts.get(id)) continue
      const users = artifacts.get(id)
      if (!users) artifacts.set(id, { slotKey, members: [member.characterKey] })
      else if (!users.members.includes(member.characterKey))
        users.members.push(member.characterKey)
    }
    const weaponId = member.weaponId
    if (!weaponId || !database.weapons.get(weaponId)) continue
    const users = weapons.get(weaponId)
    if (!users) weapons.set(weaponId, [member.characterKey])
    else if (!users.includes(member.characterKey))
      users.push(member.characterKey)
  }
  return [
    ...[...artifacts]
      .filter(([, users]) => users.members.length > 1)
      .map(([id, { slotKey, members }]) => ({
        kind: 'artifact' as const,
        id,
        slotKey,
        members,
      })),
    ...[...weapons]
      .filter(([, users]) => users.length > 1)
      .map(([id, members]) => ({ kind: 'weapon' as const, id, members })),
  ]
}

/** A member's conflicts: the pieces of its build another member's build uses too */
export function memberGearConflicts(
  conflicts: readonly GearConflict[],
  characterKey: CharacterKey
) {
  return conflicts.filter((conflict) => conflict.members.includes(characterKey))
}
