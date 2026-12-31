import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import { kqmMemberConstellation } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  mainPart,
  memberSteps,
  parseRotation,
  supportPart,
  swapRotationMembers,
} from '@genshin-optimizer/engine/sim'
import {
  tabStartsWithoutEnergy,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import { signatureWeapons } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  LoadoutDatum,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm, initTeamOpt } from '@genshin-optimizer/gi/db'
import type { i18n } from 'i18next'
import { memberNamesOf } from './memberNames'
import { applySavedRotation, applySavedRotationAsync } from './rotationReplay'
import {
  kqmRotationId,
  runPlayedRotationKey,
  savedTimingText,
  setWrittenRotation,
  writtenRotationOf,
} from './rotationStore'
import { savedRunOf } from './savedRun'
import { sortedJson } from './useTeamOpt'

/**
 * The KQM settings a version takes from its original, so that versions compare like for like: the
 * artifact standard, weapons and sets, refinements, constellations, levels, enemy and extra buffs. A
 * version keeps its own rotation, the switches its rotation sets, its locked weapons, and the ER
 * targets worked out for it (the same way as the original's).
 */
export const KQM_SHARED = [
  'enemy',
  'talents',
  'standard',
  'memberStandards',
  'constellations',
  'levels',
  'refinement5',
  'refinement4',
  'refinementStandard5',
  'refinementBp',
  'refinementStandard4',
  'compareRefinements',
  'excludedWeapons',
  'excludedWeaponMembers',
  'weaponList',
  'refinements',
  'excludedSets',
  'weaponEnergy',
  'bonusStats',
] as const satisfies readonly (keyof TeamOptKqm)[]

/** A team's own constellations over the family's (a version's) */
type OwnCons = Partial<Record<CharacterKey, number>>
const ownConsOf = (database: ArtCharDatabase, teamId: string): OwnCons =>
  database.teams.get(teamId)?.versionCons ?? {}

/**
 * The shared settings of `kqm`, its constellations made `cons` (absent: its own), the members
 * in `without` left out of them
 */
const sharedOf = (
  kqm: TeamOptKqm | undefined,
  { cons, without = {} }: { cons?: OwnCons; without?: OwnCons } = {}
) => {
  const shared = Object.fromEntries(
    KQM_SHARED.flatMap((key) =>
      kqm?.[key] === undefined ? [] : [[key, kqm[key]]]
    )
  ) as Partial<TeamOptKqm>
  const constellations: OwnCons = { ...(cons ?? kqm?.constellations ?? {}) }
  for (const k of Object.keys(constellations))
    if (constellations[k as CharacterKey] === undefined || k in without)
      delete constellations[k as CharacterKey]
  if (Object.keys(constellations).length) shared.constellations = constellations
  else delete shared.constellations
  return shared
}

/** The original of a team that is a version (one whose original is gone is its own) */
export function versionRoot(database: ArtCharDatabase, teamId: string) {
  const root = database.teams.get(teamId)?.versionOf
  return root && database.teams.get(root) ? root : teamId
}

/** An original's versions, oldest first */
export function versionsOf(database: ArtCharDatabase, rootId: string) {
  return database.teams.keys.filter(
    (id) => id !== rootId && database.teams.get(id)?.versionOf === rootId
  )
}

/** The rotation timing a family shares, as its original's is saved */
export const familyTiming = (database: ArtCharDatabase, teamId: string) =>
  writtenRotationOf(database, kqmRotationId(versionRoot(database, teamId)))
    .timing

/**
 * What a version's run depends on from its original: the shared settings and the rotation's
 * timing (rotations counted, the opener), as JSON. Runs with another are out of date.
 */
