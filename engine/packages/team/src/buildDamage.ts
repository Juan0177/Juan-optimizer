import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOpt,
  TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import type { Data, NumNode } from '@genshin-optimizer/gi/wr'
import { constant } from '@genshin-optimizer/gi/wr'
import { attackSegments } from './attackSegments'
import { countStates } from './countedBuffs'
import type { BuffContext } from './data'
import {
  buffContextKey,
  excludedKey,
  GEAR_KEYS,
  membersData,
  statesKey,
} from './data'
import type { BuffRef } from './members'
import { buffNumber, teamOptMembers } from './members'
import type { TeamRotationSettings } from './objective'
import { constValue, teamRotationNodes } from './objective'
import { artifactData } from './rotationCalculation'
import type { ProgramGear, TeamProgram } from './teamProgram'
import { createTeamProgram } from './teamProgram'
import { addBuffStates } from './teamProgramPlay'
import { withRules } from './teamSources'

type ByMember<T> = Partial<Record<CharacterKey, T>>
type BuildSettings = Omit<
  TeamRotationSettings,
  'attacks' | 'dyn' | 'statFilters'
>

/** A rotation's damage with some builds */
export interface RotationDamage {
  total: number
  /** What each member's attacks deal (a shared reaction's: who triggers it) */
  members: ByMember<number>
  /** Each member's damage by talent (its attacks' first path key: normal, skill, burst…) */
  talents: ByMember<Record<string, number>>
  /** Each member's damage by attack, in the order of its attacks */
  attacks: ByMember<number[]>
}

/** A rotation's damage with one set of builds, and how much it keeps for the next (characters) */
export interface BuildDamage {
  (attacks: TeamOpt['attacks']): RotationDamage | undefined
  kept: () => number
}

/** What a hit's damage kept counts as, in characters: its hashed key and the entry */
const HIT_KEPT = 100
/** Sets of gear effects decided by rule whose formulas are kept (`withRules`) */
const RULES_KEPT = 4

/**
 * Rotations' damage with one set of builds, as `evaluateTeamNodes` totals `teamRotationNodes`: a
 * rotation search plays thousands of rotations with the same builds and mostly the same attacks,
 * so each run of an attack's hits is worked out once, from formulas that hold every buff's states
 * (`createTeamProgram`) with the builds filled in
 */
export function buildDamage(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  settings: BuildSettings
): BuildDamage {
  const memberKeys = teamOptMembers(database, teamId).map((m) => m.characterKey)
  const defaultActive =
    settings.onField && memberKeys.includes(settings.onField)
      ? settings.onField
      : memberKeys[0]
  /** One hit's damage of each run of an attack's hits, by the hash of what tells it apart */
  const known = new Map<string, number>()
  const formulas = new Map<string, HitDamage>()
  const formulasFor = (
    rules: string,
    extraConditionals: BuildSettings['extraConditionals']
  ) => {
    let own = formulas.get(rules)
    if (own) formulas.delete(rules)
    else
      own = hitDamageOf(database, teamId, gender, {
        ...settings,
        extraConditionals,
      })
    formulas.set(rules, own)
    if (formulas.size > RULES_KEPT)
      formulas.delete(formulas.keys().next().value!)
    return own
  }

  let worn: ReturnType<typeof wornItems> | undefined
  const damageOf = (
    attacks: TeamOpt['attacks']
  ): RotationDamage | undefined => {
    if (!defaultActive) return undefined
    const ruled = withRules(
      database,
      teamId,
      attacks,
      settings.ownBuild,
      settings.extraConditionals
    )
    const extraConditionals =
      settings.ownBuild === false
        ? ruled
        : effectsOf((worn ??= wornItems(database, teamId, settings)), ruled)
    const rules =
      settings.ownBuild === false ? '' : JSON.stringify(extraConditionals)
    const runs: {
      characterKey: CharacterKey
      attack: number
      talent: string
      key: string
      hits: number
    }[] = []
    const missing = new Set<string>()
    const wanted: ByMember<TeamOptAttack[]> = {}
    const wantedKeys: ByMember<string[]> = {}
    for (const characterKey of memberKeys)
      for (const [attack, def] of (attacks[characterKey] ?? []).entries()) {
        const active =
          def.onField && memberKeys.includes(def.onField)
            ? def.onField
            : defaultActive
        const attackKey = `${rules}|${characterKey}|${active}|${hitKey(def)}`
        // (the limits only split its hits into runs, each with its own buffs off)
        for (const { hits, excluded } of attackSegments(def)) {
          const key = hash128(`${attackKey}|${excludedKey(excluded)}`)
          runs.push({ characterKey, attack, talent: def.path[0], key, hits })
          if (known.has(key) || missing.has(key)) continue
          missing.add(key)
          ;(wantedKeys[characterKey] ??= []).push(key)
          ;(wanted[characterKey] ??= []).push({
            ...def,
            hits: 1,
            limits: excluded.map(({ owner, path }) => ({
              owner,
              path: [...path],
              hits: 0,
            })),
          })
        }
      }
    if (missing.size) {
      const worked = formulasFor(rules, extraConditionals)(wanted)
      if (!worked) return undefined
      for (const [ck, keys] of Object.entries(wantedKeys) as [
        CharacterKey,
        string[],
      ][])
        keys.forEach((key, i) => {
          known.set(key, worked[ck]?.[i] || 0)
        })
    }
    const damage: RotationDamage = {
      total: 0,
      members: {},
      talents: {},
      attacks: {},
    }
    for (const { characterKey, attack, talent, key, hits } of runs) {
      const dealt = hits * known.get(key)!
      damage.total += dealt
      damage.members[characterKey] = (damage.members[characterKey] ?? 0) + dealt
      const own = (damage.talents[characterKey] ??= {})
      own[talent] = (own[talent] ?? 0) + dealt
      const byAttack = (damage.attacks[characterKey] ??= [])
      byAttack[attack] = (byAttack[attack] ?? 0) + dealt
    }
    return damage
  }
  return Object.assign(damageOf, { kept: () => known.size * HIT_KEPT })
}

