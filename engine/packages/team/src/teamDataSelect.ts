import { layeredAssignment, objPathValue } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { Data, StrNode } from '@genshin-optimizer/gi/wr'
import { constant, customRead, threshold } from '@genshin-optimizer/gi/wr'
import type { BuffContext, TeamDataOverrides } from './data'
import { changing, membersData } from './data'
import type { BuffRef } from './members'
import { buffNumber } from './members'

/** The team's calculation data for several buff contexts at once (`getTeamDataSelect`) */
export interface TeamDataSelect {
  teamData: Partial<Record<CharacterKey, Data[]>>
  /**
   * What the switches (reads under `dyn`, by their key there) are in a context, by its key;
   * undefined: not one of the contexts given
   */
  values: (
    contextKey: string
  ) => ((switchKey: string) => number | undefined) | undefined
}

type States = (string | undefined)[]
type Tree = Record<string, unknown>
const stateAt = (conditional: object | undefined, path: readonly string[]) => {
  const state = objPathValue(conditional, path)
  return typeof state === 'string' ? state : undefined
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
  // each buff that some context sets: its state in every one of them
  const buffs = new Map<number, BuffRef & { states: States }>()
  const statesOf = ({ owner, path }: BuffRef) => {
    const id = buffNumber({ owner, path })
    let buff = buffs.get(id)
    if (!buff) {
      const saved = stateAt(conditionals.get(owner), path)
      const states: States = new Array(contexts.size).fill(saved)
      buffs.set(id, (buff = { owner, path, states }))
    }
    return buff.states
  }
  // the team's sheets come over the members', whatever is left in them: the ones only some
  // contexts add, and in which
  const added = new Map<string, boolean[]>()
  let c = 0
  for (const { states, excluded } of contexts.values()) {
    for (const buff of states) {
      const { owner, path, value } = buff
      const all = statesOf(buff)
      // (an off state is no state: a sheet testing `unequal(cond, undefined, …)` reads '' as on)
      if (value === '') all[c] = undefined
      else {
        // (an 'avg' state, The Widsith's random song, keeps the variant a switch picked)
        if (value !== 'avg' || !all[c]) all[c] = value
        if (owner === 'team' && !(path[0] in teamConditional)) {
          const sheet = added.get(path[0]) ?? []
          added.set(path[0], sheet)
          sheet[c] = true
        }
      }
    }
    for (const buff of excluded) statesOf(buff)[c] = undefined
    c++
  }

  const switches = new Map<string, number[]>()
  const teamData: TeamDataSelect['teamData'] = {}
  for (const { characterKey, arts, conditional, build } of members) {
    const universal = changing<object>({ ...conditional, ...teamConditional })
    const switched: { path: readonly string[]; node: StrNode }[] = []
    const put = (path: readonly string[], states: States) => {
      const [first] = states
      if (states.every((state) => state === first)) {
        if (first === undefined) universal.remove(path)
        else universal.set(path, first)
        return
      }
      const key = `§${characterKey}§${path.join('.')}`
      const read = customRead(['dyn', key])
      // 0: no state (the conditional is absent); i: the i-th state
      const distinct = [...new Set(states)].filter((s) => s !== undefined)
      let node: StrNode = constant(undefined)
      distinct.forEach((value, i) => {
        node = threshold(read, i + 1, constant(value), node)
      })
      switches.set(
        key,
        states.map((s) => distinct.indexOf(s!) + 1)
      )
      // (a placeholder: the data is built with a state there, then given the switch)
      universal.set(path, distinct[0])
      switched.push({ path, node })
    }
    for (const { owner, path, states } of buffs.values())
      if (
        !added.has(path[0]) &&
        (owner === 'team' ||
          (owner === characterKey && !(path[0] in teamConditional)))
      )
        put(path, states)
    for (const [sheet, there] of added) {
      const paths = new Map<string, readonly string[]>()
      for (const key of Object.keys((conditional as Tree)[sheet] ?? {}))
        paths.set(key, [sheet, key])
      for (const { owner, path } of buffs.values())
        if (path[0] === sheet && (owner === 'team' || owner === characterKey))
          paths.set(path.slice(1).join('.'), path)
      for (const path of paths.values()) {
        const own = statesOf({ owner: characterKey, path })
        const teams = statesOf({ owner: 'team', path })
        put(
          path,
          own.map((state, i) => (there[i] ? teams[i] : state))
        )
      }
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
  const indexOf = new Map([...contexts.keys()].map((key, i) => [key, i]))
  return {
    teamData,
    values: (contextKey) => {
      const i = indexOf.get(contextKey)
      return i === undefined ? undefined : (key) => switches.get(key)?.[i]
    },
  }
}