export function kqmSharedKey(
  database: ArtCharDatabase,
  teamId: string,
  /** Shared settings there were once (`kqmSetupKey`) */
  once: Record<string, unknown> = {},
  timing = familyTiming(database, teamId)
) {
  const rootId = versionRoot(database, teamId)
  const rootKqm = database.teams.get(rootId)?.teamOpt?.kqm
  const sig = signatureOf(database, teamId)
  const kept = keepsTeammates(database, teamId)
  const rootSummary = kept
    ? database.teamKqmResults.getSummary(rootId)
    : undefined
  const locks = locksOf(database, teamId)
  return sortedJson({
    // (the constellations it plays at: the family's with its own over them, its members' only)
    kqm: {
      ...sharedOf(rootKqm, { cons: consFor(database, teamId, rootKqm) }),
      levels: ownLevels(database, teamId, rootKqm),
      ...once,
    },
    timing,
    // (its own signature weapon choices and locks)
    ...(Object.keys(sig).length ? { sig } : {}),
    // (its teammates' builds: the original's run it took them from)
    ...(kept
      ? {
          keep: rootSummary
            ? { total: rootSummary.total, gear: rootSummary.gear }
            : null,
        }
      : {}),
    ...(locks.weapons ? { locks: locks.weapons } : {}),
    ...(locks.sets ? { setLocks: locks.sets } : {}),
  })
}

/** A team's own locks (`TeamOptKqm.lockedWeapons`, `lockedSets`), its members' */
function locksOf(database: ArtCharDatabase, teamId: string) {
  const members = new Set<string>(
    teamOptMembers(database, teamId).map((m) => m.characterKey)
  )
  const kqm = database.teams.get(teamId)?.teamOpt?.kqm
  const own = (record: object | undefined) =>
    Object.fromEntries(
      Object.entries(record ?? {}).filter(([k, v]) => v && members.has(k))
    )
  const weapons = own(kqm?.lockedWeapons)
  const sets = own(kqm?.lockedSets)
  return {
    ...(Object.keys(weapons).length && { weapons }),
    ...(Object.keys(sets).length && { sets }),
  }
}

/**
 * Whether a team's saved KQM run is for its settings, rotation and members now (a version's: for
 * the family's shared settings as they are)
 */
export function kqmRunFresh(database: ArtCharDatabase, teamId: string) {
  const summary = database.teamKqmResults.getSummary(teamId)
  const members = teamOptMembers(database, teamId).map(
    (m) => m.characterKey as string
  )
  return (
    !!summary &&
    summary.settings === kqmSharedKey(database, teamId) &&
    summary.rotation === runPlayedRotationKey(database, teamId) &&
    summary.members.length === members.length &&
    summary.members.every((m) => members.includes(m))
  )
}

/** Whether a version keeps its teammates' gear from its original (`TeamOptKqm.keepTeammates`) */
export const keepsTeammates = (database: ArtCharDatabase, teamId: string) =>
  versionRoot(database, teamId) !== teamId &&
  !!database.teams.get(teamId)?.teamOpt?.kqm?.keepTeammates

/**
 * A version's members that differ from its original's: not in it, or at another constellation or
 * signature weapon choice than there
 */
export function versionChangedMembers(
  database: ArtCharDatabase,
  teamId: string
): CharacterKey[] {
  const rootId = versionRoot(database, teamId)
  const rootKqm = database.teams.get(rootId)?.teamOpt?.kqm
  const inRoot = teamOptMembers(database, rootId).map((m) => m.characterKey)
  const consRoot = consFor(database, rootId, rootKqm)
  const consOwn = consFor(database, teamId, rootKqm)
  const sigRoot = signatureOf(database, rootId)
  const sigOwn = signatureOf(database, teamId)
  return teamOptMembers(database, teamId)
    .map((m) => m.characterKey)
    .filter(
      (k) =>
        !inRoot.includes(k) ||
        consOwn[k] !== consRoot[k] ||
        sigOwn[k] !== sigRoot[k]
    )
}

/**
 * What a version that keeps its teammates' gear runs from: its original's saved builds, and the
 * members searched (the changed ones; the others keep their builds). Absent for a team that does
 * not keep them; `noOriginalRun` while the original has no run for its settings now.
 */
