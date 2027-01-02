import {
  crawlObject,
  layeredAssignment,
  notEmpty,
  objPathValue,
} from '@genshin-optimizer/common/util'
import type {
  IConditionalValues,
  WeaponChoice,
} from '@genshin-optimizer/engine/formulas'
import { charData } from '@genshin-optimizer/engine/formulas'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys, allWeaponKeys } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  ICachedWeapon,
  Team,
  TeamCharacter,
  TeamOptBuffOwner,
} from '@genshin-optimizer/gi/db'
import type { ICharacter } from '@genshin-optimizer/gi/good'
import type { Data, StrNode } from '@genshin-optimizer/gi/wr'
import { constant, getBuildTcArtifactData } from '@genshin-optimizer/gi/wr'
import type { BonusStats, BuffRef } from './members'
import {
  addBonusStats,
  buffNumber,
  stateNumber,
  teamOptMembers,
} from './members'
import { countedSwitches, isRotationBuff, storySwitches } from './rotationBuffs'
import { teamRuleConditionals } from './ruleConditionals'

/**
 * Every conditional that is set in the team, the members' and the team's own, that counts in its
 * damage (not one its written rotation times)
 */
export function teamConditionals(
  database: ArtCharDatabase,
  teamId: string
): { ref: BuffRef; value: string }[] {
  const team = database.teams.get(teamId)
  if (!team) return []
  const result: { ref: BuffRef; value: string }[] = []
  const crawl = (owner: TeamOptBuffOwner, obj: unknown, path: string[]) => {
    if (typeof obj === 'string') {
      if (obj && !isRotationBuff(team.teamOpt, { owner, path }))
        result.push({ ref: { owner, path }, value: obj })
      return
    }
    if (typeof obj !== 'object' || obj === null) return
    for (const [key, value] of Object.entries(obj))
      crawl(owner, value, [...path, key])
  }
  for (const member of teamOptMembers(database, teamId))
    crawl(member.characterKey, member.teamChar.conditional, [])
  crawl('team', team.conditional, [])
  return result
}

/** `base` with `own` on top, per sheet */
export function mergeConditionals(
  base: IConditionalValues | undefined,
  own: IConditionalValues
): IConditionalValues {
  if (!base) return own
  const result: Record<string, Record<string, string>> = {}
  for (const [sheet, values] of Object.entries(base))
    result[sheet] = { ...values }
  for (const [sheet, values] of Object.entries(own))
    result[sheet] = { ...(result[sheet] ?? {}), ...values }
  return result as IConditionalValues
}

/** `conditional` without what is off (''): some sheets read any state as on */
export function withoutOff<T extends object>(conditional: T): T {
  const values = conditional as Record<string, Record<string, string>>
  const off = Object.entries(values).flatMap(([item, conds]) =>
    Object.keys(conds ?? {}).flatMap((cond) =>
      conds[cond] === '' ? [[item, cond]] : []
    )
  )
  if (!off.length) return conditional
  const { result, remove } = changing(conditional)
  for (const path of off) remove(path)
  return result
}

type Tree = Record<string, unknown>
const isTree = (x: unknown): x is Tree => typeof x === 'object' && x !== null

/** A copy of `conditional` to change: only the objects a change is in are copied, once each */
export function changing<T extends object>(conditional: T) {
  const result = { ...conditional } as Tree
  const copied = new Set<unknown>([result])
  /** What holds the end of `path`, made where it is missing */
  const holderOf = (path: readonly string[]) => {
    let at = result
    for (const key of path.slice(0, -1)) {
      let next = at[key]
      if (!copied.has(next)) {
        next = isTree(next) ? { ...next } : {}
        copied.add(next)
        at[key] = next
      }
      at = next as Tree
    }
    return at
  }
  return {
    result: result as T,
    set(path: readonly string[], value: unknown) {
      if (objPathValue(result, path) !== value)
        holderOf(path)[path[path.length - 1]] = value
    },
    remove(path: readonly string[]) {
      if (path.length && objPathValue(result, path) !== undefined)
        delete holderOf(path)[path[path.length - 1]]
    },
  }
}

