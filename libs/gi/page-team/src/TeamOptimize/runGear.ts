import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useCallback, useSyncExternalStore } from 'react'

type Gear = Pick<TeamOptResult, 'builds' | 'weapons'>

function loadouts(database: ArtCharDatabase, teamId: string) {
  return teamOptMembers(database, teamId)
    .filter((m) => !m.isTc)
    .map(({ characterKey, loadoutDatum, artifactIds, weaponId }) => {
      const saved = loadoutDatum.buildType === 'real'
      const equipped = saved ? database.chars.get(characterKey) : undefined
      return {
        characterKey,
        buildId: saved ? loadoutDatum.buildId : undefined,
        artifactIds,
        weaponId,
        equipped,
      }
    })
}

function gearKey(
  members: ReturnType<typeof loadouts>,
  arts: ArtCharDatabase['arts']['data'],
  weapons: ArtCharDatabase['weapons']['data'],
  result: Gear
) {
  const artIds = new Set<string>()
  const weaponIds = new Set<string>()
  const builds = members.map(
    ({ characterKey, buildId, artifactIds, weaponId, equipped }) => {
      const ids = allArtifactSlotKeys.map((slot) => artifactIds[slot])
      for (const slot of allArtifactSlotKeys) {
        const selected = result.builds[characterKey]?.[slot]
        const worn = equipped?.equippedArtifacts[slot]
        if (selected) artIds.add(selected)
        if (worn) artIds.add(worn)
      }
      for (const id of ids) if (id) artIds.add(id)
      for (const id of [
        weaponId,
        result.weapons[characterKey],
        equipped?.equippedWeapon,
      ])
        if (id) weaponIds.add(id)
      return [characterKey, buildId, ids, weaponId]
    }
  )
  return JSON.stringify([
    builds,
    [...artIds].map((id) => {
      const a = arts[id]
      return a
        ? [
            id,
            a.location,
            a.setKey,
            a.slotKey,
            a.rarity,
            a.level,
            a.mainStatKey,
            a.mainStatVal,
            a.substats.map(({ key, value, accurateValue }) => [
              key,
              value,
              accurateValue,
            ]),
          ]
        : [id, null]
    }),
    [...weaponIds].map((id) => {
      const w = weapons[id]
      return w
        ? [id, w.location, w.key, w.level, w.ascension, w.refinement]
        : [id, null]
    }),
  ])
}

export function captureRunGear(database: ArtCharDatabase, teamId: string) {
  // The winning IDs arrive later. Cache entries are immutable, so keep their run-time references.
  const members = loadouts(database, teamId)
  const arts = { ...database.arts.data }
  const weapons = { ...database.weapons.data }
  return (result: Gear) => gearKey(members, arts, weapons, result)
}

export function useRunGearKey(
  database: ArtCharDatabase,
  teamId: string,
  result: Gear | undefined
) {
  return useSyncExternalStore(
    useCallback(
      (onChange) => {
        if (!result) return () => {}
        const off = [
          database.arts.followAny(onChange),
          database.weapons.followAny(onChange),
          database.chars.followAny(onChange),
          database.builds.followAny(onChange),
          database.teams.follow(teamId, onChange),
        ]
        return () => {
          for (const f of off) f()
        }
      },
      [database, teamId, result]
    ),
    () =>
      result &&
      gearKey(
        loadouts(database, teamId),
        database.arts.data,
        database.weapons.data,
        result
      )
  )
}
