import { isFavonius } from '@genshin-optimizer/engine/energy'
import type {
  CharacterKey,
  GenderKey,
  WeaponKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys, allWeaponKeys } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  ICachedWeapon,
  TeamEnergyCritHit,
  TeamEnergyTrace,
  TeamOptBuffState,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import type { Data, NumNode, OptNode } from '@genshin-optimizer/gi/wr'
import { constant, data, input } from '@genshin-optimizer/gi/wr'
import { attackSegments } from './attackSegments'
import type { BuffContext, TeamDataOverrides } from './data'
import { buffContextKey } from './data'
import { memberWeapon, teamOptMembers } from './members'
import {
  attackLayer,
  contextSource,
  reactionAttackNode,
  reactionContributions,
  sharedSource,
  snapshotReader,
  type TeamSource,
} from './teamSources'

type TeamView = NonNullable<ReturnType<TeamSource['group']>>

/** These members' Favonius hits in the traces, by their contexts' keys */
export function tracedCritHits(
  traces: readonly (TeamEnergyTrace | undefined)[],
  members?: readonly CharacterKey[]
) {
  const hits = new Map<string, TeamEnergyCritHit>()
  for (const trace of traces)
    for (const hit of trace?.critHits ?? [])
      if (!members || members.includes(hit.characterKey)) hits.set(hit.key, hit)
  return hits
}

/** The members holding a Favonius weapon */
export const favoniusHolders = (
  weapons: Partial<Record<CharacterKey, WeaponKey | undefined>>
) =>
  (Object.entries(weapons) as [CharacterKey, WeaponKey | undefined][])
    .filter(([, weapon]) => isFavonius(weapon))
    .map(([key]) => key)

/**
 * The chance the highest of a shared reaction's contributions, each rolled, is a CRIT: kqmsim
 * gives the reaction's hit the CRIT of its first contributor once ranked by damage
 */
export function topContributorCrit(
  contributions: readonly { base: number; crit: number; chance: number }[]
) {
  let total = 0
  for (let mask = 0; mask < 1 << contributions.length; mask++) {
    let probability = 1
    let top = Number.NEGATIVE_INFINITY
    let topCrits = false
    contributions.forEach((c, i) => {
      const crits = !!(mask & (1 << i))
      probability *= crits ? c.chance : 1 - c.chance
      const damage = crits ? c.crit : c.base
      if (damage > top) {
        top = damage
        topCrits = crits
      }
    })
    if (topCrits) total += probability
  }
  return total
}

const GEAR_KEYS = new Set<string>([...allWeaponKeys, ...allArtifactSetKeys])

/**
 * The weapon and artifact sets each member holds in `overrides`, for those given both there (a
 * KQM state's); the others' unknown
 */
function heldGear(overrides: TeamDataOverrides) {
  const held = new Map<string, Set<string>>()
  for (const [ck, weapon] of Object.entries(overrides.weapons ?? {})) {
    const arts = overrides.arts?.[ck as CharacterKey]
    if (!weapon || !arts) continue
    const sets = Array.isArray(arts)
      ? (arts as ICachedArtifact[]).map((a) => a.setKey)
      : Object.keys((arts as Data & { artSet?: object }).artSet ?? {})
    held.set(ck, new Set<string>([weapon.key, ...sets]))
  }
  return held
}

/**
 * A hit's buff context without the weapon and set effects of gear their owner does not hold
 * (`heldGear`): nothing reads those, so the team data is the same, and the hits of one context
 * share it. The candidate weapons' and sets' effects are in every hit's states, whichever are on.
 */
function heldOnly<T extends { owner: string; path: readonly string[] }>(
  list: readonly T[],
  held: ReadonlyMap<string, ReadonlySet<string>>
) {
  return list.filter(({ owner, path }) => {
    const gear = held.get(owner)
    return !gear || !GEAR_KEYS.has(path[0]) || gear.has(path[0])
  })
}

/**
 * Each Favonius hit's CRIT chance in these traces (`critHits`) for these builds (`overrides`;
 * absent: the members' own), by its context's key; only the hits of `holders`. A hit's own: its
 * attack's, with the buffs it lands with. A Lunar or Stellar reaction's: `topContributorCrit`. A
 * hit dealing no damage triggers nothing (kqmsim). A context the builds can't read is left out
 * (the calculator then assumes 50%).
 */