/** The weapon and the sets each member wears (one without a build given: its own) */
function wornItems(
  database: ArtCharDatabase,
  teamId: string,
  settings: BuildSettings
): ByMember<ReadonlySet<string>> {
  const worn: ByMember<ReadonlySet<string>> = {}
  for (const { characterKey, arts, weapon } of membersData(
    database,
    teamId,
    settings
  )?.members ?? [])
    worn[characterKey] = new Set([
      weapon.key,
      ...(Array.isArray(arts)
        ? arts.map((piece) => piece.setKey)
        : Object.keys(arts['artSet'] ?? {})),
    ])
  return worn
}

/**
 * The gear effects of what is worn: the rules decide those of every weapon and set by the attacks,
 * and one that nobody wears would tell rotations apart that deal the same
 */
const effectsOf = (
  worn: ByMember<ReadonlySet<string>>,
  effects: BuildSettings['extraConditionals'] = {}
): BuildSettings['extraConditionals'] =>
  Object.fromEntries(
    Object.entries(effects).map(([ck, items]) => [
      ck,
      Object.fromEntries(
        Object.entries(items ?? {}).filter(
          ([item]) =>
            !GEAR_KEYS.has(item) || worn[ck as CharacterKey]?.has(item)
        )
      ),
    ])
  )

/** What tells one hit of an attack from another's: all but how many there are of it */
function hitKey({
  hits: _hits,
  limits: _limits,
  description: _description,
  states = [],
  statSnapshots,
  reactionContributorStates,
  ...attack
}: TeamOptAttack) {
  return JSON.stringify([
    attack,
    statesKey(states),
    statSnapshots?.map(({ states: own, ...snapshot }) => [
      snapshot,
      statesKey(own),
    ]),
    reactionContributorStates &&
      Object.entries(reactionContributorStates).map(([ck, own]) => [
        ck,
        own && statesKey(own),
      ]),
  ])
}

/** A 128-bit hash of a string (cyrb128) */
function hash128(text: string) {
  let h1 = 1779033703
  let h2 = 3144134277
  let h3 = 1013904242
  let h4 = 2773480762
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i)
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067)
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233)
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213)
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179)
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067)
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233)
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213)
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179)
  h1 ^= h2 ^ h3 ^ h4
  return `${(h1 >>> 0).toString(36)}.${((h2 ^ h1) >>> 0).toString(36)}.${((h3 ^ h1) >>> 0).toString(36)}.${((h4 ^ h1) >>> 0).toString(36)}`
}

/** One hit's damage of attacks, by member and attack; undefined: the team can't be worked out */
type HitDamage = (attacks: TeamOpt['attacks']) => ByMember<number[]> | undefined