/** `conditional` with `overrides` on top: a state per path, `''` deletes it */
function withOverrides<T extends object>(
  conditional: T,
  overrides: Record<string, Record<string, string>> | undefined
): T {
  if (!overrides) return conditional
  const { result, set, remove } = changing(conditional)
  for (const [item, conds] of Object.entries(overrides))
    for (const [cond, value] of Object.entries(conds))
      if (value) set([item, cond], value)
      else remove([item, cond])
  return result
}

/**
 * `conditional` with the ones at `states`' paths in those states (`leaf`: as this tree holds them),
 * then without those of `off`
 */
function inContext<T extends object>(
  conditional: T,
  states: readonly { path: readonly string[]; value: string }[],
  off: readonly { path: readonly string[] }[],
  leaf: (value: string) => unknown = (value) => value
): T {
  if (!states.length && !off.length) return conditional
  const { result, set, remove } = changing(conditional)
  // (an off state is no state: a sheet testing `unequal(cond, undefined, …)` reads '' as on)
  for (const { path, value } of states)
    if (value === '') remove(path)
    // (an 'avg' state, The Widsith's random song, keeps the variant a switch picked)
    else if (value === 'avg' && objPathValue(result, path)) continue
    else set(path, leaf(value))
  for (const { path } of off) remove(path)
  return result
}

export interface TeamDataOverrides {
  /** Artifacts per member: real ones or data; members without an entry use their loadout's */
  arts?: Partial<Record<CharacterKey, ICachedArtifact[] | Data>>
  /** Conditionals that are off */
  excluded?: readonly BuffRef[]
  /** Conditionals in another state (before `excluded`) */
  states?: readonly (BuffRef & { value: string })[]
  /** Main stats are counted at this level (at least) for every member's artifacts */
  mainStatAssumptionLevel?: number
  /** Weapons per member; members without an entry use their loadout's */
  weapons?: Partial<Record<CharacterKey, ICachedWeapon>>
  /** Members that may hold any of several weapons (over `weapons`): each one a switch */
  weaponChoices?: Partial<Record<CharacterKey, readonly WeaponChoice[]>>
  /** Conditionals per member, under its own (which win): e.g. a new weapon's passive */
  extraConditionals?: Partial<Record<CharacterKey, IConditionalValues>>
  /** Bonus stats per member, on top of its own (extra buffs: food, an Abyss blessing...) */
  bonusStats?: Partial<Record<CharacterKey, BonusStats>>
  /** Whether the members' own bonus stats count with their builds (default: yes; Team optimize's Extra buffs switch) */
  ownBonusStats?: boolean
  /** A member's character assumptions (e.g. one talent level more, or a standard constellation). */
  characters?: Partial<Record<CharacterKey, CharacterOverride>>
  /**
   * Conditionals per member over its own (they win; before `states`/`excluded`): a state at each
   * path, `''` for off (e.g. KQM mode's weapon and set effects)
   */
  conditionalOverrides?: Partial<
    Record<CharacterKey, Record<string, Record<string, string>>>
  >
  /** The enemy's stats over the team's own (e.g. a boss's RES in another phase of its fight) */
  enemyOverride?: Partial<Record<string, number>>
  /**
   * Whether the members' own build settings count (default: yes): their weapon and artifact set
   * switches and their bonus stats. KQM's builds never take them: KQM's own switches and the rules
   * decide (`conditionalOverrides`, `extraConditionals`), and its extra buffs (`bonusStats`)
   */
  ownBuild?: boolean
  /** Whether the members' own kit switches count (default: yes); KQM's, once it has its own: no */
  ownKit?: boolean
  /** The team's switches instead of its own (`Team.conditional`): KQM's `teamConditional` */
  teamConditional?: Team['conditional']
  /** The enemy instead of the team's (`Team.enemyOverride`), `enemyOverride` still over it: KQM's */
  enemy?: Team['enemyOverride']
}

export const GEAR_KEYS: ReadonlySet<string> = new Set<string>([
  ...allWeaponKeys,
  ...allArtifactSetKeys,
])
/** A member's own conditionals: its gear's unless `ownBuild` is off, its kit's unless `ownKit` is */
const ownConditionalOf = <T extends object>(
  conditional: T,
  ownBuild: boolean,
  ownKit: boolean
) =>
  ownBuild && ownKit
    ? conditional
    : (Object.fromEntries(
        Object.entries(conditional).filter(([key]) =>
          GEAR_KEYS.has(key) ? ownBuild : ownKit
        )
      ) as T)