export function favoniusCritChances(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  traces: readonly (TeamEnergyTrace | undefined)[],
  holders: readonly CharacterKey[],
  overrides: TeamDataOverrides = {}
): Record<string, number> {
  const chances: Record<string, number> = {}
  const hits = tracedCritHits(traces, holders)
  if (!hits.size) return chances
  const members = teamOptMembers(database, teamId)
  const held = heldGear(overrides)
  const { excluded: off = [], states: on = [], ...shared } = overrides
  const prepared = [...hits].map(([key, found]) => {
    const hit = held.size ? heldHit(found, held) : found
    const { attack } = hit
    const context: BuffContext = {
      excluded: heldOnly(
        [...off, ...attackSegments({ ...attack, hits: 1 })[0].excluded],
        held
      ),
      states: heldOnly([...on, ...(attack.states ?? [])], held),
    }
    return { key, hit, context, active: attack.onField ?? hit.characterKey }
  })
  // every context the hits are read in: their own, and the ones their stat snapshots and
  // contributors captured
  const contexts = new Map<string, BuffContext>()
  const want = (context: BuffContext) =>
    contexts.set(buffContextKey(context), context)
  for (const { hit, context } of prepared) {
    const { attack } = hit
    want(context)
    for (const states of Object.values(attack.reactionContributorStates ?? {}))
      if (states) want({ excluded: [], states })
    if (attack.statSnapshots?.length) {
      want({ excluded: [], states: attack.states ?? [] })
      for (const { states } of attack.statSnapshots)
        want({ excluded: [], states })
    }
  }
  // (one team calculation for them all, each read with its own switches: `sharedSource`)
  const source =
    sharedSource(database, teamId, gender, shared, undefined, contexts) ??
    contextSource(database, teamId, gender, overrides)
  const snapshotFor = snapshotReader(source)
  for (const { key, hit, context, active } of prepared) {
    const member = members.find((m) => m.characterKey === hit.characterKey)
    const view = member && source.group(context, active)
    if (!member || !view) continue
    const formulas = critFormulas(
      hit,
      view,
      member.teamChar.hitMode,
      snapshotFor,
      source
    )
    // (folded formulas, simplified to their numbers: a shared source's last step)
    const chance = critChance(
      hit,
      (source.finish ? source.finish(formulas as OptNode[]) : formulas).map(
        (node) =>
          node.operation === 'const' ? (node.value as number) : Number.NaN
      )
    )
    if (chance !== undefined) chances[key] = chance
  }
  return chances
}

/** A hit with only the held gear's effects in its states and its contributors' (`heldOnly`) */
function heldHit(
  hit: TeamEnergyCritHit,
  held: ReadonlyMap<string, ReadonlySet<string>>
): TeamEnergyCritHit {
  const { attack } = hit
  const contributors = attack.reactionContributorStates
  return {
    ...hit,
    attack: {
      ...attack,
      ...(attack.states && { states: heldOnly(attack.states, held) }),
      ...(attack.limits && { limits: heldOnly(attack.limits, held) }),
      ...(contributors && {
        reactionContributorStates: Object.fromEntries(
          Object.entries(contributors).map(([ck, states]) => [
            ck,
            states && heldOnly(states as TeamOptBuffState[], held),
          ])
        ),
      }),
    },
  }
}

/**
 * What a hit's CRIT chance is told by (`critChance`), folded: its damage as a hit, as a CRIT and
 * on average, and its attack's capped CRIT Rate. A shared reaction's: each contributor's damage,
 * CRIT damage and CRIT Rate.
 */
export function critFormulas(
  { characterKey, attack }: TeamEnergyCritHit,
  view: TeamView,
  hitMode: string,
  snapshotFor: ReturnType<typeof snapshotReader>,
  source: TeamSource
): NumNode[] {
  const own = view.team[characterKey]?.target.data[0]
  if (!own) return []
  if (attack.reactionContributors?.length)
    return reactionContributions(
      view,
      attack,
      hitMode,
      snapshotFor,
      source,
      attack.onField ?? characterKey
    ).flatMap(({ base, crit, chance }) => [base, crit, chance])
  const damage = (['hit', 'critHit', 'avgHit'] as const).map(
    (mode) =>
      reactionAttackNode(
        view,
        characterKey,
        { ...attack, hitMode: mode },
        hitMode,
        snapshotFor,
        source
      ) ?? constant(Number.NaN)
  )
  const rate = data(
    input.total.cappedCritRate,
    attackLayer(attack, hitMode, snapshotFor(characterKey, attack, own, view))
  )
  return view.fold([...damage, rate], own)
}

