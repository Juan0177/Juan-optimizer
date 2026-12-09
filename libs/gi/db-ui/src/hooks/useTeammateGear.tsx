import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useContext, useMemo } from 'react'
import { TeamCharacterContext } from '../contexts'
import { useDatabase } from './useDatabase'

/**
 * The artifacts and weapons the other members of the open member's team use now, with whose they
 * are (outside a team: none)
 */
export function useTeammateGear() {
  const { teamCharId, team } = useContext(TeamCharacterContext)
  const database = useDatabase()
  return useMemo(() => {
    const owners = new Map<string, CharacterKey>()
    for (const datum of team?.loadoutData ?? []) {
      if (!datum || datum.teamCharId === teamCharId || datum.buildType === 'tc')
        continue
      const characterKey = database.teamChars.get(datum.teamCharId)?.key
      if (!characterKey) continue
      for (const id of Object.values(
        database.teams.getLoadoutArtifactIds(datum)
      ))
        if (id) owners.set(id, characterKey)
      const weaponId = database.teams.getLoadoutWeaponId(datum)
      if (weaponId) owners.set(weaponId, characterKey)
    }
    return owners
  }, [database, team, teamCharId])
}
