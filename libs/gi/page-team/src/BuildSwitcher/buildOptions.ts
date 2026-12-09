import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  BuildTc,
  LoadoutDatum,
} from '@genshin-optimizer/gi/db'

/** What a build is, to the player: the equipped gear, a saved snapshot, or a theorycraft build of a kind */
export type BuildKind =
  | 'equipped'
  | 'saved'
  | 'directStats'
  | 'tc'
  | 'import'
  | 'kqm'

export const isTcKind = (kind: BuildKind) =>
  kind !== 'equipped' && kind !== 'saved'

/** A build a member can switch to */
export interface BuildOption {
  /** 'equipped', `real:<id>` or `tc:<id>` */
  key: string
  kind: BuildKind
  /** The loadout fields that put the member on it */
  datum: Pick<LoadoutDatum, 'buildType'> &
    Partial<Pick<LoadoutDatum, 'buildId' | 'buildTcId'>>
  name: string
  description: string
  weaponKey?: WeaponKey
  /** Its sets of 2 pieces or more, the largest first */
  sets: { setKey: ArtifactSetKey; count: number }[]
  /** Its artifacts (0 for a theorycraft build) */
  pieces: number
  active: boolean
  /** Saved by this team or this loadout (listed first) */
  own: boolean
  /** The other teams on it (as their build) */
  otherTeams: number
  /** The teammates whose build in use has one of its pieces (each piece can be worn once) */
  conflicts: CharacterKey[]
}

export const buildTcKindOf = (buildTc: BuildTc): BuildKind =>
  buildTc.origin === 'import'
    ? 'import'
    : buildTc.origin === 'kqm'
      ? 'kqm'
      : buildTc.directStats
        ? 'directStats'
        : 'tc'

function setsOf(
  database: ArtCharDatabase,
  artifactIds: Partial<Record<ArtifactSlotKey, string | undefined>>
) {
  const counts = new Map<ArtifactSetKey, number>()
  for (const slotKey of allArtifactSlotKeys) {
    const setKey = database.arts.get(artifactIds[slotKey])?.setKey
    if (setKey) counts.set(setKey, (counts.get(setKey) ?? 0) + 1)
  }
  return [...counts]
    .filter(([, count]) => count >= 2)
    .map(([setKey, count]) => ({ setKey, count: count >= 4 ? 4 : 2 }))
    .sort((a, b) => b.count - a.count)
}

/** The gear each other member of the team uses now (none for a theorycraft build) */
function teammateGear(
  database: ArtCharDatabase,
  teamId: string,
  teamCharId: string
) {
  return (database.teams.get(teamId)?.loadoutData ?? []).flatMap((datum) => {
    if (!datum || datum.teamCharId === teamCharId || datum.buildType === 'tc')
      return []
    const characterKey = database.teamChars.get(datum.teamCharId)?.key
    if (!characterKey) return []
    const artifactIds = new Set(
      Object.values(database.teams.getLoadoutArtifactIds(datum)).filter(
        (id): id is string => !!id
      )
    )
    return [
      {
        characterKey,
        artifactIds,
        weaponId: database.teams.getLoadoutWeaponId(datum),
      },
    ]
  })
}

