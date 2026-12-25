// juanlab: find the best teams, who brings a real build and who gets a TC build
import {
  kqmConstellation,
  kqmDefaultExcludedWeapons,
  kqmExcludedWeapons,
  kqmWeapons,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  signatureWeapons,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOptKqm,
  TeamOptLockedWeapon,
} from '@genshin-optimizer/gi/db'
import { getCharWeaponType, getWeaponStat } from '@genshin-optimizer/gi/stats'
import { isOwned } from './ownedCharacters'
import { savedTc } from './savedTc'

export type MemberSource =
  | {
      kind: 'own'
      /**
       * 'tc': a TC build the user has saved (`buildTcId`), used as it is; it wears nothing. 'free': made
       * for this team of pieces no one wears (`freeBuilds`)
       */
      from: 'team' | 'equipped' | 'tc' | 'free'
      weaponId: string
      artifactIds: string[]
      buildTcId?: string
    }
  /**
   * `owned`: it is dealt the user's weapons. Not when only a saved row added it (`isOwned`), nor in
   * the mode 'tc': it plays with KQM's
   */
  | { kind: 'tc'; owned: boolean; constellation: number }
  /** Mode 'fill': a real build is to be made of the free pieces, before the team is run */
  | { kind: 'free'; constellation: number }
  /** Modes 'mine' and 'fill': it has nothing to join with */
  | { kind: 'none'; constellation: number }

/**
 * What a search's teams are made of: 'mixed', a real build, else a TC one saved, else a new TC one;
 * 'mine', real builds only; 'fill', those and, for owned characters without one, one made of the free
 * pieces; 'tc', TC builds only, those saved or new, with KQM's weapons
 */
export const sourceModes = ['mixed', 'mine', 'fill', 'tc'] as const
export type SourceMode = (typeof sourceModes)[number]
export const isMine = (mode?: SourceMode) => mode === 'mine' || mode === 'fill'

type Sources = Partial<Record<CharacterKey, MemberSource>>

/** Constellations chosen for the search: they count for members with a TC build only */
export type ChosenConstellations = Partial<Record<CharacterKey, number>>

/** A real build, when it has a weapon of the character's type and five artifacts */
function ownSource(
  database: ArtCharDatabase,
  characterKey: CharacterKey,
  from: 'team' | 'equipped',
  weaponId: string | undefined,
  artifacts: Record<string, string | undefined>
): MemberSource | undefined {
  const weapon = weaponId ? database.weapons.get(weaponId) : undefined
  if (
    !weapon ||
    getWeaponStat(weapon.key).weaponType !== getCharWeaponType(characterKey)
  )
    return undefined
  const artifactIds = allArtifactSlotKeys.flatMap((slot) => {
    const id = artifacts[slot]
    return id && database.arts.get(id) ? [id] : []
  })
  if (artifactIds.length !== allArtifactSlotKeys.length) return undefined
  return { kind: 'own', from, weaponId: weapon.id, artifactIds }
}

/** The constellation saved with a character: what its real build plays at */
export const savedConstellation = (
  database: ArtCharDatabase,
  characterKey: CharacterKey
) => database.chars.get(characterKey)?.constellation ?? 0

/**
 * The constellation a member with a TC build plays at unless one is chosen: the one saved, KQM's for a
 * character not owned or saved at C0. (That C0 mostly says nothing: the app and gc-web add characters at
 * it)
 */
const tcConstellation = (
  database: ArtCharDatabase,
  characterKey: CharacterKey
) =>
  savedConstellation(database, characterKey) || kqmConstellation(characterKey)

/** The constellation a member plays at unless one is chosen, by its build outside any candidate team */
export function memberConstellation(
  database: ArtCharDatabase,
  characterKey: CharacterKey,
  openTeamId?: string,
  mode?: SourceMode
): number {
  const source = memberSource(database, characterKey, openTeamId, mode)
  return source.kind === 'own'
    ? ownConstellation(database, characterKey, source)
    : source.constellation
}

