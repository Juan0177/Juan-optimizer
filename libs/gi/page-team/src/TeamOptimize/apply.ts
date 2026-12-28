import { objKeyMap } from '@genshin-optimizer/common/util'
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
  LocationCharacterKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedCharacter,
  Team,
} from '@genshin-optimizer/gi/db'
import { i18n } from '@genshin-optimizer/gi/i18n'
import { countUse } from '@genshin-optimizer/gi/usage'
import { uniqueName } from '../buildNames'

/** Which members a Save or an Equip applies to, and who keeps a weapon two of them share */
export interface ApplyOptions {
  /** The members to apply (absent: every member the result changes) */
  members?: readonly CharacterKey[]
  /** Per weapon two members' results share, the member who gets it (absent: as `sharedWeaponCopies`) */
  weaponKeepers?: Readonly<Record<string, CharacterKey>>
}

/** What an Equip puts on the members: a Team optimize result, or their saved builds (`teamBuildsEquip`) */
export type EquipSource = Pick<
  TeamOptResult,
  'builds' | 'weapons' | 'optimized'
>

/** An Equip's options: with `keepLoadouts`, the gear is the members' saved builds, which they keep using */
export interface EquipOptions extends ApplyOptions {
  keepLoadouts?: boolean
}

/**
 * The members' saved builds as an Equip's gear: each member on a saved build with gear (not one of
 * rolls or Direct stats), its artifacts (a piece deleted since: none in that slot) and weapon
 */
export function teamBuildsEquip(
  database: ArtCharDatabase,
  teamId: string
): EquipSource {
  const members = teamOptMembers(database, teamId).filter(
    (m) => !m.isTc && m.loadoutDatum.buildType === 'real'
  )
  return {
    builds: Object.fromEntries(
      members.map((m) => [
        m.characterKey,
        objKeyMap(allArtifactSlotKeys, (slotKey) => {
          const id = m.artifactIds[slotKey]
          return id && database.arts.get(id) ? id : undefined
        }),
      ])
    ),
    weapons: Object.fromEntries(
      members.flatMap((m) => (m.weaponId ? [[m.characterKey, m.weaponId]] : []))
    ),
    optimized: members.map((m) => m.characterKey),
  }
}

const picked = (options: ApplyOptions | undefined, key: CharacterKey) =>
  !options?.members || options.members.includes(key)

/** The optimized members whose build differs from what they have now */
export function changedMembers(
  database: ArtCharDatabase,
  teamId: string,
  result: TeamOptResult,
  options?: ApplyOptions
) {
  return teamOptMembers(database, teamId).filter(
    ({ characterKey, artifactIds, weaponId }) => {
      const build = result.builds[characterKey]
      const weapon = result.weapons?.[characterKey]
      return (
        picked(options, characterKey) &&
        result.optimized.includes(characterKey) &&
        ((!!build &&
          allArtifactSlotKeys.some((s) => build[s] !== artifactIds[s])) ||
          (!!weapon && weapon !== weaponId))
      )
    }
  )
}

/**
 * The members whose weapon in `result` another member uses too (a run sharing weapons, as if
 * there were a copy each), with the member who keeps it: the one `keepers` names, else its holder
 * when a member has it, else the first. Each of the others would need another copy; Equip leaves
 * them their own weapon.
 */
export function sharedWeaponCopies(
  database: ArtCharDatabase,
  teamId: string,
  result: EquipSource,
  keepers?: ApplyOptions['weaponKeepers']
) {
  const members = teamOptMembers(database, teamId).filter((m) => !m.isTc)
  const users = new Map<string, typeof members>()
  for (const m of members) {
    const id = result.weapons?.[m.characterKey] ?? m.weaponId
    if (id) users.set(id, [...(users.get(id) ?? []), m])
  }
  const copies = new Map<CharacterKey, CharacterKey>()
  for (const [id, sharing] of users) {
    if (sharing.length < 2) continue
    const holder = database.weapons.get(id)?.location
    const keeper =
      sharing.find((m) => m.characterKey === keepers?.[id]) ??
      sharing.find((m) => m.location === holder) ??
      sharing[0]
    for (const m of sharing)
      if (m !== keeper) copies.set(m.characterKey, keeper.characterKey)
  }
  return copies
}