export function keptTeammates(
  database: ArtCharDatabase,
  teamId: string
):
  | { from: Partial<Record<CharacterKey, KqmBuild>>; only: CharacterKey[] }
  | 'noOriginalRun'
  | undefined {
  if (!keepsTeammates(database, teamId)) return undefined
  const rootId = versionRoot(database, teamId)
  const saved = database.teamKqmResults.getRun(rootId)
  if (!saved || !kqmRunFresh(database, rootId)) return 'noOriginalRun'
  const run = savedRunOf(saved)
  if (run.type !== 'done' || !run.result?.builds) return 'noOriginalRun'
  return {
    from: run.result.builds,
    only: versionChangedMembers(database, teamId),
  }
}

/**
 * The constellations a team of the family plays at, each of its members': its own, else the
 * family's (its default when the family has none set)
 */
function consFor(
  database: ArtCharDatabase,
  teamId: string,
  rootKqm: TeamOptKqm | undefined
): OwnCons {
  const own = ownConsOf(database, teamId)
  return Object.fromEntries(
    teamOptMembers(database, teamId).map(({ characterKey: k }) => [
      k,
      own[k] ?? kqmMemberConstellation(k, rootKqm),
    ])
  )
}

/**
 * The levels of `kqm` that are a team's: its members' (a family sets those of every version's
 * members; absent: all at 90)
 */
export function ownLevels(
  database: ArtCharDatabase,
  teamId: string,
  kqm: TeamOptKqm | undefined
): TeamOptKqm['levels'] {
  const own = teamOptMembers(database, teamId).flatMap(({ characterKey: k }) =>
    kqm?.levels?.[k] ? [[k, kqm.levels[k]] as const] : []
  )
  return own.length ? Object.fromEntries(own) : undefined
}

/**
 * Makes a version its family's original (the old original one of its versions): every team keeps
 * the settings and constellations it plays at, so its results still hold. Whether it did.
 */
export function makeOriginal(
  database: ArtCharDatabase,
  teamId: string,
  names: { i18n: i18n; gender: GenderKey }
): boolean {
  const oldRoot = versionRoot(database, teamId)
  if (oldRoot === teamId) return false
  // (its own copy of the family's settings may predate the original's last change)
  syncVersion(database, teamId, names)
  const oldKqm = database.teams.get(oldRoot)?.teamOpt?.kqm
  const family = [oldRoot, ...versionsOf(database, oldRoot)]
  // (each team's constellations as it plays them, before the family's change)
  const playing = new Map(
    family.map((id) => [id, consFor(database, id, oldKqm)] as const)
  )
  const newCons: OwnCons = {
    ...oldKqm?.constellations,
    ...playing.get(teamId),
  }
  database.teams.set(teamId, (team) => {
    delete team.versionOf
    delete team.versionCons
    delete team.showInTeams
    team.teamOpt = {
      ...(team.teamOpt ?? initTeamOpt()),
      kqm: {
        ...(team.teamOpt?.kqm ?? defaultTeamOptKqm),
        constellations: newCons,
      },
    }
    // (an original has no original to keep its teammates' gear from)
    delete team.teamOpt.kqm?.keepTeammates
  })
  const newKqm = database.teams.get(teamId)?.teamOpt?.kqm
  for (const id of family) {
    if (id === teamId) continue
    const own = Object.fromEntries(
      Object.entries(playing.get(id) ?? {}).filter(
        ([k, n]) => n !== kqmMemberConstellation(k as CharacterKey, newKqm)
      )
    ) as OwnCons
    database.teams.set(id, (team) => {
      team.versionOf = teamId
      if (id === oldRoot) delete team.showInTeams
      if (Object.keys(own).length) team.versionCons = own
      else delete team.versionCons
    })
  }
  return true
}

/** Toggles whether a version is also listed on the main Teams tab. */
export function setShowInTeams(
  database: ArtCharDatabase,
  teamId: string,
  show: boolean
): boolean {
  const team = database.teams.get(teamId)
  if (!team?.versionOf) return false
  if (!!team.showInTeams === show) return false
  database.teams.set(teamId, (t) => {
    if (show) t.showInTeams = true
    else delete t.showInTeams
  })
  return true
}

// An immediate run or navigation must see the original's updated attacks even if the worker is busy.
const pending = new WeakMap<ArtCharDatabase, Map<string, () => void>>()

