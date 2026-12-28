import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import {
  type TeamOptMember,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import {
  allArtifactSlotKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useCallback, useMemo } from 'react'
import { useFollowed } from './useFollowed'

type Gear = Pick<TeamOptResult, 'builds' | 'weapons'>
type Loadout = [
  key: CharacterKey,
  buildId: string | null,
  artifacts: (string | null)[],
  weapon: string,
]
type Piece = [id: string, location: string | null, ...stats: unknown[]]
type Snapshot = [loadouts: Loadout[], artifacts: Piece[], weapons: Piece[]]

function gearKey(
  members: TeamOptMember[],
  arts: ArtCharDatabase['arts']['data'],
  weapons: ArtCharDatabase['weapons']['data'],
  result: Gear,
  original?: Snapshot
) {
  const artIds = new Set<string>()
  const weaponIds = new Set<string>()
  const builds = members
    .filter((m) => !m.isTc)
    .map(({ characterKey, loadoutDatum, artifactIds, weaponId }): Loadout => {
      const ids = allArtifactSlotKeys.map((slot) => {
        const selected = result.builds[characterKey]?.[slot]
        const current = artifactIds[slot]
        if (selected) artIds.add(selected)
        if (current) artIds.add(current)
        return current || null
      })
      const selected = result.weapons[characterKey]
      if (selected) weaponIds.add(selected)
      if (weaponId) weaponIds.add(weaponId)
      return [
        characterKey,
        loadoutDatum.buildType === 'real' ? loadoutDatum.buildId : null,
        ids,
        weaponId,
      ]
    })
  // A replaced piece still matters after Equip sends it back to inventory.
  if (original) {
    const [, trackedArts, trackedWeapons] = original
    for (const [id] of trackedArts) artIds.add(id)
    for (const [id] of trackedWeapons) weaponIds.add(id)
  }
  const snapshot: Snapshot = [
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
  ]
  return JSON.stringify(snapshot)
}

function readSnapshot(key: string | undefined) {
  if (key === undefined) return undefined
  try {
    const snapshot: Snapshot = JSON.parse(key)
    const [members, arts, weapons] = snapshot
    if (
      members.every((row) => Array.isArray(row?.[2])) &&
      arts.every(Array.isArray) &&
      weapons.every(Array.isArray)
    )
      return snapshot
  } catch {
    return undefined
  }
  return undefined
}

function gearChanged(
  [before, arts, weapons]: Snapshot,
  [now, currentArts, currentWeapons]: Snapshot,
  result: Gear,
  members: TeamOptMember[]
) {
  const locations = new Set<string>(members.map((m) => m.location))
  const resultArts = new Set(
    Object.values(result.builds).flatMap((build) => Object.values(build))
  )
  const resultWeapons = new Set(Object.values(result.weapons))
  const changed = (
    original: Piece[],
    current: Piece[],
    selected: ReadonlySet<string | undefined>
  ) => {
    const byId = new Map(current.map((item) => [item[0], item]))
    return original.some(([id, location, ...stats]) => {
      const piece = byId.get(id)
      if (!piece) return true
      const [, owner, ...values] = piece
      return (
        owner === null ||
        JSON.stringify(stats) !== JSON.stringify(values) ||
        (selected.has(id) &&
          owner !== location &&
          !!owner &&
          !locations.has(owner))
      )
    })
  }
  return (
    before.length !== now.length ||
    before.some(([key, , ids, weapon]) => {
      const current = now.find((row) => row[0] === key)
      if (!current) return true
      const [, , slots, equipped] = current
      return (
        (equipped !== weapon && equipped !== result.weapons[key]) ||
        allArtifactSlotKeys.some(
          (slot, i) =>
            slots[i] !== ids[i] &&
            slots[i] !== (result.builds[key]?.[slot] ?? null)
        )
      )
    }) ||
    changed(arts, currentArts, resultArts) ||
    changed(weapons, currentWeapons, resultWeapons)
  )
}

export function captureRunGear(database: ArtCharDatabase, teamId: string) {
  // The winning IDs arrive later. Cache entries are immutable, so keep their run-time references.
  const members = teamOptMembers(database, teamId)
  const arts = { ...database.arts.data }
  const weapons = { ...database.weapons.data }
  return (result: Gear) => gearKey(members, arts, weapons, result)
}

export function useRunGear(
  database: ArtCharDatabase,
  teamId: string,
  run: { result: Gear; gearKey?: string } | undefined
) {
  const key = run?.gearKey
  const result = key !== undefined ? run?.result : undefined
  const original = useMemo(() => readSnapshot(key), [key])
  const live = useFollowed(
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
      [database, teamId, result, original]
    ),
    () =>
      result &&
      gearKey(
        teamOptMembers(database, teamId),
        database.arts.data,
        database.weapons.data,
        result,
        original
      )
  )
  const changed = useMemo(() => {
    if (!result || !live) return false
    return (
      !original ||
      gearChanged(
        original,
        JSON.parse(live),
        result,
        teamOptMembers(database, teamId)
      )
    )
  }, [database, teamId, result, original, live])
  return { gearKey: live, gearChanged: changed }
}
