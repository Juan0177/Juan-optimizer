import { layeredAssignment, objPathValue } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { Data, StrNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  customRead,
  customStringRead,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { countedBuffs, countStates } from './countedBuffs'
import type { BuffContext, TeamDataOverrides } from './data'
import { changing, membersData } from './data'
import type { BuffRef } from './members'
import { buffNumber } from './members'

/** The team's calculation data for several buff contexts at once (`getTeamDataSelect`) */
export interface TeamDataSelect {
  teamData: Partial<Record<CharacterKey, Data[]>>
  /** Whether a context's buffs are only in states that those given have (`values`) */
  covers: (context: BuffContext) => boolean
  /**
   * What the switches (reads under `dyn`, by their key there) are in a context: one of those given,
   * or any other whose buffs are only in states these have; undefined for one with another state
   */
  values: (context: BuffContext) => SwitchValues | undefined
  /** `values` for many contexts, a switch at a time (one with a state not given throws) */
  columns: (contexts: readonly BuffContext[]) => SwitchColumns
  /** The switches, each with the buffs whose states in a context decide what it is there */
  switches: ReadonlyMap<string, SwitchedBuffs>
}
/** `own`, `team`: whether the context counts for those of the switch's buffs (else as saved) */
export type SwitchValues = (
  switchKey: string,
  own?: boolean,
  team?: boolean
) => number | undefined
/** What a switch is in each of some contexts (`SwitchValues`; a number: in all of them) */
export type SwitchColumns = (
  ...of: Required<Parameters<SwitchValues>>
) => Int16Array | number | undefined
/** A member's own buff, and the team's: the switch is that one where a context has its sheet */
export type SwitchedBuffs = readonly [own: BuffRef, team?: BuffRef]

type State = string | undefined
type Tree = Record<string, unknown>
const stateAt = (conditional: object | undefined, path: readonly string[]) => {
  const state = objPathValue(conditional, path)
  return typeof state === 'string' ? state : undefined
}

/** A buff's states: the saved one, and those that contexts set */
interface Buff extends BuffRef {
  id: number
  saved: State
  states: Set<State>
  /** The number that a state of it is, whatever contexts set (`countStates`) */
  countOf?: (state: State) => number | undefined
}
/** A member's switch: the numbers of its buff's states (0: none) */
interface Switch {
  /** (undefined: a state it was not made for) */
  numberOf: (state: State) => number | undefined
  own: Buff
  /** The team's, which is it in the contexts that have its sheet (`sheet`) */
  team?: Buff
  sheet?: string
}
/** A buff's states in many contexts: which each one has (the first: the saved one) */
interface StateColumn {
  states: State[]
  at: Int16Array
}
/** The states a context sets, by buff, and the sheets it adds to the team's */
interface ContextStates {
  states: Map<number, State>
  sheets: Set<string>
}

/**
 * `getTeamDataWith` for many buff contexts (by key) in one calculation: a conditional whose state
 * differs between them is a switch in the data (a read under `dyn`, with a branch per state)
 * instead of a constant, so formulas folded once in this data hold every context's version, and
 * a context's own comes from folding them again with its `values` (cheap). The same numbers as
 * one `getTeamDataWith` per context, for a fraction of the work.
 */
export function getTeamDataSelect(
  database: ArtCharDatabase,
  teamId: string,
  overrides: Omit<TeamDataOverrides, 'excluded' | 'states'>,
  contexts: ReadonlyMap<string, BuffContext>
): TeamDataSelect | undefined {
  const team = contexts.size
    ? membersData(database, teamId, overrides)
    : undefined
  if (!team) return undefined
  const { members, teamConditional } = team
  const conditionals = new Map<string, object>([
    ['team', teamConditional],
    ...members.map((m) => [m.characterKey, m.conditional] as const),
  ])
  const buffs = new Map<number, Buff>()
  const buffOf = ({ owner, path }: BuffRef): Buff => {
    const id = buffNumber({ owner, path })
    let buff = buffs.get(id)
    if (!buff) {
      const saved = stateAt(conditionals.get(owner), path)
      buff = { owner, path, id, saved, states: new Set() }
      buffs.set(id, buff)
    }
    return buff
  }
  const statesOf = ({ states, excluded }: BuffContext): ContextStates => {
    const set = new Map<number, State>()
    const sheets = new Set<string>()
    for (const buff of states) {
      const { owner, path, value } = buff
      const { id, saved } = buffOf(buff)
      // (an off state is no state: a sheet testing `unequal(cond, undefined, …)` reads '' as on)
      if (value === '') set.set(id, undefined)
      else {
        // (an 'avg' state, The Widsith's random song, keeps the variant a switch picked)
        const before = set.has(id) ? set.get(id) : saved
        set.set(id, value === 'avg' && before ? before : value)
        if (owner === 'team' && !(path[0] in teamConditional))
          sheets.add(path[0])
      }
    }
    for (const buff of excluded) set.set(buffOf(buff).id, undefined)
    return { states: set, sheets }
  }
  const given = [...contexts.values()].map(statesOf)
  // the team's sheets come over the members', whatever is left in them: the ones only some
  // contexts add
  const added = new Set(given.flatMap(({ sheets }) => [...sheets]))
  const stateIn = ({ states }: ContextStates, { id, saved }: Buff) =>
    states.has(id) ? states.get(id) : saved
  for (const { characterKey } of members)
    for (const path of countedBuffs(characterKey))
      buffOf({ owner: characterKey, path })
  for (const buff of buffs.values()) {
    for (const at of given) buff.states.add(stateIn(at, buff))
    const countOf = countStates(buff.path)
    if (
      [buff.saved, ...buff.states].every(
        (state) => countOf?.(state) !== undefined
      )
    )
      buff.countOf = countOf
  }

  const switches = new Map<string, Switch>()
  const switchState = (
    at: ContextStates,
    { own, team, sheet }: Switch,
    ownCounts = true,
    teamCounts = true
  ) => {
    if (teamCounts && sheet !== undefined && at.sheets.has(sheet))
      return stateIn(at, team!)
    return ownCounts ? stateIn(at, own) : own.saved
  }
  const teamData: TeamDataSelect['teamData'] = {}
  for (const { characterKey, arts, conditional, build } of members) {
    const universal = changing<object>({ ...conditional, ...teamConditional })
    const switched: { path: readonly string[]; node: StrNode }[] = []
    const put = (path: readonly string[], of: Omit<Switch, 'numberOf'>) => {
      const key = `§${characterKey}§${path.join('.')}`
      const { countOf } = of.own
      if (countOf && (!of.team || of.team.countOf)) {
        switches.set(key, { ...of, numberOf: countOf })
        universal.set(path, '0')
        switched.push({ path, node: customStringRead(['dyn', key]) })
        return
      }
      const numbers = new Map<State, number>()
      const own: Switch = { ...of, numberOf: (state) => numbers.get(state) }
      const states = new Set(given.map((at) => switchState(at, own)))
      const [first] = states
      if (states.size === 1) {
        if (first === undefined) universal.remove(path)
        else universal.set(path, first)
        return
      }
      const read = customRead(['dyn', key])
      // 0: no state (the conditional is absent); i: the i-th state
      states.delete(undefined)
      const byNumber = [undefined, ...states]
      byNumber.forEach((state, i) => numbers.set(state, i))
      const among = (from: number, to: number): StrNode => {
        if (from === to) return constant(byNumber[from])
        const half = Math.ceil((from + to) / 2)
        return threshold(read, half, among(half, to), among(from, half - 1))
      }
      switches.set(key, own)
      // (a placeholder: the data is built with a state there, then given the switch)
      universal.set(path, byNumber[1])
      switched.push({ path, node: among(0, states.size) })
    }
    for (const buff of [...buffs.values()]) {
      const { owner, path } = buff
      if (
        !added.has(path[0]) &&
        (owner === 'team' ||
          (owner === characterKey && !(path[0] in teamConditional)))
      )
        put(path, { own: buff })
    }
    for (const sheet of added) {
      const paths = new Map<string, readonly string[]>()
      for (const key of Object.keys((conditional as Tree)[sheet] ?? {}))
        paths.set(key, [sheet, key])
      for (const { owner, path } of buffs.values())
        if (path[0] === sheet && (owner === 'team' || owner === characterKey))
          paths.set(path.slice(1).join('.'), path)
      for (const path of paths.values())
        put(path, {
          own: buffOf({ owner: characterKey, path }),
          team: buffOf({ owner: 'team', path }),
          sheet,
        })
    }
    const sheetData = build(universal.result)
    if (!sheetData) continue
    if (switched.length) {
      // (the character's own data: after its artifacts', before its weapon's)
      const own = sheetData[Array.isArray(arts) ? arts.length : 1]
      if (!own?.['conditional'])
        throw new Error('No conditional data to switch')
      for (const { path, node } of switched)
        layeredAssignment(own, ['conditional', ...path], node)
    }
    teamData[characterKey] = sheetData
  }
  /** (a buff that none of the contexts sets is as saved) */
  const has = ({ saved, states, countOf }: Buff, state: State) =>
    countOf?.(state) !== undefined ||
    (states.size ? states.has(state) : state === saved)
  const isGiven = ({ states, sheets }: ContextStates) => {
    for (const [id, state] of states)
      if (!has(buffs.get(id)!, state)) return false
    for (const sheet of sheets) if (!added.has(sheet)) return false
    return true
  }
  /** Whether all of these states are given (one list is of many contexts) */
  const allGiven = new WeakMap<BuffContext['states'], boolean>()
  return {
    teamData,
    covers: (context) => {
      const { excluded, states } = context
      let all = allGiven.get(states)
      if (all === undefined) {
        all = isGiven(statesOf({ excluded: [], states }))
        allGiven.set(states, all)
      }
      return all
        ? excluded.every((buff) => has(buffOf(buff), undefined))
        : isGiven(statesOf(context))
    },
    values: (context) => {
      const at = statesOf(context)
      if (!isGiven(at)) return undefined
      return (key, own, team) => {
        const of = switches.get(key)
        if (!of) return undefined
        const number = of.numberOf(switchState(at, of, own, team))
        if (number === undefined)
          throw new Error(`Buff state not prepared: ${key}`)
        return number
      }
    },
    columns(contexts) {
      const states = new Map<number, StateColumn>()
      const sheets = new Map<string, Uint8Array>()
      const columnOf = ({ id, saved }: Buff) => {
        let column = states.get(id)
        if (!column) {
          column = { states: [saved], at: new Int16Array(contexts.length) }
          states.set(id, column)
        }
        return column
      }
      const placeOf = ({ states }: StateColumn, state: State) => {
        const at = states.indexOf(state)
        return at < 0 ? states.push(state) - 1 : at
      }
      /** What a state of the contexts' lists sets (one object there is in many of them) */
      const setBy = (state: BuffContext['states'][number]) => {
        const { owner, path, value } = state
        const column = columnOf(buffOf(state))
        const place = placeOf(column, value === '' ? undefined : value)
        const adds =
          value !== '' && owner === 'team' && !(path[0] in teamConditional)
        let sheet = adds ? sheets.get(path[0]) : undefined
        if (adds && !sheet)
          sheets.set(path[0], (sheet = new Uint8Array(contexts.length)))
        return { column, place, sheet, average: value === 'avg' }
      }
      const known = new Map<object, ReturnType<typeof setBy>>()
      contexts.forEach((context, i) => {
        for (const state of context.states) {
          let set = known.get(state)
          if (!set) known.set(state, (set = setBy(state)))
          const { column, place, sheet, average } = set
          if (!average || !column.states[column.at[i]]) column.at[i] = place
          if (sheet) sheet[i] = 1
        }
        for (const buff of context.excluded) {
          const column = columnOf(buffOf(buff))
          column.at[i] = placeOf(column, undefined)
        }
      })
      return (key, ownCounts, teamCounts) => {
        const of = switches.get(key)
        if (!of) return undefined
        const { own, team, sheet } = of
        const numberOf = (state: State) => of.numberOf(state) ?? -1
        const added = sheet === undefined ? undefined : sheets.get(sheet)
        const adds = teamCounts && added
        if (!adds && !(ownCounts && states.has(own.id))) {
          const saved = numberOf(own.saved)
          if (saved >= 0) return saved
        }
        const values = new Int16Array(contexts.length)
        /** The buff's state in each context (`where` it has the team's sheet) */
        const fill = (buff: Buff, where?: Uint8Array) => {
          const column = states.get(buff.id)
          const told = (column?.states ?? [buff.saved]).map(numberOf)
          for (let i = 0; i < values.length; i++)
            if (!where || where[i]) values[i] = told[column ? column.at[i] : 0]
        }
        if (ownCounts) fill(own)
        else values.fill(numberOf(own.saved))
        if (adds) fill(team!, adds)
        if (values.includes(-1))
          throw new Error(`Buff state not prepared: ${key}`)
        return values
      }
    },
    switches: new Map(
      [...switches].map(([key, { own, team }]) => [key, [own, team]])
    ),
  }
}