export function followVersionSettings(
  database: ArtCharDatabase,
  teamId: string,
  names: { i18n: i18n; gender: GenderKey }
) {
  const rootId = versionRoot(database, teamId)
  const jobs = pending.get(database) ?? new Map<string, () => void>()
  pending.set(database, jobs)
  const settings = { ...names, kqm: true }
  const flush = () => {
    if (jobs.get(rootId) !== flush) return
    jobs.delete(rootId)
    applySavedRotation(database, rootId, settings)
  }
  let revision = 0
  const replay = () => {
    const current = ++revision
    jobs.set(rootId, flush)
    const cancelled = () => current !== revision || jobs.get(rootId) !== flush
    void applySavedRotationAsync(database, rootId, settings, cancelled).then(
      () => {
        if (!cancelled()) jobs.delete(rootId)
      }
    )
  }
  const stop = database.teams.follow(teamId, () =>
    pushVersionSettings(database, teamId, names, replay)
  )
  globalThis.addEventListener?.('pagehide', flush)
  return () => {
    stop()
    globalThis.removeEventListener?.('pagehide', flush)
    flush()
  }
}

/**
 * A version's shared settings and rotation timing made its original's again; its rotation is
 * played again (at the new constellations or timing) when they change. Whether anything did.
 */
export function syncVersion(
  database: ArtCharDatabase,
  teamId: string,
  names: { i18n: i18n; gender: GenderKey }
): boolean {
  pending.get(database)?.get(teamId)?.()
  const rootId = versionRoot(database, teamId)
  if (rootId === teamId) return false
  const rootKqm = database.teams.get(rootId)?.teamOpt?.kqm
  const ownKqm = database.teams.get(teamId)?.teamOpt?.kqm
  // (the family's, with its own constellations over them)
  const target = sharedOf(rootKqm, {
    cons: { ...rootKqm?.constellations, ...ownConsOf(database, teamId) },
  })
  const settingsChanged = sortedJson(target) !== sortedJson(sharedOf(ownKqm))
  const timing = savedTimingText(database, kqmRotationId(rootId))
  const timingChanged =
    timing !== savedTimingText(database, kqmRotationId(teamId))
  if (!settingsChanged && !timingChanged) return false
  if (settingsChanged)
    database.teams.set(teamId, (team) => {
      const kqm: TeamOptKqm = structuredClone(
        team.teamOpt?.kqm ?? defaultTeamOptKqm
      )
      for (const key of KQM_SHARED) delete kqm[key]
      team.teamOpt = {
        ...(team.teamOpt ?? initTeamOpt()),
        kqm: { ...kqm, ...structuredClone(target) },
      }
    })
  if (timingChanged)
    database.teams.setRotationField(kqmRotationId(teamId), 'Timing', timing)
  applySavedRotation(database, teamId, { kqm: true, ...names })
  return true
}

/**
 * The shared settings and rotation timing changed on a version's page made its original's (so the
 * whole family's: the others take them before they run); the original's rotation is played again
 * when they change. Whether anything did.
 */
export function pushVersionSettings(
  database: ArtCharDatabase,
  teamId: string,
  names: { i18n: i18n; gender: GenderKey },
  replay?: () => void
): boolean {
  const rootId = versionRoot(database, teamId)
  if (rootId === teamId) return false
  const ownKqm = database.teams.get(teamId)?.teamOpt?.kqm
  const rootKqm = database.teams.get(rootId)?.teamOpt?.kqm
  const own = ownConsOf(database, teamId)
  // (its own constellations changed here stay its own; the rest are the family's)
  const ownNow: OwnCons = Object.fromEntries(
    Object.keys(own).map((k) => [
      k,
      ownKqm?.constellations?.[k as CharacterKey] ?? own[k as CharacterKey],
    ])
  )
  const ownChanged = sortedJson(ownNow) !== sortedJson(own)
  const pushed = sharedOf(ownKqm, {
    cons: {
      ...ownKqm?.constellations,
      ...Object.fromEntries(
        Object.keys(own).map((k) => [
          k,
          rootKqm?.constellations?.[k as CharacterKey],
        ])
      ),
    },
  })
  const settingsChanged = sortedJson(pushed) !== sortedJson(sharedOf(rootKqm))
  const timing = savedTimingText(database, kqmRotationId(teamId))
  const timingChanged =
    timing !== savedTimingText(database, kqmRotationId(rootId))
  if (ownChanged)
    database.teams.set(teamId, (team) => {
      team.versionCons = ownNow
    })
  if (!settingsChanged && !timingChanged) return ownChanged
  if (settingsChanged)
    database.teams.set(rootId, (team) => {
      const kqm: TeamOptKqm = structuredClone(
        team.teamOpt?.kqm ?? defaultTeamOptKqm
      )
      for (const key of KQM_SHARED) delete kqm[key]
      team.teamOpt = {
        ...(team.teamOpt ?? initTeamOpt()),
        kqm: { ...kqm, ...structuredClone(pushed) },
      }
    })
  if (timingChanged)
    database.teams.setRotationField(kqmRotationId(rootId), 'Timing', timing)
  if (replay) replay()
  else applySavedRotation(database, rootId, { kqm: true, ...names })
  return true
}

