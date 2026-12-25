// juanlab: find the best teams, the TC build a character without a real one plays with
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, BuildTc } from '@genshin-optimizer/gi/db'
import { getCharWeaponType, getWeaponStat } from '@genshin-optimizer/gi/stats'

/** The name `saveRow` gives the TC builds it makes */
export const autoTcName = (team: string, rolls: number) =>
  `${team} (TC ${rolls})`

/**
 * Whether a save of a search's team made it: made for that team, it is worked out again for another.
 * By its name, so that one renamed counts as the user's own
 */
const madeBySave = ({ origin, name }: BuildTc) =>
  origin === 'kqm' && /\(TC \d+(\.\d+)?\)$/.test(name)

/** Whether there is a build in it: rolls or stats typed in, on a weapon the character can hold */
const isBuild = ({ characterKey, weapon, artifact, directStats }: BuildTc) =>
  getWeaponStat(weapon.key).weaponType === getCharWeaponType(characterKey) &&
  (!!directStats || Object.values(artifact.substats.stats).some((v) => v > 0))

/**
 * The TC build (its id) the user has saved for a character: the one chosen in the open team; else the
 * one in the team edited last; else, in no team, the last one made. Those of an import after the
 * user's own; those made by a save of a search never
 */
export function savedTc(
  database: ArtCharDatabase,
  characterKey: CharacterKey,
  openTeamId = ''
): string | undefined {
  const ids = database.buildTcs.entries.flatMap(([id, build]) =>
    build.characterKey === characterKey && !madeBySave(build) && isBuild(build)
      ? [id]
      : []
  )
  if (!ids.length) return undefined
  const chosenIn = (teamId: string) => {
    const member = teamOptMembers(database, teamId).find(
      (m) => m.characterKey === characterKey
    )
    return member?.isTc ? member.loadoutDatum.buildTcId : ''
  }
  const open = chosenIn(openTeamId)
  if (ids.includes(open)) return open
  const edited = new Map<string, number>()
  for (const [teamId, { lastEdit }] of database.teams.entries) {
    const id = chosenIn(teamId)
    if (id) edited.set(id, Math.max(edited.get(id) ?? 0, lastEdit))
  }
  const imported = (id: string) =>
    Number(database.buildTcs.get(id)?.origin === 'import')
  // (as listed, the last made comes last)
  return ids
    .reverse()
    .sort(
      (a, b) =>
        imported(a) - imported(b) ||
        (edited.get(b) ?? -1) - (edited.get(a) ?? -1)
    )[0]
}