/** Character assumptions for a calculation, without changing the saved character. */
export type CharacterOverride = Partial<
  Pick<ICharacter, 'level' | 'ascension' | 'talent' | 'constellation'>
>

/** What a member's calculation data is made from, its conditionals aside */
interface MemberData {
  characterKey: CharacterKey
  arts: ICachedArtifact[] | Data
  /** The one it holds (`weaponChoices` aside) */
  weapon: ICachedWeapon
  /** Its own conditionals before any buff context's: the rules' under them, the overrides on top */
  conditional: object
  /** Its data with these conditionals (its own and the team's) */
  build: (conditional: object) => Data[] | undefined
}

/** The members' data as the overrides change it, and the team's own conditionals */
export function membersData(
  database: ArtCharDatabase,
  teamId: string,
  {
    arts = {},
    mainStatAssumptionLevel = 0,
    weapons = {},
    weaponChoices = {},
    extraConditionals: extra,
    bonusStats: extraBonusStats = {},
    characters = {},
    conditionalOverrides = {},
    enemyOverride: enemyExtra,
    ownBuild = true,
    ownBonusStats = true,
    ownKit = true,
    teamConditional,
    enemy,
  }: TeamDataOverrides
): { members: MemberData[]; teamConditional: object } | undefined {
  const team = database.teams.get(teamId)
  if (!team) return undefined
  // (with the members' own builds, the gear effects nobody set are decided by rule)
  const extraConditionals =
    extra ??
    (ownBuild
      ? teamRuleConditionals(database, teamId, team.teamOpt?.attacks ?? {})
      : {})
  const enemyOverride = { ...(enemy ?? team.enemyOverride), ...enemyExtra }
  const members = teamOptMembers(database, teamId).flatMap(
    ({ characterKey, teamChar, loadoutDatum, isTc }): MemberData[] => {
      const {
        infusionAura,
        customMultiTargets,
        conditional,
        bonusStats,
        hitMode,
        reaction,
      } = teamChar
      const dbChar = database.chars.get(characterKey)
      if (!dbChar) return []
      const buildTc = isTc
        ? database.buildTcs.get(loadoutDatum.buildTcId)
        : undefined
      const char: Omit<ICharacter, 'key'> = {
        ...(buildTc?.character ?? dbChar),
        ...characters[characterKey],
      }
      const { level, constellation, ascension, talent } = char
      const memberArts =
        arts[characterKey] ??
        (buildTc
          ? getBuildTcArtifactData(buildTc)
          : (Object.values(
              database.teams.getLoadoutArtifacts(loadoutDatum)
            ).filter(notEmpty) as ICachedArtifact[]))
      const weapon =
        weapons[characterKey] ?? database.teams.getLoadoutWeapon(loadoutDatum)
      const build = (conditional: object) =>
        charData(
          database.gender,
          false,
          mainStatAssumptionLevel,
          {
            key: characterKey,
            level,
            constellation,
            ascension,
            talent,
            infusionAura,
            customMultiTargets,
            conditional: conditional as TeamCharacter['conditional'] &
              Team['conditional'],
            bonusStats:
              ownBuild && ownBonusStats
                ? extraBonusStats[characterKey]
                  ? addBonusStats(bonusStats, extraBonusStats[characterKey])
                  : bonusStats
                : (extraBonusStats[characterKey] ?? {}),
            enemyOverride,
            hitMode,
            reaction,
          },
          weaponChoices[characterKey] ?? weapon,
          memberArts
        )
      return [
        {
          characterKey,
          arts: memberArts,
          weapon,
          conditional: withOverrides(
            withoutOff(
              mergeConditionals(
                extraConditionals[characterKey],
                ownConditionalOf(
                  mergeConditionals(
                    storySwitches(team.teamOpt, characterKey),
                    countedSwitches(team.teamOpt, characterKey, conditional)
                  ),
                  ownBuild,
                  ownKit
                )
              )
            ),
            conditionalOverrides[characterKey]
          ),
          build,
        },
      ]
    }
  )
  return {
    members,
    teamConditional:
      teamConditional ??
      withoutOff(countedSwitches(team.teamOpt, 'team', team.conditional)),
  }
}

const ownedBy =
  (owner: TeamOptBuffOwner) => (ref: { owner: TeamOptBuffOwner }) =>
    ref.owner === owner