/** A part in a first rotation that starts without Energy: its Bursts only when they are ready */
const partWithoutEnergy = (part: string) => part.replace(/\bQ\b(?!\?)/g, 'Q?')

/**
 * A tab's rotation of the original (`rid`) for a version: each one swapped in plays its usual
 * support part (`supportPart`) at the first step of the one it replaces, in the first rotation too
 * when that one had a step there
 */
function swappedRotation(
  database: ArtCharDatabase,
  rid: string,
  members: readonly CharacterKey[],
  swaps: readonly VersionSwap[],
  { i18n, gender }: { i18n: i18n; gender: GenderKey },
  /** The fight starts without Energy (`tabStartsWithoutEnergy`) */
  withoutEnergy: boolean,
  partOverrides?: Partial<Record<CharacterKey, string>>
) {
  const names = memberNamesOf(
    members.map((characterKey) => ({ characterKey })),
    i18n,
    gender
  )
  const { text, opener } = writtenRotationOf(database, rid)
  // (the member with the most actions, the main DPS: one taking its place plays its own main part,
  // from its templates)
  const actions = new Map<CharacterKey, number>()
  for (const step of parseRotation(text, names).steps)
    actions.set(
      step.characterKey,
      (actions.get(step.characterKey) ?? 0) + step.actions.length
    )
  const main = members.reduce((a, b) =>
    (actions.get(b) ?? 0) > (actions.get(a) ?? 0) ? b : a
  )
  const parts = swaps.map(({ from, to }) => {
    const custom = partOverrides?.[to]?.trim()
    return {
      from,
      name: memberNamesOf([{ characterKey: to }], i18n, gender)[0].name,
      ...(from === main
        ? { part: custom || mainPart(to) || supportPart(to), longest: true }
        : { part: custom || supportPart(to) }),
    }
  })
  return {
    text: text.trim() ? swapRotationMembers(text, names, parts) : '',
    opener: opener.trim()
      ? swapRotationMembers(
          opener,
          names,
          parts.map(({ part, ...swap }) =>
            memberSteps(opener, names, swap.from).length
              ? {
                  ...swap,
                  part: withoutEnergy ? partWithoutEnergy(part) : part,
                }
              : { from: swap.from, name: swap.name }
          )
        )
      : '',
  }
}

/**
 * The KQM rotation a version of a team starts with, before it is made (to show and edit): the
 * original's, swapped
 */
export function versionRotation(
  database: ArtCharDatabase,
  teamId: string,
  swaps: readonly VersionSwap[],
  names: { i18n: i18n; gender: GenderKey },
  partOverrides?: Partial<Record<CharacterKey, string>>
) {
  const rootId = versionRoot(database, teamId)
  const members = teamOptMembers(database, rootId).map((m) => m.characterKey)
  return swappedRotation(
    database,
    kqmRotationId(rootId),
    members,
    swaps,
    names,
    tabStartsWithoutEnergy(database, rootId, true),
    partOverrides
  )
}

/**
 * A version's name: its members, "Flins | Columbina | Ineffa | Sucrose", those with their own
 * constellation with it ("Sucrose C2")
 */