/** The constellation a member plays its own build at: a saved TC build's, where it has one */
export const ownConstellation = (
  database: ArtCharDatabase,
  characterKey: CharacterKey,
  source: MemberSource
): number =>
  (source.kind === 'own' && source.buildTcId
    ? database.buildTcs.get(source.buildTcId)?.character?.constellation
    : undefined) ?? savedConstellation(database, characterKey)

/**
 * A character's source outside any team: own when it has a weapon and 5 artifacts equipped, else when
 * the user has saved a TC build of it (`savedTc`).
 * A member of `openTeamId` uses the saved build chosen there, when it is complete. `mode`: which of
 * these count (`SourceMode`)
 */
export function memberSource(
  database: ArtCharDatabase,
  characterKey: CharacterKey,
  openTeamId?: string,
  mode: SourceMode = 'mixed'
): MemberSource {
  const real =
    mode === 'tc' ? undefined : realSource(database, characterKey, openTeamId)
  if (real) return real
  const owned = isOwned(database, characterKey)
  if (isMine(mode))
    return {
      kind: mode === 'fill' && owned ? 'free' : 'none',
      constellation: savedConstellation(database, characterKey),
    }
  const buildTcId = savedTc(database, characterKey, openTeamId)
  if (buildTcId)
    return { kind: 'own', from: 'tc', weaponId: '', artifactIds: [], buildTcId }
  return {
    kind: 'tc',
    owned: owned && mode !== 'tc',
    constellation: tcConstellation(database, characterKey),
  }
}

/** The build chosen in the open team, else the gear worn: complete ones only */
function realSource(
  database: ArtCharDatabase,
  characterKey: CharacterKey,
  openTeamId?: string
): MemberSource | undefined {
  const datum = openTeamId
    ? teamOptMembers(database, openTeamId).find(
        (m) => m.characterKey === characterKey
      )?.loadoutDatum
    : undefined
  // (a TC build chosen there is no real build: the equipped gear counts)
  const chosen =
    datum?.buildType === 'real'
      ? ownSource(
          database,
          characterKey,
          'team',
          database.teams.getLoadoutWeaponId(datum),
          database.teams.getLoadoutArtifactIds(datum)
        )
      : undefined
  if (chosen) return chosen
  const char = database.chars.get(characterKey)
  return char && isOwned(database, characterKey)
    ? ownSource(
        database,
        characterKey,
        'equipped',
        char.equippedWeapon,
        char.equippedArtifacts
      )
    : undefined
}

/** The members wearing a piece or a weapon another member wears too */
function sharing(sources: Sources): CharacterKey[] {
  const wearers = new Map<string, CharacterKey[]>()
  for (const [key, source] of Object.entries(sources) as [
    CharacterKey,
    MemberSource,
  ][])
    if (source.kind === 'own')
      for (const id of [source.weaponId, ...source.artifactIds])
        if (id) wearers.set(id, [...(wearers.get(id) ?? []), key])
  return [...new Set([...wearers.values()].filter((w) => w.length > 1).flat())]
}

/**
 * The sources of one candidate team after conflicts, its TC members at the `constellations` chosen;
 * undefined: two real builds share a piece or a weapon, or one has nothing to join with
 */
export function teamSources(
  database: ArtCharDatabase,
  members: readonly CharacterKey[],
  openTeamId?: string,
  constellations: ChosenConstellations = {},
  mode?: SourceMode
): Sources | undefined {
  const sources: Sources = Object.fromEntries(
    members.map((key) => [key, memberSource(database, key, openTeamId, mode)])
  )
  if (Object.values(sources).some(({ kind }) => kind === 'none'))
    return undefined
  for (;;) {
    const shared = sharing(sources)
    if (!shared.length) {
      for (const key of members) {
        const source = sources[key]!
        if (source.kind === 'tc')
          sources[key] = {
            ...source,
            constellation: constellations[key] ?? source.constellation,
          }
      }
      return sources
    }
    const chosen = shared.filter((key) => {
      const source = sources[key]!
      return source.kind === 'own' && source.from === 'team'
    })
    if (!chosen.length) return undefined
    for (const key of chosen)
      sources[key] = memberSource(database, key, undefined, mode)
    if (chosen.some((key) => sources[key]!.kind === 'none')) return undefined
  }
}