/** A hit's CRIT chance from its formulas' values (`critFormulas`); undefined: they can't be read */
export function critChance(
  { attack }: TeamEnergyCritHit,
  values: ArrayLike<number>
): number | undefined {
  if (!values.length) return undefined
  if (attack.reactionContributors?.length) {
    const contributions = Array.from({ length: values.length / 3 }, (_, i) => ({
      base: values[3 * i],
      crit: values[3 * i + 1],
      chance: values[3 * i + 2],
    }))
    if (!Array.from(values).every(Number.isFinite)) return undefined
    return contributions.some(({ base }) => base > 0)
      ? topContributorCrit(contributions)
      : 0
  }
  const [base, crit, average, rate] = [
    values[0],
    values[1],
    values[2],
    values[3],
  ]
  if (![base, crit, average].every(Number.isFinite)) return undefined
  if (!(base > 0)) return 0
  if (crit > base)
    return Math.max(0, Math.min(1, (average - base) / (crit - base)))
  // (no CRIT DMG to tell it by)
  return Number.isFinite(rate) ? rate : undefined
}

/**
 * The calculator with its Favonius hits' CRIT chances for these builds (`favoniusCritChances`),
 * for the members holding Favonius (`favoniusHolders`); as it is without any
 */
export function withFavoniusCrit(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  calculator: TeamOptEnergyCalculator,
  holders: readonly CharacterKey[],
  overrides: TeamDataOverrides = {}
): TeamOptEnergyCalculator {
  const traces = [calculator.timeline?.rotation, calculator.timeline?.opening]
  if (!holders.length || !traces.some((trace) => trace?.critHits?.length))
    return calculator
  return {
    ...calculator,
    favoniusCrit: favoniusCritChances(
      database,
      teamId,
      gender,
      traces,
      holders,
      overrides
    ),
  }
}

const FAVONIUS_OF_TYPE: Record<WeaponTypeKey, WeaponKey> = {
  sword: 'FavoniusSword',
  claymore: 'FavoniusGreatsword',
  polearm: 'FavoniusLance',
  bow: 'FavoniusWarbow',
  catalyst: 'FavoniusCodex',
}

/**
 * Every member's Favonius hits' CRIT chances in the calculator's traces for these builds
 * (`overrides`; absent: the members' own), each member as if it held a Favonius: its own, else
 * one of its type in place of its weapon (no CRIT stat on any), as a run that may hand it one
 * counts it. Undefined: the traces keep no CRIT contexts.
 */
export function teamFavoniusCrit(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  calculator: Pick<TeamOptEnergyCalculator, 'timeline'>,
  overrides: TeamDataOverrides = {}
): Record<string, number> | undefined {
  const traces = [calculator.timeline?.rotation, calculator.timeline?.opening]
  if (!traces.some((trace) => trace?.critHits?.length)) return undefined
  const chances: Record<string, number> = {}
  for (const member of teamOptMembers(database, teamId)) {
    const key = member.characterKey
    const held = overrides.weapons?.[key] ?? memberWeapon(database, member)
    const type = getCharStat(key).weaponType as WeaponTypeKey
    const favonius: ICachedWeapon | undefined = isFavonius(held?.key)
      ? undefined
      : {
          id: `favonius:${key}`,
          key: FAVONIUS_OF_TYPE[type],
          level: held?.level ?? 90,
          ascension: held?.ascension ?? 6,
          refinement: 5,
          location: member.location,
          lock: false,
        }
    Object.assign(
      chances,
      favoniusCritChances(
        database,
        teamId,
        gender,
        traces,
        [key],
        favonius
          ? {
              ...overrides,
              weapons: { ...overrides.weapons, [key]: favonius },
            }
          : overrides
      )
    )
  }
  return chances
}
