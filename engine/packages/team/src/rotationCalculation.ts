import { objPathValue } from '@genshin-optimizer/common/util'
import {
  type RotationCalculation,
  TALENT_LEVEL_KITS,
  type TalentIndices,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import type { Data, NumNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  dataObjForArtifact,
  mergeData,
} from '@genshin-optimizer/gi/wr'
import { attackSegments } from './attackSegments'
import { getTeamDataInStates, type TeamDataOverrides } from './data'
import type { TeamOptMember } from './members'
import { memberCharacter } from './members'
import { StatValues } from './statValues'
import {
  attackDamageOutcomes,
  critRolls,
  type DamageRoll,
} from './teamRotationHits'
import {
  attackFormula,
  attackLayer,
  type SnapshotAdjustments,
  snapshotAdjustments,
} from './teamSources'

/** The artifacts' part of the members' data (`artifactData`) */
export type ArtifactData = Partial<Record<CharacterKey, Data>>
type States = Parameters<RotationCalculation>[2]
const NO_STATES: States = []

/** An artifact stat (`art.hp`, `artSet.NoblesseOblige`), and whose */
interface ArtifactStat {
  member: CharacterKey
  path: readonly string[]
}

/** What a stat's or a hit's damage's values depend on, as far as its reads went */
interface Inputs {
  /** The sheets whose conditionals it read */
  sheets: Set<string>
  /** The artifact stats it read */
  pieces: Map<string, ArtifactStat>
}
/** Its values by what they depend on */
interface Reads<V> extends Inputs {
  values: Map<string, V | undefined>
}

/** A team's stats and damage with any builds of `worn`'s members, in any buff states */
interface TeamReads {
  stats: Map<string, Reads<number>>
  hits: Map<string, Reads<DamageRoll[]>>
  /**
   * Whatever `evaluate` makes of a member's data (`own`: its own layer) with these builds in these
   * buff states: what it reads goes to `inputs`
   */
  evaluate: <V>(
    inputs: Inputs,
    characterKey: CharacterKey,
    states: States,
    onField: CharacterKey,
    worn: ArtifactData,
    evaluate: (member: StatValues, own: Data) => V
  ) => V | undefined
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
  // By who is on the field
  const fields = new Map<CharacterKey, Field>()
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
      const layers = new Map(
        Object.entries(targets).map(([key, { target }]) => [
          key as CharacterKey,
          target.data,
        ])
      )
      field = { layers, stats: fieldStats(layers) }
      fields.set(onField, field)
    }
    return field
  }
  return {
    stats: new Map(),
    hits: new Map(),
    evaluate(inputs, characterKey, states, onField, worn, evaluate) {
      const { layers, stats } = fieldOf(onField)
      const own = layers.get(characterKey)
      if (!own || !conditionals) return undefined
      // The formulas hold the members' data by reference: these builds and states are put in it
      const now = conditionals(states)
      for (const [member, [data]] of layers)
        Object.assign(data, { conditional: now[member] }, worn[member])
      return evaluate(stats.begin(inputs, own), own[0])
    },
  }
}

/** The team with one member on the field */
interface Field {
  /** Each member's layers of data, its own first */
  layers: ReadonlyMap<CharacterKey, Data[]>
  stats: ReturnType<typeof fieldStats>
}
/** Its members' stats, in one reading after another */
function fieldStats(layers: Field['layers']) {
  const owners = new Map([...layers].map(([member, [own]]) => [own, member]))
  let inputs: Inputs | undefined
  // (all it goes through: missing switches, branch tests and other members' buffs too)
  const origin = StatValues.origin((path, below) => {
    if (path[0] === 'conditional') inputs?.sheets.add(path[1])
    else
      for (const layer of below) {
        const member = owners.get(layer)
        if (member)
          inputs?.pieces.set(`${member}|${path.join('.')}`, { member, path })
      }
  })
  return {
    /** A member's stats in the data as it is now; what is read of its inputs goes to `reads` */
    begin(reads: Inputs, own: readonly Data[]) {
      inputs = reads
      origin.next()
      return own.reduceRight((under, data) => under.child(data), origin)
    },
  }
}

/** The snapshots' amounts (`snapshotAdjustments` from stats already worked out: sums of numbers) */
const amountsOf = ({ premod, total }: SnapshotAdjustments) => {
  const sums = StatValues.origin(() => {})
  return [premod, total].map((level) =>
    Object.entries(level).map(([stat, node]) => [stat, node && sums.get(node)])
  )
}