/** An owned TC member while weapons are dealt to it */
interface Hand {
  characterKey: CharacterKey
  /** What it may be dealt, best first; a user's lock has the other weapons to fall back to */
  tiers: WeaponKey[][]
  keys: WeaponKey[]
}

/**
 * An owned TC member's choices among the weapons with a free copy: its chosen signature, else its
 * locked ones; then every other one of its type but those turned off by hand: the user has the ones
 * KQM leaves out by default
 */
function handOf(
  characterKey: CharacterKey,
  fits: readonly WeaponKey[],
  kqm: TeamOptKqm,
  free: ReadonlyMap<WeaponKey, number[]>
): Hand {
  const signature = signatureWeapons[characterKey]
  const choice = kqm.signature?.[characterKey]
  const locks = new Set(kqm.lockedWeapons?.[characterKey]?.map((w) => w.key))
  const owned = fits
    .filter((key) => free.has(key))
    .sort((a, b) => getWeaponStat(b).rarity - getWeaponStat(a).rarity)
  // (a user's lock wins over the exclusions and over “No sig”, as in KQM)
  const chosen = choice ? owned.filter((key) => key === signature) : []
  const locked = owned.filter((key) => locks.has(key))
  const off = kqmExcludedWeapons(kqm)
  for (const key of kqmDefaultExcludedWeapons()) off.delete(key)
  const others = owned.filter(
    (key) =>
      !off.has(key) &&
      !kqm.excludedWeaponMembers?.[key]?.includes(characterKey) &&
      !(choice === 0 && key === signature)
  )
  const lock = chosen.length ? chosen : locked
  return {
    characterKey,
    tiers: lock.length ? [lock, others] : [others],
    keys: [],
  }
}

/**
 * Deals the free copies: one each first, moving others to another of their weapons when that
 * leaves no one empty-handed; then in turns, until no one can take another
 */
function deal(
  hands: readonly Hand[],
  free: ReadonlyMap<WeaponKey, number[]>
): void {
  const isFree = (key: WeaponKey) =>
    hands.filter((h) => h.keys.includes(key)).length < free.get(key)!.length
  // the member's first weapon
  const place = (hand: Hand, seen: Set<WeaponKey>): boolean => {
    const open = hand.tiers[0]!.find(isFree)
    if (open) {
      hand.keys = [open]
      return true
    }
    for (const key of hand.tiers[0]!) {
      if (seen.has(key)) continue
      seen.add(key)
      for (const other of hands)
        if (other !== hand && other.keys.includes(key) && place(other, seen)) {
          hand.keys = [key]
          return true
        }
    }
    return false
  }
  // (those with a lock first)
  const order = [...hands].sort((a, b) => b.tiers.length - a.tiers.length)
  for (const hand of order)
    while (!place(hand, new Set()) && hand.tiers.length > 1) hand.tiers.shift()
  for (let dealt = true; dealt; ) {
    dealt = false
    for (const hand of order) {
      const key = hand.tiers[0]!.find(
        (k) => !hand.keys.includes(k) && isFree(k)
      )
      if (!key) continue
      hand.keys.push(key)
      dealt = true
    }
  }
}

/**
 * KQM settings for the TC members of a team: constellations, and owned weapons as `lockedWeapons`.
 * `taken`: weapon ids that are neither free nor dealt, as those another team uses
 */
