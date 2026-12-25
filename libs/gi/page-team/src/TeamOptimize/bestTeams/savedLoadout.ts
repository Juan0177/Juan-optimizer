// juanlab: find the best teams, whose switches and bonus stats a real member has
import { deepClone } from '@genshin-optimizer/common/util'
import { HEXEREI_CHARACTERS } from '@genshin-optimizer/engine/sim'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamCharacter } from '@genshin-optimizer/gi/db'

/** Whether a member's build is the gear its character wears, or the TC build it plays with */
function onWornGear(
  database: ArtCharDatabase,
  member: TeamOptMember,
  buildTcId: string | undefined
) {
  if (buildTcId)
    return member.isTc && member.loadoutDatum.buildTcId === buildTcId
  const char = database.chars.get(member.characterKey)
  return (
    !!char &&
    !member.isTc &&
    member.weaponId === char.equippedWeapon &&
    allArtifactSlotKeys.every(
      (slot) =>
        (member.artifactIds[slot] || '') ===
        (char.equippedArtifacts[slot] || '')
    )
  )
}

/**
 * The loadout a real member's saved switches and bonus stats come from: the open team's for its
 * members; else, of its loadouts on the gear it wears, the one in the team edited last; else the one
 * in the team edited last; else, in no team, the last one made. `team`: that team's name, when it is
 * not the open one and has one
 */
export function savedLoadout(
  database: ArtCharDatabase,
  characterKey: CharacterKey,
  openTeamId: string,
  /** Of a member that plays with a TC build the user has saved: a loadout on that build first */
  buildTcId?: string
): { teamChar: TeamCharacter; team?: string } | undefined {
  const memberIn = (teamId: string) =>
    teamOptMembers(database, teamId).find(
      (m) => m.characterKey === characterKey
    )
  const open = memberIn(openTeamId)
  if (open) return { teamChar: open.teamChar }
  const others = database.teams.keys
    .filter((id) => id !== openTeamId)
    .sort(
      (a, b) =>
        (database.teams.get(b)?.lastEdit ?? 0) -
          (database.teams.get(a)?.lastEdit ?? 0) || (a < b ? -1 : 1)
    )
    .flatMap((id) => {
      const member = memberIn(id)
      return member ? [{ member, team: database.teams.get(id)?.name }] : []
    })
  const found =
    others.find(({ member }) => onWornGear(database, member, buildTcId)) ??
    others[0]
  if (found)
    return {
      teamChar: found.member.teamChar,
      ...(found.team && { team: found.team }),
    }
  const teamChar = database.teamChars.values
    .filter((t) => t.key === characterKey)
    .at(-1)
  return teamChar && { teamChar }
}

/** What a real member plays with of its loadout (`savedLoadout`; none: the defaults) */
export function playedLoadout(
  characterKey: CharacterKey,
  saved: TeamCharacter | undefined
): Pick<
  TeamCharacter,
  'bonusStats' | 'hitMode' | 'reaction' | 'infusionAura' | 'conditional'
> {
  const conditional = deepClone(saved?.conditional ?? {})
  // (Witch's Homework counts as done, as when Team optimize uses a rotation)
  if (HEXEREI_CHARACTERS.includes(characterKey))
    conditional[characterKey] = {
      ...conditional[characterKey],
      lockHomework: 'on',
    }
  return {
    bonusStats: deepClone(saved?.bonusStats ?? {}),
    hitMode: saved?.hitMode ?? 'avgHit',
    reaction: saved?.reaction,
    infusionAura: saved?.infusionAura,
    conditional,
  }
}
