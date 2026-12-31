import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { defaultInitialWeaponKey } from '@genshin-optimizer/gi/db'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import {
  removeCharacterWithUndo,
  removeTeamWithUndo,
} from '@genshin-optimizer/gi/ui'
import { adoptKqmRun } from '../TeamOptimize/useKqmRun'
import type { OwnTeam } from './ownTeam'

/**
 * A team from another database added as a new one, as it was there: its members on the builds that
 * came with it, its settings and rotations, and the KQM results if it has some. '' when it could not
 * be read (a newer version's, say).
 */
export function addOwnTeam(
  database: ArtCharDatabase,
  { team, results }: OwnTeam
): string {
  const { loadoutData } = team as {
    loadoutData?: ({ key?: CharacterKey } | null)[]
  }
  const added = (Array.isArray(loadoutData) ? loadoutData : []).flatMap(
    (loadout) =>
      loadout?.key && !database.chars.get(loadout.key) ? [loadout.key] : []
  )
  const teamId = database.teams.import(team)
  if (!teamId) return ''
  database.teams.set(teamId, (now) => {
    now.name = now.name.replace(/ \(Imported\)$/, '')
    now.importedFrom = {
      ...now.importedFrom,
      ...(added.length && { added }),
    }
  })
  if (results)
    adoptKqmRun(database, teamId, {
      result: results.result as unknown as KqmResult,
      seconds: results.seconds,
    })
  return teamId
}

/** Takes a team just added back out, with the loadouts and characters that came with it */
export function takeBackTeam(database: ArtCharDatabase, teamId: string) {
  const team = database.teams.get(teamId)
  if (!team) return
  removeTeamWithUndo(database, teamId, {
    loadoutIds: team.loadoutData.flatMap((loadout) =>
      loadout ? [loadout.teamCharId] : []
    ),
  })
  for (const key of team.importedFrom?.added ?? []) {
    const character = database.chars.get(key)
    const isInUse =
      database.teamChars.values.some((loadout) => loadout.key === key) ||
      Object.values(character?.equippedArtifacts ?? {}).some(Boolean)
    if (!character || isInUse) continue
    const { equippedWeapon } = character
    removeCharacterWithUndo(database, key)
    const weapon = database.weapons.get(equippedWeapon)
    if (weapon?.key === defaultInitialWeaponKey(getCharStat(key).weaponType))
      database.weapons.remove(equippedWeapon)
  }
}