export function tcKqmSettings(
  database: ArtCharDatabase,
  sources: Sources,
  kqm: TeamOptKqm,
  taken: ReadonlySet<string> = new Set()
): Pick<
  TeamOptKqm,
  'constellations' | 'lockedWeapons' | 'excludedWeaponMembers' | 'signature'
> {
  const entries = Object.entries(sources) as [CharacterKey, MemberSource][]
  const held = new Set([
    ...taken,
    ...entries.flatMap(([, s]) => (s.kind === 'own' ? [s.weaponId] : [])),
  ])
  // the refinements of the copies neither taken nor held by an own member, the highest first
  const free = new Map<WeaponKey, number[]>()
  for (const { id, key, refinement } of database.weapons.values)
    if (!held.has(id)) free.set(key, [...(free.get(key) ?? []), refinement])
  for (const refinements of free.values()) refinements.sort((a, b) => b - a)
  const ownedKeys = new Set(database.weapons.values.map((w) => w.key))

  const constellations = { ...kqm.constellations }
  const signature = { ...kqm.signature }
  const members: { characterKey: CharacterKey; fits: WeaponKey[] }[] = []
  const hands: Hand[] = []
  for (const [characterKey, source] of entries) {
    if (source.kind !== 'tc') continue
    constellations[characterKey] = source.constellation
    // every weapon of its type, in KQM's order
    const fits = kqmWeapons(characterKey, kqm, { all: true }).map((w) => w.key)
    members.push({ characterKey, fits })
    // (one that owns nothing of its type keeps KQM's settings)
    if (!source.owned || !fits.some((key) => ownedKeys.has(key))) continue
    hands.push(handOf(characterKey, fits, kqm, free))
    // (a chosen signature would override the lock made here; “No sig” stays)
    if (signature[characterKey]) delete signature[characterKey]
  }
  deal(hands, free)

  const lockedWeapons = { ...kqm.lockedWeapons }
  const excluded = { ...kqm.excludedWeaponMembers }
  const exclude = (key: WeaponKey, characterKey: CharacterKey) => {
    excluded[key] = [...new Set([...(excluded[key] ?? []), characterKey])]
  }
  // each copy dealt takes the next refinement, in team order
  const dealt = new Map<WeaponKey, number>()
  for (const { characterKey, tiers, keys } of hands) {
    const locks: TeamOptLockedWeapon[] = keys.map((key) => {
      const used = dealt.get(key) ?? 0
      dealt.set(key, used + 1)
      return { key, refinement: free.get(key)![used] }
    })
    for (const key of tiers[0]!)
      if (!keys.includes(key)) exclude(key, characterKey)
    if (locks.length) lockedWeapons[characterKey] = locks
    else delete lockedWeapons[characterKey]
  }

  // without a lock of ours, KQM must not offer a weapon whose copies are all held or dealt
  for (const { characterKey, fits } of members) {
    if (hands.some((h) => h.characterKey === characterKey && h.keys.length))
      continue
    const gone = new Set(
      fits.filter(
        (key) =>
          ownedKeys.has(key) &&
          (dealt.get(key) ?? 0) >= (free.get(key)?.length ?? 0)
      )
    )
    for (const key of gone) exclude(key, characterKey)
    // (a lock or a chosen signature would bring it back)
    const locks = lockedWeapons[characterKey]?.filter((w) => !gone.has(w.key))
    if (locks?.length) lockedWeapons[characterKey] = locks
    else delete lockedWeapons[characterKey]
    const weapon = signatureWeapons[characterKey]
    if (signature[characterKey] && weapon && gone.has(weapon))
      delete signature[characterKey]
  }
  const filled = <T extends object>(record: T) =>
    Object.keys(record).length ? record : undefined
  return {
    constellations: filled(constellations),
    lockedWeapons: filled(lockedWeapons),
    excludedWeaponMembers: filled(excluded),
    signature: filled(signature),
  }
}