/**
 * The optimized members Equip changes: the result's gear is not what the character wears, or the
 * member is on a saved build (Equip puts it on its equipped build, unless `keepLoadouts`)
 */
export function equipChanges(
  database: ArtCharDatabase,
  teamId: string,
  result: EquipSource,
  options?: EquipOptions
) {
  const copies = sharedWeaponCopies(
    database,
    teamId,
    result,
    options?.weaponKeepers
  )
  return teamOptMembers(database, teamId).flatMap((member) => {
    const { characterKey, loadoutDatum, isTc } = member
    const build = result.builds[characterKey]
    if (
      isTc ||
      !build ||
      !result.optimized.includes(characterKey) ||
      !picked(options, characterKey)
    )
      return []
    const char = database.chars.get(characterKey)
    const shared = result.weapons?.[characterKey] ?? member.weaponId
    // (a weapon another member keeps: this one keeps its own, else the keeper's swap gives it one)
    const weaponId = copies.has(characterKey)
      ? [member.weaponId, char?.equippedWeapon].find(
          (id) => !!id && id !== shared
        )
      : shared
    const changed =
      (!options?.keepLoadouts && loadoutDatum.buildType === 'real') ||
      allArtifactSlotKeys.some(
        (s) => (build[s] || '') !== (char?.equippedArtifacts[s] || '')
      ) ||
      (!!weaponId && weaponId !== char?.equippedWeapon)
    return changed ? [{ ...member, build, weaponId }] : []
  })
}

/** A character's gear in an Equip plan: per slot the artifact before and after, and the weapon */
export interface EquipGearChange {
  /** Where the gear is (a character's location: one for every Traveler) */
  location: LocationCharacterKey
  characterKey: CharacterKey
  slots: { slotKey: ArtifactSlotKey; before?: string; after?: string }[]
  /** `after` '': a starter weapon the database makes (the character gave up its own) */
  weapon?: { before?: string; after: string }
}

/** What Equip does, worked out without doing it */
export interface EquipPlan {
  /** The members it equips, each with its changes (none: only the switch off a saved build) */
  members: (EquipGearChange & {
    teamCharId: string
    /** On a saved build: Equip switches it to its equipped build (the saved build is kept) */
    fromSaved: boolean
  })[]
  /** The other characters whose gear it moves: each gets the piece the member had, or nothing */
  displaced: EquipGearChange[]
  /** Members sharing a result weapon who keep their own, with the member who gets it */
  sharedWeapon: { characterKey: CharacterKey; keeper: CharacterKey }[]
}

/**
 * The locations of artifacts and weapons as Equip moves them, as the database moves them: putting
 * a piece on a character swaps it with the one there, which goes where the piece was
 */
