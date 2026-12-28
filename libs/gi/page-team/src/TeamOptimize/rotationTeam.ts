import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, LoadoutDatum } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { nextPaint } from '@genshin-optimizer/gi/solver'
import { countUse } from '@genshin-optimizer/gi/usage'
import type { i18n } from 'i18next'
import { applySavedRotationAsync } from './rotationReplay'
import { rotationIdOf, setWrittenRotation } from './rotationStore'

/**
 * A new team of `members` (the first on the field), each on their equipped build, with the rotation
 * written and played on both tabs. Characters the player has not added yet are added. Returns its
 * id ('' when it could not be made).
 */
export async function createRotationTeam(
  database: ArtCharDatabase,
  members: readonly CharacterKey[],
  {
    name,
    text,
    opener,
    i18n,
    gender,
  }: {
    name: string
    text: string
    opener: string
    i18n: i18n
    gender: GenderKey
  }
): Promise<string> {
  if (!members.length || members.length > 4) return ''
  const loadoutData = members.map((characterKey): LoadoutDatum => {
    database.chars.getWithInitWeapon(characterKey)
    return {
      teamCharId: database.teamChars.new(characterKey),
      buildType: 'equipped',
      buildId: '',
      buildTcId: '',
      compare: false,
      compareType: 'equipped',
      compareBuildId: '',
      compareBuildTcId: '',
    }
  })
  const teamId = database.teams.new({
    ...(name.trim() && { name: name.trim() }),
    loadoutData,
    teamOpt: { ...initTeamOpt(), onField: members[0] },
    lastEdit: Date.now(),
  })
  if (!teamId) {
    for (const d of loadoutData) database.teamChars.remove(d.teamCharId)
    return ''
  }
  countUse('team-new')
  for (const kqm of [false, true]) {
    setWrittenRotation(database, rotationIdOf(teamId, kqm), {
      text,
      opener,
      timing: '',
    })
    await nextPaint()
    await applySavedRotationAsync(database, teamId, { kqm, i18n, gender })
  }
  return teamId
}