export function versionName(
  members: readonly CharacterKey[],
  constellations: OwnCons,
  { i18n, gender }: { i18n: i18n; gender: GenderKey },
  /** Its members' signature weapons (`TeamOptKqm.signature`): " R1", " no sig" */
  signature: OwnCons = {}
) {
  return memberNamesOf(
    members.map((characterKey) => ({ characterKey })),
    i18n,
    gender
  )
    .map(({ characterKey, name }) => {
      const c = constellations[characterKey]
      const r = signature[characterKey]
      return `${name}${c === undefined ? '' : ` C${c}`}${r === undefined ? '' : r ? ` R${r}` : ' no sig'}`
    })
    .join(' | ')
}

/** A team's own signature weapon choices (`TeamOptKqm.signature`), its members' with one */
export function signatureOf(
  database: ArtCharDatabase,
  teamId: string,
  members: readonly CharacterKey[] = teamOptMembers(database, teamId).map(
    (m) => m.characterKey
  )
): OwnCons {
  const chosen = database.teams.get(teamId)?.teamOpt?.kqm?.signature ?? {}
  return Object.fromEntries(
    members.flatMap((k) =>
      chosen[k] !== undefined && signatureWeapons[k] ? [[k, chosen[k]]] : []
    )
  )
}

/** A swap in a version: a member of the original, and who takes its place */
export interface VersionSwap {
  from: CharacterKey
  to: CharacterKey
}

/**
 * The swaps once a member is picked for the slot of the original's `from`: it takes that slot. One
 * picked from another slot leaves it to that slot's original member. Members of the original stay in
 * their own slots, so one put in another slot swaps places with who is there. Undefined when the team
 * stays as it is (one already in it, at its own slot).
 */
export function pickVersionMember(
  members: readonly CharacterKey[],
  swaps: readonly VersionSwap[],
  from: CharacterKey,
  to: CharacterKey
): VersionSwap[] | undefined {
  const shown = members.map((k) => swaps.find((s) => s.from === k)?.to ?? k)
  const at = members.indexOf(from)
  const was = shown.indexOf(to)
  if (at < 0 || was === at || (was >= 0 && members[was] === to)) return
  const team = shown.map((k, i) => (i === was ? members[i] : k))
  team[at] = to
  const ins = team.filter((k) => !members.includes(k))
  const outs = members.flatMap((k, i) => (team.includes(k) ? [] : [i]))
  const stay = new Set(outs.map((i) => team[i]).filter((k) => ins.includes(k)))
  const rest = ins.filter((k) => !stay.has(k))
  return outs.map((i) => ({
    from: members[i],
    to: stay.has(team[i]) ? team[i] : rest.shift()!,
  }))
}

/**
 * A new version of a team (`rootId`, or the original of a version): a team of its own with members
 * swapped or other constellations (or both), under the original's KQM settings. Each one swapped in plays its usual
 * support part (`supportPart`) at the first step of the one it replaces. Its id ('' when the swaps
 * do not fit the team).
 */
/**
 * A version's own constellations, signature weapons and name changed in place (its members,
 * builds and rotation kept): what Edit saves. Whether it changed.
 */