class GearSimulation {
  readonly #artLocation = new Map<string, LocationCharacterKey | ''>()
  readonly #artSlots = new Map<
    LocationCharacterKey,
    Partial<Record<ArtifactSlotKey, string>>
  >()
  readonly #weaponLocation = new Map<string, LocationCharacterKey | ''>()
  readonly #weapons = new Map<LocationCharacterKey, string>()
  constructor(readonly database: ArtCharDatabase) {}
  #slots(location: LocationCharacterKey) {
    let slots = this.#artSlots.get(location)
    if (!slots) {
      const char = this.database.chars.get(
        this.database.chars.LocationToCharacterKey(location)
      )
      slots = { ...(char?.equippedArtifacts ?? {}) }
      for (const slotKey of allArtifactSlotKeys)
        if (!slots[slotKey]) delete slots[slotKey]
      this.#artSlots.set(location, slots)
    }
    return slots
  }
  artifactAt(location: LocationCharacterKey, slotKey: ArtifactSlotKey) {
    return this.#slots(location)[slotKey]
  }
  #artifactLocation(id: string) {
    return this.#artLocation.has(id)
      ? this.#artLocation.get(id)!
      : (this.database.arts.get(id)?.location ?? '')
  }
  moveArtifact(id: string, to: LocationCharacterKey | '') {
    const art = this.database.arts.get(id)
    if (!art) return
    const from = this.#artifactLocation(id)
    if (from === to) return
    const { slotKey } = art
    const there = to ? this.#slots(to)[slotKey] : undefined
    if (there) this.#artLocation.set(there, from)
    if (from) {
      if (there) this.#slots(from)[slotKey] = there
      else delete this.#slots(from)[slotKey]
    }
    if (to) this.#slots(to)[slotKey] = id
    this.#artLocation.set(id, to)
  }
  weaponAt(location: LocationCharacterKey) {
    if (!this.#weapons.has(location))
      this.#weapons.set(
        location,
        this.database.chars.get(
          this.database.chars.LocationToCharacterKey(location)
        )?.equippedWeapon ?? ''
      )
    return this.#weapons.get(location)!
  }
  moveWeapon(id: string, to: LocationCharacterKey) {
    if (!this.database.weapons.get(id)) return
    const from = this.#weaponLocation.has(id)
      ? this.#weaponLocation.get(id)!
      : (this.database.weapons.get(id)?.location ?? '')
    if (from === to) return
    const there = this.weaponAt(to)
    if (there) this.#weaponLocation.set(there, from)
    // (a character left without a weapon gets a starter one: '')
    if (from) this.#weapons.set(from, there)
    this.#weapons.set(to, id)
    this.#weaponLocation.set(id, to)
  }
  /** The locations whose gear changed */
  touched() {
    return new Set([...this.#artSlots.keys(), ...this.#weapons.keys()])
  }
}

function gearChange(
  database: ArtCharDatabase,
  sim: GearSimulation,
  location: LocationCharacterKey
): EquipGearChange {
  const characterKey = database.chars.LocationToCharacterKey(location)
  const char = database.chars.get(characterKey)
  const slots = allArtifactSlotKeys.flatMap((slotKey) => {
    const before = char?.equippedArtifacts[slotKey] || undefined
    const after = sim.artifactAt(location, slotKey) || undefined
    return before === after ? [] : [{ slotKey, before, after }]
  })
  const beforeWeapon = char?.equippedWeapon || undefined
  const afterWeapon = sim.weaponAt(location)
  return {
    location,
    characterKey,
    slots,
    ...(afterWeapon !== (beforeWeapon ?? '') && {
      weapon: { before: beforeWeapon, after: afterWeapon },
    }),
  }
}

/** What Equip would move: the members' changes, and what the other characters would end up with */
export function planTeamEquip(
  database: ArtCharDatabase,
  teamId: string,
  result: EquipSource,
  options?: EquipOptions
): EquipPlan {
  const sim = new GearSimulation(database)
  const changes = equipChanges(database, teamId, result, options)
  for (const { build, weaponId, location } of changes) {
    if (weaponId && weaponId !== sim.weaponAt(location))
      sim.moveWeapon(weaponId, location)
    for (const slotKey of allArtifactSlotKeys) {
      const id = build[slotKey]
      if (id) sim.moveArtifact(id, location)
      else {
        const old = sim.artifactAt(location, slotKey)
        if (old) sim.moveArtifact(old, '')
      }
    }
  }
  const memberLocations = new Set(changes.map((m) => m.location))
  const copies = sharedWeaponCopies(
    database,
    teamId,
    result,
    options?.weaponKeepers
  )
  return {
    members: changes.map((m) => ({
      ...gearChange(database, sim, m.location),
      characterKey: m.characterKey,
      teamCharId: m.teamCharId,
      fromSaved: !options?.keepLoadouts && m.loadoutDatum.buildType === 'real',
    })),
    displaced: [...sim.touched()]
      .filter((location) => !memberLocations.has(location))
      .map((location) => gearChange(database, sim, location))
      .filter((change) => change.slots.length || change.weapon),
    sharedWeapon: [...copies]
      .filter(
        ([characterKey]) =>
          picked(options, characterKey) &&
          result.optimized.includes(characterKey)
      )
      .map(([characterKey, keeper]) => ({ characterKey, keeper })),
  }
}

type EquipmentUndo = NonNullable<Team['equipmentUndo']>

function locationChanges<Location extends string>(
  before: ReadonlyArray<{ id: string; location: Location }>,
  get: (id: string) => { location: Location } | undefined
) {
  return Object.fromEntries(
    before.flatMap(({ id, location }) => {
      const after = get(id)?.location
      return after !== undefined && after !== location
        ? [[id, { before: location, after }] as const]
        : []
    })
  )
}

function buildGear(database: ArtCharDatabase, id: string) {
  const build = database.builds.get(id)
  if (!build) return undefined
  // Save the slots in a consistent order, including slots absent in a JSON backup.
  const artifactIds = objKeyMap(
    allArtifactSlotKeys,
    (slot) => build.artifactIds[slot]
  )
  return { artifactIds, weaponId: build.weaponId }
}

/**
 * Which of an Equip's changes Undo can put back without moving anything Equip did not move: a
 * piece still where Equip put it, whose owner before is there, and whose owner holds now either
 * nothing in that slot or another piece Undo moves back. The rest are `conflicts`.
 */
export function teamEquipUndoStatus(
  database: ArtCharDatabase,
  undo: EquipmentUndo
) {
  const { artifacts, weapons, builds, loadouts = {} } = undo
  const owner = (location: string) =>
    location
      ? database.chars.get(
          database.chars.LocationToCharacterKey(
            location as LocationCharacterKey
          )
        )
      : undefined
  const arts = new Set(
    Object.entries(artifacts)
      .filter(([id, change]) => {
        const art = database.arts.get(id)
        return (
          !!art &&
          art.location === change.after &&
          (!change.before || !!owner(change.before))
        )
      })
      .map(([id]) => id)
  )
  // (one that would push a piece Undo does not move: left out, then the ones that relied on it)
  for (let changed = true; changed; ) {
    changed = false
    for (const id of [...arts]) {
      const { before } = artifacts[id]
      if (!before) continue
      const art = database.arts.get(id)!
      const there = owner(before)?.equippedArtifacts[art.slotKey]
      if (there && there !== id && !arts.has(there)) {
        arts.delete(id)
        changed = true
      }
    }
  }
  // (a weapon Equip took from the inventory goes back as the one it replaced does)
  const weaponMoves = Object.entries(weapons).filter(
    ([, change]) => !!change.before
  )
  const returning = new Set(
    Object.entries(weapons)
      .filter(
        ([id, change]) =>
          !change.before && database.weapons.get(id)?.location === change.after
      )
      .map(([id]) => id)
  )
  const weaponIds = new Set(
    weaponMoves
      .filter(
        ([id, change]) =>
          database.weapons.get(id)?.location === change.after &&
          (!change.before || !!owner(change.before))
      )
      .map(([id]) => id)
  )
  for (let changed = true; changed; ) {
    changed = false
    for (const id of [...weaponIds]) {
      const { before } = weapons[id]
      const there = owner(before)?.equippedWeapon
      if (
        there &&
        there !== id &&
        !weaponIds.has(there) &&
        !returning.has(there)
      ) {
        weaponIds.delete(id)
        changed = true
      }
    }
  }
  const buildIds = Object.entries(builds)
    .filter(
      ([id, change]) =>
        JSON.stringify(buildGear(database, id)) ===
          JSON.stringify(change.after) &&
        Object.values(change.before.artifactIds).every(
          (artId) => !artId || database.arts.get(artId)
        ) &&
        (!change.before.weaponId ||
          database.weapons.get(change.before.weaponId))
    )
    .map(([id]) => id)
  const loadoutIds = Object.entries(loadouts)
    .filter(([, buildId]) => !!database.builds.get(buildId))
    .map(([teamCharId]) => teamCharId)
  const conflicts = [
    ...Object.keys(artifacts)
      .filter((id) => !arts.has(id))
      .map((id) => ({ kind: 'artifact' as const, id })),
    ...weaponMoves
      .filter(([id]) => !weaponIds.has(id))
      .map(([id]) => ({ kind: 'weapon' as const, id })),
    ...Object.keys(builds)
      .filter((id) => !buildIds.includes(id))
      .map((id) => ({ kind: 'build' as const, id })),
    ...Object.keys(loadouts)
      .filter((id) => !loadoutIds.includes(id))
      .map((id) => ({ kind: 'loadout' as const, id })),
  ]
  return {
    artifacts: [...arts],
    weapons: [...weaponIds],
    builds: buildIds,
    loadouts: loadoutIds,
    conflicts,
    total:
      Object.keys(artifacts).length +
      weaponMoves.length +
      Object.keys(builds).length +
      Object.keys(loadouts).length,
  }
}

export function canUndoTeamEquip(
  database: ArtCharDatabase,
  undo: EquipmentUndo
) {
  return !teamEquipUndoStatus(database, undo).conflicts.length
}

/**
 * Puts an Equip back: everything, or with `partial` the changes that can go back safely (the
 * others are left where they are). Builds Equip made of displaced characters' gear are removed
 * when no team uses them. False when nothing (or, without `partial`, not everything) can go back.
 */
export function undoTeamEquip(
  database: ArtCharDatabase,
  teamId: string,
  { partial = false }: { partial?: boolean } = {}
) {
  const undo = database.teams.get(teamId)?.equipmentUndo
  if (!undo) return false
  const status = teamEquipUndoStatus(database, undo)
  if (status.conflicts.length && !partial) return false
  if (
    !status.artifacts.length &&
    !status.weapons.length &&
    !status.builds.length &&
    !status.loadouts.length
  )
    return false
  for (const id of status.artifacts) {
    const { before } = undo.artifacts[id]
    if (before) database.arts.set(id, { location: before })
  }
  for (const id of status.artifacts) {
    const { before } = undo.artifacts[id]
    if (!before) database.arts.set(id, { location: before })
  }
  for (const id of status.weapons)
    database.weapons.set(id, { location: undo.weapons[id].before })
  for (const id of status.builds)
    database.builds.set(id, undo.builds[id].before)
  for (const teamCharId of status.loadouts)
    database.teams.setLoadoutDatum(teamId, teamCharId, {
      buildType: 'real',
      buildId: undo.loadouts![teamCharId],
    })
  // (a backup is left when gear stays moved, or it is used or no longer the character's gear)
  if (!status.conflicts.length)
    for (const id of undo.backupBuildIds ?? []) {
      const build = database.builds.get(id)
      const char = build && database.chars.get(build.characterKey)
      if (
        char &&
        !database.teams.values.some((team) => usesBuild(team, id)) &&
        sameGear(buildGear(database, id), char)
      )
        database.builds.remove(id)
    }
  database.teams.set(teamId, { equipmentUndo: undefined })
  return true
}

const sameGear = (
  gear: ReturnType<typeof buildGear>,
  { equippedArtifacts, equippedWeapon }: ICachedCharacter
) =>
  !!gear &&
  gear.weaponId === equippedWeapon &&
  allArtifactSlotKeys.every(
    (slotKey) =>
      (gear.artifactIds[slotKey] || '') === (equippedArtifacts[slotKey] || '')
  )

const usesBuild = (team: Team, buildId: string) =>
  team.loadoutData.some(
    (datum) => datum?.buildId === buildId || datum?.compareBuildId === buildId
  )

/**
 * Puts the result on the team's characters: the artifacts and weapons move from whoever has them,
 * as when equipping from the optimizer, and a member on a saved build switches to its equipped
 * build (the saved build is left as it is; with `keepLoadouts` it stays on it). `backupName`: the
 * characters outside the members Equip takes gear from get a saved build of their gear first,
 * under this name.
 */
export function equipTeamResult(
  database: ArtCharDatabase,
  teamId: string,
  result: EquipSource,
  options?: EquipOptions & { backupName?: string }
) {
  const backupBuildIds: string[] = []
  if (options?.backupName)
    for (const { characterKey } of planTeamEquip(
      database,
      teamId,
      result,
      options
    ).displaced) {
      const char = database.chars.get(characterKey)
      if (
        !char ||
        database.builds.keys.some(
          (id) =>
            database.builds.get(id)?.characterKey === characterKey &&
            sameGear(buildGear(database, id), char)
        )
      )
        continue
      const id = database.builds.new({
        characterKey,
        name: uniqueName(
          database.builds.forCharacter(characterKey).map((b) => b.name),
          options.backupName
        ),
        artifactIds: { ...char.equippedArtifacts },
        weaponId: char.equippedWeapon,
        srcTeamId: teamId,
        updatedAt: Date.now(),
      })
      if (id) backupBuildIds.push(id)
    }
  const artsBefore = database.arts.values
  const weaponsBefore = database.weapons.values
  const loadouts: NonNullable<EquipmentUndo['loadouts']> = {}
  for (const member of equipChanges(database, teamId, result, options)) {
    const { build, weaponId, loadoutDatum, characterKey, location } = member
    if (!options?.keepLoadouts && loadoutDatum.buildType === 'real') {
      if (loadoutDatum.buildId)
        loadouts[member.teamCharId] = loadoutDatum.buildId
      database.teams.setLoadoutDatum(teamId, member.teamCharId, {
        buildType: 'equipped',
      })
    }
    const char = database.chars.get(characterKey)
    if (weaponId && weaponId !== char?.equippedWeapon)
      database.weapons.set(weaponId, { location })
    for (const slotKey of allArtifactSlotKeys) {
      const id = build[slotKey]
      if (id) database.arts.set(id, { location })
      else {
        const old = char?.equippedArtifacts[slotKey]
        if (old && database.arts.get(old))
          database.arts.set(old, { location: '' })
      }
    }
  }
  const artifacts = locationChanges(artsBefore, (id) => database.arts.get(id))
  const weapons = locationChanges(weaponsBefore, (id) =>
    database.weapons.get(id)
  )
  if (
    Object.keys(artifacts).length ||
    Object.keys(weapons).length ||
    Object.keys(loadouts).length
  )
    database.teams.set(teamId, {
      equipmentUndo: {
        artifacts,
        weapons,
        builds: {},
        loadouts,
        ...(backupBuildIds.length && { backupBuildIds }),
      },
    })
}

/** (in the site's language: what a saved build is called unless another format is set) */
export const defaultBuildNameFormat = (): string =>
  i18n.t?.(
    'page_team:teamOpt.result.defaultFormat',
    '{team} (team optimized)'
  ) || '{team} (team optimized)'

/**
 * Expands a saved build name format (supporting `{team}`) for a specific team.
 */
export function formatSavedBuildName(
  format: string,
  teamName: string,
  fallback = 'team optimized'
): string {
  const template = format.trim() || defaultBuildNameFormat()
  const base = teamName.trim()
  const filled = template
    .replace(/\{team\}/gi, base)
    .replace(/\s{2,}/g, ' ')
    .trim()
  return filled || base || fallback
}

/**
 * Infers a reusable `{team}` format string from a user-edited build name so saving
 * as default carries cleanly across other teams.
 */
export function inferBuildNameFormat(
  buildName: string,
  teamName: string
): string {
  const trimmed = buildName.trim()
  const base = teamName.trim()
  if (!trimmed) return defaultBuildNameFormat()
  if (base && trimmed.includes(base)) return trimmed.replace(base, '{team}')
  return trimmed
}

/**
 * The saved build a member could get the result in place of a new one: the saved build it is on,
 * when no other team uses it (or would go back to it): else Save makes a new build
 */
export function updatableBuild(
  database: ArtCharDatabase,
  teamId: string,
  buildId: string
): boolean {
  if (!buildId || !database.builds.get(buildId)) return false
  return database.teams.entries.every(
    ([id, team]) =>
      id === teamId ||
      (!usesBuild(team, buildId) &&
        !Object.values(team.savedOptimization ?? {}).some(
          (save) =>
            save.previousBuildId === buildId || save.savedBuildId === buildId
        ) &&
        !Object.values(team.equipmentUndo?.loadouts ?? {}).includes(buildId))
  )
}

/**
 * Per member a Save would change: its saved build, whether Save can put the result in it, and
 * whether this team's Save made it (Save updates those by default)
 */
export function saveTargets(
  database: ArtCharDatabase,
  teamId: string,
  result: TeamOptResult,
  options?: ApplyOptions
) {
  return changedMembers(database, teamId, result, options)
    .filter((member) => member.loadoutDatum.buildType !== 'tc')
    .map(({ characterKey, teamCharId, loadoutDatum }) => {
      const build =
        loadoutDatum.buildType === 'real'
          ? database.builds.get(loadoutDatum.buildId)
          : undefined
      const updatable =
        !!build && updatableBuild(database, teamId, loadoutDatum.buildId)
      return {
        characterKey,
        teamCharId,
        buildId: build ? loadoutDatum.buildId : undefined,
        buildName: build?.name,
        updatable,
        teamMade: updatable && build?.srcTeamId === teamId,
      }
    })
}

export type SaveTarget = ReturnType<typeof saveTargets>[number]

/**
 * Saves the result per member and switches the team to the builds: nothing is moved between
 * characters (the builds can be equipped later, from each member's build list). A member in
 * `update` whose saved build no other team uses gets the result in that build (its gear before is
 * kept, for Restore); the others get a new build.
 */
export function saveTeamResult(
  database: ArtCharDatabase,
  teamId: string,
  result: TeamOptResult,
  name: string,
  options?: ApplyOptions & { update?: readonly CharacterKey[] }
) {
  countUse('save-build')
  const saved: NonNullable<Team['savedOptimization']> = {}
  const now = Date.now()
  for (const member of changedMembers(database, teamId, result, options)) {
    const { characterKey, teamCharId, loadoutDatum } = member
    if (loadoutDatum.buildType === 'tc') continue
    const weaponId =
      result.weapons?.[characterKey] ??
      database.teams.getLoadoutWeaponId(loadoutDatum)
    const artifactIds = result.builds[characterKey]!
    const updating =
      !!options?.update?.includes(characterKey) &&
      loadoutDatum.buildType === 'real' &&
      updatableBuild(database, teamId, loadoutDatum.buildId)
    if (updating) {
      const previousGear = buildGear(database, loadoutDatum.buildId)!
      database.builds.set(loadoutDatum.buildId, {
        artifactIds: { ...artifactIds },
        weaponId,
        srcTeamId: teamId,
        updatedAt: now,
      })
      saved[teamCharId] = {
        previousType: 'real',
        previousBuildId: loadoutDatum.buildId,
        savedBuildId: loadoutDatum.buildId,
        previousGear,
        savedGear: buildGear(database, loadoutDatum.buildId),
      }
      continue
    }
    const buildId = database.builds.new({
      characterKey,
      name,
      artifactIds,
      weaponId,
      srcTeamCharId: teamCharId,
      srcTeamId: teamId,
      updatedAt: now,
    })
    if (buildId)
      saved[teamCharId] = {
        previousType: loadoutDatum.buildType,
        previousBuildId: loadoutDatum.buildId,
        savedBuildId: buildId,
      }
  }
  if (!Object.keys(saved).length) return
  database.teams.set(teamId, (team) => {
    team.savedOptimization = saved
    team.loadoutData = team.loadoutData.map((datum) => {
      const choice = datum && saved[datum.teamCharId]
      return datum && choice
        ? { ...datum, buildType: 'real', buildId: choice.savedBuildId }
        : datum
    })
  })
}

/**
 * Restore the loadout selection, and the gear of a build Save updated in place. The new saved
 * builds are still available in the build list. False when a member was moved since, or a build
 * Save updated was changed since.
 */
export function restoreTeamBuilds(database: ArtCharDatabase, teamId: string) {
  const team = database.teams.get(teamId)
  const saved = team?.savedOptimization
  if (
    !team ||
    !saved ||
    !Object.entries(saved).every(
      ([id, change]) =>
        team.loadoutData.some(
          (datum) =>
            datum?.teamCharId === id &&
            datum.buildType === 'real' &&
            datum.buildId === change.savedBuildId
        ) &&
        (change.previousType === 'equipped' ||
          !!database.builds.get(change.previousBuildId)) &&
        (!change.previousGear ||
          JSON.stringify(buildGear(database, change.savedBuildId)) ===
            JSON.stringify(change.savedGear))
    )
  )
    return false

  for (const change of Object.values(saved))
    if (change.previousGear)
      database.builds.set(change.savedBuildId, change.previousGear)
  database.teams.set(teamId, (draft) => {
    draft.loadoutData = draft.loadoutData.map((datum) => {
      const change = datum && saved[datum.teamCharId]
      return datum && change
        ? {
            ...datum,
            buildType: change.previousType,
            buildId: change.previousBuildId,
          }
        : datum
    })
    delete draft.savedOptimization
  })
  return true
}