/** `attackLayer` with its stats worked out */
function attackNumbers(
  attack: TeamOptAttack,
  snapshots: SnapshotAdjustments
): Data {
  const { premod, total, ...layer } = attackLayer(attack, 'hit', snapshots)
  const sums = StatValues.origin(() => {})
  const numbers = (stats: Data['premod']) =>
    Object.fromEntries(
      Object.entries(stats ?? {}).map(([stat, node]) => [
        stat,
        constant(sums.get(node as NumNode)),
      ])
    )
  return {
    ...layer,
    premod: numbers(premod),
    ...(total && { total: numbers(total) }),
  }
}

/** The artifacts' part of the members' data, as a team calculation merges it */
export const artifactData = (
  arts: TeamDataOverrides['arts'],
  mainStatAssumptionLevel?: number
): ArtifactData =>
  Object.fromEntries(
    Object.entries(arts ?? {}).map(([member, pieces]) => {
      const { art, artSet } = Array.isArray(pieces)
        ? mergeData(
            (pieces as ICachedArtifact[]).map((piece) =>
              dataObjForArtifact(piece, mainStatAssumptionLevel)
            )
          )
        : (pieces as Data)
      return [member, { art, artSet }]
    })
  )
/** `data` with more of some artifact stats */
export const withArtifactStats = (
  { art, artSet }: Data,
  more: Readonly<Record<string, number>>
): Data => ({
  artSet,
  art: {
    ...art,
    ...Object.fromEntries(
      Object.entries(more).map(([stat, amount]) => [
        stat,
        constant(
          amount +
            Number(
              amountIn(
                { own: { art } } as ArtifactData,
                { member: 'own', path: ['art', stat] } as never
              ) ?? 0
            )
        ),
      ])
    ),
  },
})

/** A build given as its artifact stats' amounts alone (KQM's) */
const isArtifactData = (build: Data) =>
  !!build.art &&
  Object.keys(build).every((key) => key === 'art' || key === 'artSet')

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