export function editVersion(
  database: ArtCharDatabase,
  teamId: string,
  { i18n, gender }: { i18n: i18n; gender: GenderKey },
  /** Its own constellations, over the family's (its members': those that differ count) */
  constellations: OwnCons = {},
  /** Its members' signature weapons (`TeamOptKqm.signature`: 0 none, 1–5 its refinement) */
  signature: OwnCons = {},
  /** Its name; absent or blank: `versionName`'s */
  name?: string,
  /** juanlab: its teammates keep the original's builds (absent: as it is) */
  keepTeammates?: boolean
): boolean {
  const rootId = versionRoot(database, teamId)
  const team = database.teams.get(teamId)
  if (rootId === teamId || !team) return false
  const rootKqm = database.teams.get(rootId)?.teamOpt?.kqm
  const members = teamOptMembers(database, teamId).map((m) => m.characterKey)
  const cons = Object.fromEntries(
    Object.entries(constellations).filter(
      ([k, n]) =>
        members.includes(k as CharacterKey) &&
        Number.isInteger(n) &&
        n! >= 0 &&
        n! <= 6 &&
        n !== kqmMemberConstellation(k as CharacterKey, rootKqm)
    )
  ) as OwnCons
  const sig = Object.fromEntries(
    Object.entries(signature).filter(
      ([k, r]) =>
        members.includes(k as CharacterKey) &&
        signatureWeapons[k as CharacterKey] &&
        Number.isInteger(r) &&
        r! >= 0 &&
        r! <= 5
    )
  ) as OwnCons
  const nextName =
    name?.trim() || versionName(members, cons, { i18n, gender }, sig)
  const keep = keepTeammates ?? keepsTeammates(database, teamId)
  const before = sortedJson([
    team.name,
    team.versionCons ?? {},
    signatureOf(database, teamId),
    keepsTeammates(database, teamId),
  ])
  if (sortedJson([nextName, cons, sig, keep]) === before) return false
  database.teams.set(teamId, (t) => {
    t.name = nextName
    if (Object.keys(cons).length) t.versionCons = cons
    else delete t.versionCons
    const kqm: TeamOptKqm = {
      ...structuredClone(t.teamOpt?.kqm ?? defaultTeamOptKqm),
      constellations: { ...rootKqm?.constellations, ...cons },
    }
    if (Object.keys(sig).length) kqm.signature = sig
    else delete kqm.signature
    if (keep) kqm.keepTeammates = true
    else delete kqm.keepTeammates
    t.teamOpt = { ...(t.teamOpt ?? initTeamOpt()), kqm }
  })
  return true
}

