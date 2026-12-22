import { objPathValue } from '@genshin-optimizer/common/util'
import {
  type RotationCalculation,
  TALENT_LEVEL_KITS,
  type TalentIndices,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, ICachedArtifact } from '@genshin-optimizer/gi/db'
import { UIData, uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import type { Data, NumNode, ReadNode } from '@genshin-optimizer/gi/wr'
import { dataObjForArtifact, mergeData, read } from '@genshin-optimizer/gi/wr'
import { getTeamDataInStates, type TeamDataOverrides } from './data'
import type { TeamOptMember } from './members'
import { attackDamageOutcomes } from './teamRotationHits'

/** The artifacts' part of the members' data (`artifactData`) */
export type ArtifactData = Partial<Record<CharacterKey, Data>>
type States = Parameters<RotationCalculation>[2]

/** An artifact stat (`art.hp`, `artSet.NoblesseOblige`), and whose */
interface ArtifactStat {
  member: CharacterKey
  path: readonly string[]
}

/** A stat's values by what they depend on, as far as its reads went */
interface StatReads {
  /** The sheets whose conditionals it read */
  sheets: Set<string>
  /** The artifact stats it read */
  pieces: Map<string, ArtifactStat>
  values: Map<string, number | undefined>
}

/** A team's stats with any builds of `worn`'s members, in any buff states */
interface TeamReads {
  stats: Map<string, StatReads>
  /** A stat's value, read anew: what it depends on goes to `stat` */
  read: (
    stat: StatReads,
    characterKey: CharacterKey,
    path: string[],
    states: States,
    onField: CharacterKey,
    worn: ArtifactData
  ) => number | undefined
}

/** Teams (a set of weapons each) whose data is kept: a few MB each */
const TEAMS_KEPT = 4

/**
 * What stat reads keep for the next builds of a team (`rotationCalculation`). `kept`: the
 * characters of its keys.
 */
export class StatReadsKept {
  readonly teams = new Map<string, TeamReads>()
  kept = 0
}

function teamReads(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  overrides: TeamDataOverrides
): TeamReads {
  const team = getTeamDataInStates(database, teamId, overrides)
  const { teamData = {}, conditionals } = team ?? {}
  // By who is on the field: each member's layers of data, its own first
  const fields = new Map<CharacterKey, Map<CharacterKey, Data[]>>()
  const fieldOf = (onField: CharacterKey) => {
    let field = fields.get(onField)
    if (!field) {
      const targets = teamData[onField]
        ? uiDataForTeam(
            { [onField]: teamData[onField], ...teamData },
            gender,
            onField,
            {},
            true
          )
        : {}
      field = new Map(
        Object.entries(targets).map(([key, { target }]) => [
          key as CharacterKey,
          target.data,
        ])
      )
      fields.set(onField, field)
    }
    return field
  }
  return {
    stats: new Map(),
    read(stat, characterKey, path, states, onField, worn) {
      const field = fieldOf(onField)
      const layers = field.get(characterKey)
      if (!layers || !conditionals) return undefined
      // The formulas hold the members' data by reference: these builds and states are put in it
      const now = conditionals(states)
      const owners = new Map<Data, CharacterKey>()
      for (const [member, [own]] of field) {
        owners.set(own, member)
        Object.assign(own, { conditional: now[member] }, worn[member])
      }
      const origin = new UIData(undefined, undefined)
      const { value } = layers
        .reduceRight((parent, data) => parent.child(data), origin)
        .get({ ...read(), path })
      collectInputs(origin, owners, stat)
      return typeof value === 'number' && Number.isFinite(value)
        ? value
        : undefined
    },
  }
}

/** What a read went through: missing switches, branch tests and other members' buffs too */
function collectInputs(
  data: UIData,
  owners: Map<Data, CharacterKey>,
  stat: StatReads
) {
  for (const { operation, path } of data.nodes.keys() as Iterable<
    ReadNode<number>
  >) {
    if (operation !== 'read') continue
    if (path[0] === 'conditional') stat.sheets.add(path[1])
    else if (path[0] === 'art' || path[0] === 'artSet')
      for (const layer of data.data) {
        const member = owners.get(layer)
        if (member)
          stat.pieces.set(`${member}|${path.join('.')}`, { member, path })
      }
  }
  for (const child of data.children.values()) collectInputs(child, owners, stat)
}

/** The artifacts' part of the members' data, as a team calculation merges it */
export const artifactData = (
  arts: TeamDataOverrides['arts'],
  mainStatAssumptionLevel?: number
): ArtifactData =>
  Object.fromEntries(
    Object.entries(arts ?? {}).map(([member, pieces]) => {
      const { art, artSet } = mergeData(
        (pieces as ICachedArtifact[]).map((piece) =>
          dataObjForArtifact(piece, mainStatAssumptionLevel)
        )
      )
      return [member, { art, artSet }]
    })
  )

/** An artifact stat's amount in the members' data: its pieces' sum, in their order */
function amountIn(
  worn: ArtifactData,
  { member, path }: ArtifactStat
): number | string | undefined {
  const node: NumNode | undefined = objPathValue(worn[member], path)
  return node?.operation === 'const'
    ? node.value
    : (node?.operands as readonly { value: number }[] | undefined)?.reduce(
        (sum, { value }) => sum + value,
        0
      )
}

/** Artifact stats' amounts in a set of builds (`rotationCalculation`'s `inputs`) */
export type ArtifactAmounts = readonly {
  stat: ArtifactStat
  amount: ReturnType<typeof amountIn>
}[]

export const hasAmounts = (worn: ArtifactData, amounts: ArtifactAmounts) =>
  amounts.every(({ stat, amount }) => amountIn(worn, stat) === amount)

/**
 * Evaluate a heal or stat in the timeline's buff context, without changing the saved build.
 * `shared`: what these reads keep for other builds of the same team, all else in `overrides` the
 * same but the weapons. `kept`: the characters of the keys of the values and damage it keeps.
 * `inputs`: all the builds gave to the stats read so far: whatever was played with these plays the
 * same with any that have those amounts (undefined: it depends on more than artifact stats).
 */
export function rotationCalculation(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  overrides: TeamDataOverrides = {},
  shared = new StatReadsKept()
): RotationCalculation & {
  kept: () => number
  inputs: () => ArtifactAmounts | undefined
} {
  const { arts, weapons, mainStatAssumptionLevel } = overrides
  // (builds given as data, KQM's or a theorycraft one, are part of the team's)
  const pieces = Object.fromEntries(
    Object.entries(arts ?? {}).filter(([, build]) => Array.isArray(build))
  )
  const fixed = Object.keys(arts ?? {}).length > Object.keys(pieces).length
  const { teams } = fixed ? new StatReadsKept() : shared
  const worn = artifactData(pieces, mainStatAssumptionLevel)
  const teamKey = JSON.stringify([
    Object.keys(pieces).sort(),
    Object.entries(weapons ?? {}).map(([member, weapon]) => [
      member,
      weapon && [weapon.key, weapon.level, weapon.ascension, weapon.refinement],
    ]),
  ])
  const teamOf = () => {
    const team =
      teams.get(teamKey) ?? teamReads(database, teamId, gender, overrides)
    teams.delete(teamKey)
    teams.set(teamKey, team)
    if (teams.size > TEAMS_KEPT) teams.delete(teams.keys().next().value!)
    return team
  }
  let team: TeamReads | undefined
  const readStats = new Map<StatReads, { pieces: number; key: string }>()
  /** The builds' part of a value's key */
  const piecesKey = (stat: StatReads) => {
    let found = readStats.get(stat)
    if (found?.pieces !== stat.pieces.size) {
      found = {
        pieces: stat.pieces.size,
        key: [...stat.pieces.values()].map((p) => amountIn(worn, p)).join(),
      }
      readStats.set(stat, found)
    }
    return found.key
  }
  const readStat: NonNullable<RotationCalculation['read']> = (
    characterKey,
    path,
    statesOf,
    onField
  ) => {
    team ??= teamOf()
    const statKey = JSON.stringify([onField, characterKey, path])
    let stat = team.stats.get(statKey)
    if (!stat) {
      stat = { sheets: new Set(), pieces: new Map(), values: new Map() }
      team.stats.set(statKey, stat)
    }
    const { sheets, values } = stat
    // Team switches shadow a member's whole sheet, even when only one switch changed.
    const keyOf = () =>
      `${sheets.size ? JSON.stringify(statesOf(sheets)) : ''}#${piecesKey(stat)}`
    let valueKey = keyOf()
    if (values.has(valueKey)) return values.get(valueKey)
    const before = sheets.size + stat.pieces.size
    const value = team.read(stat, characterKey, path, statesOf(), onField, worn)
    // A newly taken branch can read more. Old keys omit those inputs.
    if (sheets.size + stat.pieces.size !== before) {
      values.clear()
      valueKey = keyOf()
    }
    values.set(valueKey, value)
    shared.kept += statKey.length + valueKey.length
    return value
  }
  const calculate: RotationCalculation = (
    characterKey,
    path,
    states,
    onField
  ) =>
    readStat(
      characterKey,
      path,
      (sheets) =>
        sheets ? states.filter((s) => sheets.has(s.path[0])) : states,
      onField
    )
  calculate.read = readStat
  const damageCache = new Map<string, ReturnType<typeof attackDamageOutcomes>>()
  calculate.damage = (characterKey, attack) => {
    const key = JSON.stringify([characterKey, attack])
    if (!damageCache.has(key)) {
      damageCache.set(
        key,
        attackDamageOutcomes(
          database,
          teamId,
          gender,
          characterKey,
          attack,
          overrides
        )
      )
      shared.kept += key.length
    }
    return damageCache.get(key)
  }
  return Object.assign(calculate, {
    kept: () => shared.kept,
    inputs() {
      // (a hit's damage depends on all of the builds)
      if (fixed || damageCache.size) return undefined
      const stats = new Map(
        [...readStats.keys()].flatMap(({ pieces }) => [...pieces])
      )
      return [...stats.values()].map((stat) => ({
        stat,
        amount: amountIn(worn, stat),
      }))
    },
  })
}

/** Talent levels already read, per database: the members' characters and overrides as their key */
const talentsRead = new WeakMap<
  ArtCharDatabase,
  Map<string, Partial<Record<CharacterKey, TalentIndices>>>
>()
const TALENTS_KEPT = 32

/**
 * The members' talent levels as the formulas index them (boosts from constellations and teammates
 * in), for a simulation played without the team's stats whose kits read them (`TALENT_LEVEL_KITS`);
 * none to read: undefined. `calculate`: a calculation to read them from, else one made for it.
 */
export function rotationTalents(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  members: TeamOptMember[],
  overrides: TeamDataOverrides = {},
  calculate?: RotationCalculation
): Partial<Record<CharacterKey, TalentIndices>> | undefined {
  const keys = members.map((m) => m.characterKey)
  if (!keys.some((k) => TALENT_LEVEL_KITS.has(k))) return undefined
  const key = JSON.stringify([
    teamId,
    gender,
    members.map((m) => {
      const own = m.isTc
        ? database.buildTcs.get(m.loadoutDatum.buildTcId)?.character
        : database.chars.get(m.characterKey)
      const char = { ...own, ...overrides.characters?.[m.characterKey] }
      return [m.characterKey, char.talent, char.constellation]
    }),
  ])
  let read = talentsRead.get(database)
  const kept = read?.get(key)
  if (kept) return kept
  const calc =
    calculate ?? rotationCalculation(database, teamId, gender, overrides)
  const talents = Object.fromEntries(
    keys.flatMap((k) => {
      const index = (talent: string) =>
        calc(k, ['total', `${talent}Index`], [], keys[0])
      const [auto, skill, burst] = ['auto', 'skill', 'burst'].map(index)
      return auto === undefined || skill === undefined || burst === undefined
        ? []
        : [[k, { auto, skill, burst }]]
    })
  ) as Partial<Record<CharacterKey, TalentIndices>>
  if (!read) talentsRead.set(database, (read = new Map()))
  if (read.size >= TALENTS_KEPT) read.delete(read.keys().next().value!)
  read.set(key, talents)
  return talents
}