/** One that may tell what the builds gave to the stats it read so far (`rotationCalculation`) */
export type ReadsCalculation = RotationCalculation & {
  inputs?: () => ArtifactAmounts | undefined
}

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
  const pieces: TeamDataOverrides['arts'] = {}
  const amounts: ArtifactData = {}
  for (const [member, build] of Object.entries(arts ?? {}) as [
    CharacterKey,
    ICachedArtifact[] | Data,
  ][])
    if (Array.isArray(build)) pieces[member] = build
    else if (isArtifactData(build)) amounts[member] = build
  const worn = {
    ...artifactData(pieces, mainStatAssumptionLevel),
    ...amounts,
  }
  // (a build whose data has more than artifact stats, a theorycraft one, is part of the team's)
  const fixed = Object.keys(arts ?? {}).length > Object.keys(worn).length
  const { teams } = fixed ? new StatReadsKept() : shared
  const teamKey = JSON.stringify([
    Object.keys(worn).sort(),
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
  const inputsRead = new Map<Inputs, { pieces: number; key: string }>()
  /** The builds' part of a value's key */
  const piecesKey = (inputs: Inputs) => {
    let found = inputsRead.get(inputs)
    if (found?.pieces !== inputs.pieces.size) {
      found = {
        pieces: inputs.pieces.size,
        key: [...inputs.pieces.values()].map((p) => amountIn(worn, p)).join(),
      }
      inputsRead.set(inputs, found)
    }
    return found.key
  }
  /**
   * The stats told so far by the very list of states, as long as they read no more: a play has one
   * list for the same states, and asks for the same few stats thousands of times
   */
  const told = new Map<
    Inputs,
    { inputs: number; values: WeakMap<States, unknown> }
  >()
  /** A value of `of`'s, by what it depends on (`own`: what else it does), else `readAnew` */
  const kept = <V>(
    of: Map<string, Reads<V>>,
    id: string,
    statesOf: Parameters<NonNullable<RotationCalculation['read']>>[2],
    own: string,
    readAnew: (reads: Reads<V>) => V | undefined
  ): V | undefined => {
    let reads = of.get(id)
    if (!reads) {
      reads = { sheets: new Set(), pieces: new Map(), values: new Map() }
      of.set(id, reads)
    }
    const { sheets, pieces, values } = reads
    const before = sheets.size + pieces.size
    let mine = told.get(reads)
    if (mine?.inputs !== before) {
      mine = { inputs: before, values: new WeakMap() }
      told.set(reads, mine)
    }
    const states = sheets.size ? statesOf(sheets) : NO_STATES
    if (!own && mine.values.has(states))
      return mine.values.get(states) as V | undefined
    // Team switches shadow a member's whole sheet, even when only one switch changed.
    const keyOf = (states: States) =>
      `${states.length ? JSON.stringify(states) : ''}#${piecesKey(reads)}#${own}`
    let key = keyOf(states)
    let value = values.get(key)
    if (value === undefined && !values.has(key)) {
      value = readAnew(reads)
      // A newly taken branch can read more. Old keys omit those inputs.
      if (sheets.size + pieces.size !== before) {
        values.clear()
        key = keyOf(sheets.size ? statesOf(sheets) : NO_STATES)
      }
      values.set(key, value)
      shared.kept += id.length + key.length
    }
    if (!own) mine.values.set(states, value)
    return value
  }
  const readStat: NonNullable<RotationCalculation['read']> = (
    characterKey,
    path,
    statesOf,
    onField
  ) => {
    team ??= teamOf()
    const { stats, evaluate } = team
    return kept(
      stats,
      `${onField}|${characterKey}|${path.join('.')}`,
      statesOf,
      '',
      (reads) => {
        const value = evaluate(
          reads,
          characterKey,
          statesOf(),
          onField,
          worn,
          (member) => member.first(path)
        )
        return typeof value === 'number' && Number.isFinite(value)
          ? value
          : undefined
      }
    )
  }
  const among =
    (states: States) =>
    (sheets?: ReadonlySet<string>): States =>
      sheets ? states.filter((s) => sheets.has(s.path[0])) : states
  const calculate: RotationCalculation = (
    characterKey,
    path,
    states,
    onField
  ) => readStat(characterKey, path, among(states), onField)
  calculate.read = readStat
  /** A hit's damage, but for a shared reaction's (its contributors each have their own states) */
  const hitDamage = (characterKey: CharacterKey, attack: TeamOptAttack) => {
    team ??= teamOf()
    const { hits, evaluate } = team
    const onField = attack.onField ?? characterKey
    const { excluded } = attackSegments({ ...attack, hits: 1 })[0]
    const statesOf = among(
      [
        ...(overrides.states ?? []),
        ...(attack.states ?? []),
        ...excluded.map((buff) => ({ ...buff, value: '' })),
      ].map((state) => ({ ...state, path: [...state.path] }))
    )
    const snapshots = snapshotAdjustments(
      characterKey,
      attack,
      (member, path, at) => {
        const value = at
          ? readStat(member, path, among(at.states), at.onField)
          : readStat(member, path, statesOf, onField)
        return value === undefined ? undefined : constant(value)
      }
    )
    const { path, reaction, infusionAura, healing } = attack
    return kept(
      hits,
      JSON.stringify([onField, characterKey, path, reaction, infusionAura]),
      statesOf,
      JSON.stringify([
        attack.bonusStats,
        attack.talentMultiplier,
        healing,
        amountsOf(snapshots),
      ]),
      (reads) =>
        evaluate(
          reads,
          characterKey,
          statesOf(),
          onField,
          worn,
          (member, { display }) => {
            const formula = attackFormula(display, attack)
            const layer = attackNumbers(attack, snapshots)
            const damage = (hitMode: 'hit' | 'critHit' | 'avgHit') => {
              const hit = { ...layer.hit, hitMode: constant(hitMode) }
              const own = { ...layer, hit }
              // (one of the rotation's own heals is a formula of this attack alone)
              return (
                formula &&
                (healing?.length ? member.child(own) : member.attack(own)).get(
                  formula
                )
              )
            }
            return critRolls(damage('hit'), damage('critHit'), damage('avgHit'))
          }
        )
    )
  }
  const damageCache = new Map<string, DamageRoll[] | undefined>()
  calculate.damage = (characterKey, attack) => {
    if (!attack.reactionContributors?.length && !overrides.excluded?.length)
      return hitDamage(characterKey, attack)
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
      // (a shared reaction's damage depends on all of the builds)
      if (fixed || damageCache.size) return undefined
      const stats = new Map(
        [...inputsRead.keys()].flatMap(({ pieces }) => [...pieces])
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
      const char = {
        ...memberCharacter(database, m),
        ...overrides.characters?.[m.characterKey],
      }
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