export function createVersion(
  database: ArtCharDatabase,
  teamId: string,
  swaps: readonly VersionSwap[],
  { i18n, gender }: { i18n: i18n; gender: GenderKey },
  /** Its rotation on both tabs, as chosen; absent: each tab's of the original's, swapped */
  rotation?: { text: string; opener: string },
  /** Its own constellations, over the family's (its members': those that differ count) */
  constellations: OwnCons = {},
  /** Its name; absent or blank: `versionName`'s */
  name?: string,
  /**
   * A team of the family it copies (Duplicate): its members' builds and switches, and with no
   * `rotation`, its rotations; it may then be made without a change (another rotation)
   */
  base?: string,
  /** Its members' signature weapons (`TeamOptKqm.signature`: 0 none, 1–5 its refinement) */
  signature: OwnCons = {},
  /** Whether to also list this version on the main Teams tab (default: false) */
  showInTeams = false,
  /** juanlab: its teammates keep the original's builds (`TeamOptKqm.keepTeammates`) */
  keepTeammates = false
): string {
  const rootId = versionRoot(database, teamId)
  const root = database.teams.get(rootId)
  if (!root) return ''
  const baseId = base && versionRoot(database, base) === rootId ? base : rootId
  const baseTeam = database.teams.get(baseId)
  if (!baseTeam) return ''
  const members = teamOptMembers(database, rootId).map((m) => m.characterKey)
  const froms = swaps.map((s) => s.from)
  const tos = swaps.map((s) => s.to)
  const team2 = members.map((k) => swaps.find((s) => s.from === k)?.to ?? k)
  const gone = teamOptMembers(database, baseId)
    .map((m) => m.characterKey)
    .filter((k) => !team2.includes(k))
  const rootKqm = root.teamOpt?.kqm
  const cons = Object.fromEntries(
    Object.entries(constellations).filter(
      ([k, n]) =>
        team2.includes(k as CharacterKey) &&
        Number.isInteger(n) &&
        n! >= 0 &&
        n! <= 6 &&
        n !== kqmMemberConstellation(k as CharacterKey, rootKqm)
    )
  ) as OwnCons
  const sig = Object.fromEntries(
    Object.entries(signature).filter(
      ([k, r]) =>
        team2.includes(k as CharacterKey) &&
        signatureWeapons[k as CharacterKey] &&
        Number.isInteger(r) &&
        r! >= 0 &&
        r! <= 5
    )
  ) as OwnCons
  if (
    (!base &&
      !swaps.length &&
      !Object.keys(cons).length &&
      !Object.keys(sig).length) ||
    new Set(froms).size !== froms.length ||
    new Set(tos).size !== tos.length ||
    froms.some((k) => !members.includes(k)) ||
    tos.some((k) => members.includes(k))
  )
    return ''
  // (by the original's slots: who each holds)
  const slots = root.loadoutData.map((datum) => {
    const key = database.teamChars.get(datum?.teamCharId)?.key
    return key && (swaps.find((s) => s.from === key)?.to ?? key)
  })
  const keyOf = (datum?: LoadoutDatum) =>
    database.teamChars.get(datum?.teamCharId)?.key
  // (one the copied team or the original has keeps its loadout)
  const loadoutOf = (k: CharacterKey) =>
    [...baseTeam.loadoutData, ...root.loadoutData].find((d) => keyOf(d) === k)
  const id = database.teams.duplicate(baseId)
  if (!id) return ''
  database.teams.set(id, (team) => {
    team.name = name?.trim() || versionName(team2, cons, { i18n, gender }, sig)
    team.versionOf = rootId
    if (showInTeams) team.showInTeams = true
    else delete team.showInTeams
    team.loadoutData = baseTeam.loadoutData.map((datum, i) => {
      const want = slots[i]
      return !want || keyOf(datum) === want
        ? datum
        : (loadoutOf(want) ??
            ({ teamCharId: database.teamChars.new(want) } as LoadoutDatum))
    })
    if (Object.keys(cons).length) team.versionCons = cons
    else delete team.versionCons
    const teamOpt = structuredClone(team.teamOpt ?? initTeamOpt())
    if (Object.keys(cons).length || baseId !== rootId)
      teamOpt.kqm = {
        ...(teamOpt.kqm ?? defaultTeamOptKqm),
        constellations: { ...rootKqm?.constellations, ...cons },
      }
    if (Object.keys(sig).length)
      teamOpt.kqm = { ...(teamOpt.kqm ?? defaultTeamOptKqm), signature: sig }
    else if (teamOpt.kqm) delete teamOpt.kqm.signature
    if (keepTeammates)
      teamOpt.kqm = { ...(teamOpt.kqm ?? defaultTeamOptKqm), keepTeammates }
    else if (teamOpt.kqm) delete teamOpt.kqm.keepTeammates
    for (const k of gone) {
      delete teamOpt.attacks[k]
      delete teamOpt.kqm?.attacks?.[k]
      delete teamOpt.kqm?.passives?.[k]
      delete teamOpt.kqm?.lockedWeapons?.[k]
      delete teamOpt.kqm?.lockedSets?.[k]
    }
    if (teamOpt.onField && gone.includes(teamOpt.onField))
      delete teamOpt.onField
    if (teamOpt.kqm) {
      if (teamOpt.kqm.onField && gone.includes(teamOpt.kqm.onField))
        delete teamOpt.kqm.onField
      // (worked out again for its own rotation, as the original's were; ones typed by hand are
      // kept, for the members they were typed for)
      if (teamOpt.kqm.energySource !== 'manual') {
        delete teamOpt.kqm.energyRecharge
        delete teamOpt.kqm.energyCalculator
      }
      delete teamOpt.kqm.energyRotation
    }
    team.teamOpt = teamOpt
  })
  for (const [rid, baseRid] of [
    [id, baseId],
    [kqmRotationId(id), kqmRotationId(baseId)],
  ]) {
    setWrittenRotation(
      database,
      rid,
      rotation ??
        (baseId === rootId
          ? swappedRotation(
              database,
              rid,
              members,
              swaps,
              { i18n, gender },
              tabStartsWithoutEnergy(database, id, rid !== id)
            )
          : writtenRotationOf(database, baseRid))
    )
    for (const field of [
      'ConstellationRotations',
      'CombinationRotations',
    ] as const)
      database.teams.setRotationField(rid, field, null)
  }
  applySavedRotation(database, id, { kqm: true, i18n, gender })
  applySavedRotation(database, id, { kqm: false, i18n, gender })
  return id
}