function hitDamageOf(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  settings: BuildSettings
): HitDamage {
  const { arts: _arts, weapons: _weapons, ...others } = settings
  const states = new Map<string, BuffContext>()
  let gear: ProgramGear | undefined
  let program: TeamProgram | undefined
  let damage: ReturnType<TeamProgram['hitDamage']> | undefined
  /** A formula one calculation cannot hold: each rotation is worked out alone from then on */
  let alone = false
  return (attacks) => {
    try {
      if (!alone && !program?.covers(attacks)) {
        gear ??= gearOf(database, teamId, settings)
        addBuffStates(states, attacks)
        addLikelyStates(states)
        program = createTeamProgram(
          database,
          teamId,
          gender,
          others,
          Object.fromEntries(
            Object.entries(gear.weapons).map(([ck, weapon]) => [ck, [weapon]])
          ),
          states
        )
        damage = program?.hitDamage(gear)
      }
      if (damage) return damage(attacks)
    } catch (error) {
      console.warn('Each rotation is worked out alone, which is slower:', error)
      alone = true
      program = damage = undefined
    }
    const nodes = teamRotationNodes(database, teamId, gender, {
      ...settings,
      attacks,
    })
    if (!nodes) return undefined
    const found: ByMember<number[]> = {}
    for (const { characterKey, attack, node } of nodes.terms) {
      const own = (found[characterKey] ??= [])
      own[attack] = (own[attack] ?? 0) + (constValue(node) || 0)
    }
    return found
  }
}

/**
 * The members' gear as a team calculation takes it (one without a build given wears its own): their
 * artifact stats' amounts, pieces added up, and their weapons
 */
function gearOf(
  database: ArtCharDatabase,
  teamId: string,
  settings: BuildSettings
): ProgramGear {
  const amounts = (nodes: object | undefined) =>
    Object.fromEntries(
      Object.entries((nodes ?? {}) as Record<string, NumNode>).flatMap(
        // (a slot's entry is no amount: its piece's id and set)
        ([stat, node]) =>
          node.operation ? [[stat, constant(amountOf(node))] as const] : []
      )
    )
  const gear: ProgramGear = { arts: {}, weapons: {} }
  for (const { characterKey, arts, weapon } of membersData(
    database,
    teamId,
    settings
  )?.members ?? []) {
    const { art, artSet } = Array.isArray(arts)
      ? artifactData(
          { [characterKey]: arts },
          settings.mainStatAssumptionLevel
        )[characterKey]!
      : arts
    gear.arts[characterKey] = {
      art: amounts(art),
      artSet: amounts(artSet),
    } as Data
    gear.weapons[characterKey] = weapon
  }
  return gear
}
const amountOf = (node: NumNode): number => {
  if (node.operation === 'const') return node.value
  if (node.operation === 'add')
    return (node.operands as readonly NumNode[]).reduce(
      (sum, own) => sum + amountOf(own),
      0
    )
  throw new Error('An artifact stat is not an amount')
}

/** A buff seen in this many whole numbers goes through them all in time */
const COUNTING_FROM = 6
/** …up to the first of these that none seen is over */
const COUNTS_TO = [10, 20, 30, 50, 75, 100, 150, 200, 300, 400, 500, 750, 1000]

/**
 * The states that the buffs in `states` will likely be in as well: off, and every number of one
 * that counts. A play with a state the formulas don't have takes them all to be made again
 */
function addLikelyStates(states: Map<string, BuffContext>) {
  const add = (context: BuffContext) =>
    states.set(buffContextKey(context), context)
  const buffs = new Map<number, { buff: BuffRef; counted: Set<number> }>()
  const countedOf = (buff: BuffRef) => {
    const number = buffNumber(buff)
    let own = buffs.get(number)
    if (!own) {
      buffs.set(number, (own = { buff, counted: new Set() }))
      add({ excluded: [buff], states: [] })
    }
    return own.counted
  }
  for (const context of [...states.values()]) {
    for (const buff of context.excluded) countedOf(buff)
    for (const buff of context.states) {
      const counted = countedOf(buff)
      if (/^\d+$/.test(buff.value)) counted.add(Number(buff.value))
    }
  }
  for (const { buff, counted } of buffs.values()) {
    // (a count that formulas read as a number needs none)
    if (counted.size < COUNTING_FROM || countStates(buff.path)) continue
    const most = Math.max(...counted)
    const to = COUNTS_TO.find((n) => n >= most) ?? most
    const { owner, path } = buff
    for (let n = 0; n <= to; n++)
      add({ excluded: [], states: [{ owner, path, value: `${n}` }] })
  }
}