/**
 * The team's calculation data, as `getTeamData` builds it, with overrides for any member: its
 * artifacts, and conditionals turned off.
 */
export function getTeamDataWith(
  database: ArtCharDatabase,
  teamId: string,
  { excluded = [], states = [], ...overrides }: TeamDataOverrides
): Partial<Record<CharacterKey, Data[]>> | undefined {
  const team = membersData(database, teamId, overrides)
  if (!team) return undefined
  const teamConditional = inContext(
    team.teamConditional,
    states.filter(ownedBy('team')),
    excluded.filter(ownedBy('team'))
  )
  const teamData: Partial<Record<CharacterKey, Data[]>> = {}
  for (const { characterKey, conditional, build } of team.members) {
    const data = build({
      ...inContext(
        conditional,
        states.filter(ownedBy(characterKey)),
        excluded.filter(ownedBy(characterKey))
      ),
      ...teamConditional,
    })
    if (data) teamData[characterKey] = data
  }
  return teamData
}

/**
 * `getTeamDataWith` in one set of buff states after another (a play's stat reads): only the
 * members' conditionals differ between them, so their data is made once and `conditionals` gives
 * the `conditional` part of it in `states`.
 */
export function getTeamDataInStates(
  database: ArtCharDatabase,
  teamId: string,
  { excluded = [], ...overrides }: Omit<TeamDataOverrides, 'states'>
):
  | {
      teamData: Partial<Record<CharacterKey, Data[]>>
      conditionals: (
        states: BuffContext['states']
      ) => Partial<Record<CharacterKey, object>>
    }
  | undefined {
  const team = membersData(database, teamId, overrides)
  if (!team) return undefined
  const nodes = new Map<string, StrNode>()
  const nodeOf = (value: string) => {
    let node = nodes.get(value)
    if (!node) nodes.set(value, (node = constant(value)))
    return node
  }
  const asNodes = (conditional: object): object => {
    const result = {}
    crawlObject(
      conditional,
      [],
      (x: unknown) => typeof x === 'string',
      (x: string, path: string[]) => layeredAssignment(result, path, nodeOf(x))
    )
    return result
  }
  const teamData: Partial<Record<CharacterKey, Data[]>> = {}
  for (const { characterKey, conditional, build } of team.members) {
    const data = build({ ...conditional, ...team.teamConditional })
    if (data) teamData[characterKey] = data
  }
  const teamOwn = asNodes(team.teamConditional)
  const own = team.members.map(({ characterKey, conditional }) => ({
    characterKey,
    conditional: asNodes(conditional),
  }))
  return {
    teamData,
    conditionals(states) {
      const ofTeam = inContext(
        teamOwn,
        states.filter(ownedBy('team')),
        excluded.filter(ownedBy('team')),
        nodeOf
      )
      return Object.fromEntries(
        own.map(({ characterKey, conditional }) => [
          characterKey,
          {
            ...inContext(
              conditional,
              states.filter(ownedBy(characterKey)),
              excluded.filter(ownedBy(characterKey)),
              nodeOf
            ),
            ...ofTeam,
          },
        ])
      )
    },
  }
}

/** A buff context: the conditionals in another state (`states`), and the ones that are off */
export interface BuffContext {
  excluded: readonly BuffRef[]
  states: readonly (BuffRef & { value: string })[]
}
const inOrder = (numbers: number[]) => numbers.sort((a, b) => a - b).join()
const excludedKeys = new WeakMap<BuffContext['excluded'], string>()
/** `buffContextKey`'s first half: the buffs that are off */
export function excludedKey(excluded: BuffContext['excluded']): string {
  if (!excluded.length) return ''
  let key = excludedKeys.get(excluded)
  if (key === undefined)
    excludedKeys.set(excluded, (key = inOrder(excluded.map(buffNumber))))
  return key
}
const stateKeys = new WeakMap<BuffContext['states'], string>()
/** `buffContextKey`'s second half: the buffs in another state */
export function statesKey(states: BuffContext['states']): string {
  let key = stateKeys.get(states)
  if (key === undefined)
    stateKeys.set(states, (key = inOrder(states.map(stateNumber))))
  return key
}
/** Tells buff contexts apart (while the app runs: buffs are numbered as they come) */
export const buffContextKey = ({ excluded, states }: BuffContext) =>
  `${excludedKey(excluded)}#${statesKey(states)}`
