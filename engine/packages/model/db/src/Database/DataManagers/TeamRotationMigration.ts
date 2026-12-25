import { DBLocalStorage } from '@genshin-optimizer/common/database'
import {
  allCharacterKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import type { RotationDocumentField } from './Team'
import type { TeamDataManager } from './TeamDataManager'

export function legacyRotationKey(key: string) {
  const rotation =
    /^teamOptRotation(Text|Draft|Opener|Timing|Cons|Copied)_(team_\d+)(_kqm)?$/.exec(
      key
    )
  if (rotation)
    return {
      teamId: rotation[2]!,
      kqm: !!rotation[3],
      field: rotation[1] as RotationDocumentField,
    }
  const manual = /^teamOpt\.start\.manual_(team_\d+)$/.exec(key)
  if (manual)
    return { teamId: manual[1]!, kqm: false, field: 'Manual' as const }
  const combo = /^kqmComboRotations_(team_\d+)$/.exec(key)
  if (combo)
    return {
      teamId: combo[1]!,
      kqm: true,
      field: 'CombinationRotations' as const,
    }
  const cons = /^kqmConsRotations_(team_\d+)_([a-zA-Z0-9]+)$/.exec(key)
  if (cons && allCharacterKeys.includes(cons[2] as CharacterKey))
    return {
      teamId: cons[1]!,
      kqm: true,
      field: 'ConstellationRotations' as const,
      character: cons[2]!,
    }
  return undefined
}

export function readRotationObject(raw: string | undefined) {
  try {
    const parsed: unknown = JSON.parse(raw ?? '{}')
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
      return parsed as Record<string, unknown>
  } catch {
    // Keep malformed legacy data available for recovery.
  }
  return undefined
}

const characterNames = new Map(
  allCharacterKeys.map((key) => [key.toLowerCase(), key])
)

export function legacyRotationMembers(
  records: ReadonlyArray<{
    field: RotationDocumentField
    raw: string
    character?: string
  }>
) {
  const members = new Set<string>()
  for (const { field, raw, character } of records) {
    if (character) members.add(character)
    if (field === 'Cons')
      for (const key of Object.keys(readRotationObject(raw) ?? {}))
        if (allCharacterKeys.includes(key as CharacterKey)) members.add(key)
    if (field === 'Text' || field === 'Opener' || field === 'Draft')
      for (const turn of raw.split(/->|→|=>|>|,|;|\n/)) {
        const words = turn.trim().split(/\s+/)
        for (let count = Math.min(words.length, 3); count > 0; count--) {
          const key = characterNames.get(
            words.slice(0, count).join('').toLowerCase()
          )
          if (!key) continue
          members.add(key)
          break
        }
      }
  }
  return members
}

/**
 * Stage old rotations and report which source entries are ready to delete after saving. The other
 * slots' teams (`others`) are asked for only when there are some.
 */
export function migrateLegacyRotations(
  storage: Storage,
  active: TeamDataManager,
  others: () => readonly TeamDataManager[]
) {
  const { database } = active
  type Entry = NonNullable<ReturnType<typeof legacyRotationKey>> & {
    key: string
    raw: string
    local: boolean
  }
  const groups = new Map<string, Entry[]>()
  const add = (key: string, local: boolean) => {
    const rotation = legacyRotationKey(key)
    if (!rotation) return
    const raw = local ? storage.getItem(key) : database.storage.getString(key)
    if (raw == null) return
    const id = rotation.kqm ? `${rotation.teamId}_kqm` : rotation.teamId
    const group = groups.get(id) ?? []
    group.push({ ...rotation, key, raw, local })
    groups.set(id, group)
  }
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (key) add(key, true)
  }
  // Older storage upgrades also moved the legacy constellation keys into the app database.
  if (!(database.storage instanceof DBLocalStorage))
    for (const key of database.storage.keys) add(key, false)

  const migrated: Entry[] = []
  const destinations = new Set<TeamDataManager>()
  const managers = groups.size ? [active, ...others()] : []
  for (const [id, group] of groups) {
    const teamId = group[0]!.teamId
    const members = legacyRotationMembers(group)
    const slots = managers.filter((manager) => manager.get(teamId))
    // (no slot has the team: it was deleted, and its rotation went with it)
    if (!slots.length) {
      migrated.push(...group)
      continue
    }
    const candidates = slots.filter((manager) => {
      const team = manager.get(teamId)!
      const roster = new Set(
        team.loadoutData.flatMap((datum) => {
          const key =
            datum && manager.database.teamChars.get(datum.teamCharId)?.key
          return key ? [key as string] : []
        })
      )
      return [...members].every((member) => roster.has(member))
    })
    // The old keys were shared by every database slot, so each slot with this team ID showed
    // the rotation: it goes to the ones whose roster has the members it names, or else to them all
    const owners = members.size && candidates.length ? candidates : slots
    for (const entry of group) {
      const { field, raw, character } = entry
      for (const owner of owners) {
        const existing = owner.getRotationField(id, field)
        let value = raw
        // (what the team already has is newer than the old copy: it stays)
        if (character) {
          const all = readRotationObject(existing) ?? {}
          const rotation = readRotationObject(raw)
          value =
            !rotation || all[character] !== undefined
              ? (existing ?? '{}')
              : JSON.stringify({ ...all, [character]: rotation })
        } else if (existing !== undefined) value = existing
        if (existing !== value) owner.setRotationField(id, field, value)
        destinations.add(owner)
      }
      migrated.push(entry)
    }
  }
  return { migrated, destinations }
}