/** Each build a member can switch to: Equipped, then saved builds (its own first), then theorycraft ones */
export function memberBuildOptions(
  database: ArtCharDatabase,
  teamId: string,
  teamCharId: string
) {
  const loadout = database.teamChars.get(teamCharId)
  const datum = database.teams.getLoadoutDatum(teamId, teamCharId)
  if (!loadout || !datum) return undefined
  const characterKey = loadout.key
  const teammates = teammateGear(database, teamId, teamCharId)
  const conflictsOf = (
    artifactIds: Partial<Record<ArtifactSlotKey, string | undefined>>,
    weaponId: string | undefined
  ) =>
    teammates
      .filter(
        (mate) =>
          (!!weaponId && mate.weaponId === weaponId) ||
          allArtifactSlotKeys.some((slotKey) => {
            const id = artifactIds[slotKey]
            return !!id && mate.artifactIds.has(id)
          })
      )
      .map((mate) => mate.characterKey)
  const otherTeamsOn = (match: (d: LoadoutDatum) => boolean) =>
    database.teams.entries.filter(
      ([id, team]) =>
        id !== teamId && team.loadoutData.some((d) => !!d && match(d))
    ).length
  const pieceCount = (ids: Partial<Record<ArtifactSlotKey, string>>) =>
    allArtifactSlotKeys.filter((slotKey) => database.arts.get(ids[slotKey]))
      .length

  const char = database.chars.get(characterKey)
  const equipped: BuildOption = {
    key: 'equipped',
    kind: 'equipped',
    datum: { buildType: 'equipped' },
    name: '',
    description: '',
    weaponKey: database.weapons.get(char?.equippedWeapon)?.key,
    sets: setsOf(database, char?.equippedArtifacts ?? {}),
    pieces: pieceCount(char?.equippedArtifacts ?? {}),
    active: datum.buildType === 'equipped',
    own: false,
    otherTeams: 0,
    conflicts: conflictsOf(char?.equippedArtifacts ?? {}, char?.equippedWeapon),
  }
  const saved = database.builds
    .entriesForCharacter(characterKey, teamCharId)
    .map(([id, build]): BuildOption => {
      const artifactIds = build.artifactIds
      return {
        key: `real:${id}`,
        kind: 'saved',
        datum: { buildType: 'real', buildId: id },
        name: build.name,
        description: build.description,
        weaponKey: database.weapons.get(build.weaponId)?.key,
        sets: setsOf(database, artifactIds),
        pieces: pieceCount(artifactIds as Record<ArtifactSlotKey, string>),
        active: datum.buildType === 'real' && datum.buildId === id,
        own: build.srcTeamId === teamId || build.srcTeamCharId === teamCharId,
        otherTeams: otherTeamsOn(
          (d) => d.buildType === 'real' && d.buildId === id
        ),
        conflicts: conflictsOf(artifactIds, build.weaponId),
      }
    })
  const tc = database.buildTcs
    .entriesForCharacter(characterKey, teamCharId)
    .map(([id, buildTc]): BuildOption => {
      const kind = buildTcKindOf(buildTc)
      const sets = Object.entries(buildTc.artifact.sets ?? {})
        .filter(([, count]) => (count ?? 0) >= 2)
        .map(([setKey, count]) => ({
          setKey: setKey as ArtifactSetKey,
          count: count as number,
        }))
        .sort((a, b) => b.count - a.count)
      return {
        key: `tc:${id}`,
        kind,
        datum: { buildType: 'tc', buildTcId: id },
        name: buildTc.name,
        description: buildTc.description,
        weaponKey: kind === 'directStats' ? undefined : buildTc.weapon.key,
        sets: kind === 'directStats' ? [] : sets,
        pieces: 0,
        active: datum.buildType === 'tc' && datum.buildTcId === id,
        own: buildTc.srcTeamCharId === teamCharId,
        otherTeams: otherTeamsOn(
          (d) => d.buildType === 'tc' && d.buildTcId === id
        ),
        conflicts: [],
      }
    })
  const ownFirst = (options: BuildOption[]) => [
    ...options.filter((o) => o.own),
    ...options.filter((o) => !o.own),
  ]
  return {
    characterKey,
    equipped,
    saved: ownFirst(saved),
    tc: ownFirst(tc),
  }
}

export type MemberBuildOptions = NonNullable<
  ReturnType<typeof memberBuildOptions>
>

/** The option in use: the slot's build */
export const activeOption = (options: MemberBuildOptions) =>
  [options.equipped, ...options.saved, ...options.tc].find((o) => o.active) ??
  options.equipped

/**
 * Options matching a search: by name, description or kind word, a theorycraft build of any kind
 * also by “Theorycraft” (case and accents ignored)
 */
export function filterOptions(
  options: readonly BuildOption[],
  query: string,
  kindLabel: (kind: BuildKind) => string
) {
  const fold = (s: string) =>
    s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return [...options]
  return options.filter((o) => {
    const kind =
      isTcKind(o.kind) && o.kind !== 'tc'
        ? `${kindLabel(o.kind)} ${kindLabel('tc')}`
        : kindLabel(o.kind)
    const text = fold(`${o.name} ${o.description} ${kind}`)
    return words.every((w) => text.includes(w))
  })
}
