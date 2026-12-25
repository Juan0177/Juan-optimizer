import type { BuffContext } from './data'
import type { BuffRef } from './members'
import type { SwitchColumns } from './teamDataSelect'
import type { SharedTeam } from './teamSources'

/** What a switch is in each of a play's contexts */
export interface SwitchColumn {
  /** Tells it apart from the others of the play */
  id: number
  /** By context; a number: in all of them */
  values: Int16Array | number
  /** By context, a place for each value, from 0 up to `most` (none where all are the same) */
  places: Int16Array
  most: number
}

/** A play's contexts by what some switches are in them */
export interface ContextSettings {
  /** By context: a number for those alike in all of the switches */
  settingOf: Uint16Array | Uint32Array
  /** One context of each */
  contexts: number[]
}
/** `ContextSettings`, and those with one switch more (by its `id`) */
interface SettingsNode extends ContextSettings {
  more: Map<number, SettingsNode>
}

/** A play's buff contexts by number, one for those alike */
export interface PlayContexts {
  /** (alike lists are one object in a play) */
  numberOf: (context: BuffContext) => number
  /** What a switch is in them where only some of its gear counts (`way`) */
  column: (number: number, way: number) => SwitchColumn
  settingsBy: (columns: readonly SwitchColumn[]) => ContextSettings
}

/** What counts in a problem: not the buffs of gear that nobody in it can have */
export interface CountingBuffs {
  /** Whether a gear's buffs count, by its number (`gearOf`) */
  counts: (gear: number) => boolean
  /** What a switch (by number, `numberOf`) is in a play's contexts */
  columnIn: (contexts: PlayContexts, number: number) => SwitchColumn
}

/** Which gear of a switch counts: that of the member's own buff, and the team's */
const OWN = 1
const TEAM = 2
const WAYS = 4
/** More than a play has lists of buffs */
const MOST_LISTS = 2 ** 26
/** Up to here a switch's values are few enough for a place each */
const MOST_NEAR = 32
/** A play's settings by some switches that are kept: its problems mostly go by the same ones */
const SETTINGS_KEPT = 400

/** A team's buffs as switches: what each is in a play's buff contexts is worked out once */
export function buffSwitches({
  switches: buffsOf,
  columns: columnsOf,
}: Pick<SharedTeam, 'switches' | 'columns'>) {
  /** The gear (or kits) that buffs are of, each by one of its buffs */
  const gears: BuffRef[] = []
  const gearNumbers = new Map<string, number>()
  const gearOf = (buff: BuffRef) => {
    const key = `${buff.owner}|${buff.path[0]}`
    let number = gearNumbers.get(key)
    if (number === undefined)
      gearNumbers.set(key, (number = gears.push(buff) - 1))
    return number
  }
  const switches = [...buffsOf].map(([key, [own, team]]) => ({
    key,
    own: gearOf(own),
    team: team && gearOf(team),
  }))
  const numbers = new Map(switches.map(({ key }, i) => [key, i]))

  return {
    gearOf,
    playContexts: () =>
      playContexts((contexts) => {
        const told = columnsOf(contexts)
        return (id) => {
          const { key } = switches[Math.floor(id / WAYS)]
          return told(key, !!(id & OWN), !!(id & TEAM))!
        }
      }),
    /** A read's number among the switches (undefined: it is none) */
    numberOf: (name: string) => numbers.get(name),
    /** For a problem in which only the buffs that `keep` tells of count */
    where(keep: (buff: BuffRef) => boolean): CountingBuffs {
      const counting: boolean[] = []
      const counts = (gear: number) => (counting[gear] ??= keep(gears[gear]))
      return {
        counts,
        columnIn(contexts, number) {
          const { own, team } = switches[number]
          const way =
            (counts(own) ? OWN : 0) |
            (team !== undefined && counts(team) ? TEAM : 0)
          return contexts.column(number, way)
        },
      }
    },
  }
}
export type BuffSwitches = ReturnType<typeof buffSwitches>

/** `valuesIn`: what each switch is in contexts, by its number and which of its gear counts */
function playContexts(
  valuesIn: (
    contexts: readonly BuffContext[]
  ) => (id: number) => ReturnType<SwitchColumns> & {}
): PlayContexts {
  const contexts: BuffContext[] = []
  const known = new Map<number, number>()
  const lists = new Map<object, number>()
  const listNumber = (list: readonly unknown[]) => {
    if (!list.length) return 0
    let number = lists.get(list)
    if (number === undefined) lists.set(list, (number = lists.size + 1))
    return number
  }
  let told: ReturnType<typeof valuesIn> | undefined
  let columns: SwitchColumn[] = []
  let all: SettingsNode | undefined
  let kept = 0
  const withMore = (node: SettingsNode, column: SwitchColumn) => {
    let more = node.more.get(column.id)
    if (!more) {
      more = { ...splitBy(node, column), more: new Map() }
      node.more.set(column.id, more)
      kept++
    }
    return more
  }
  return {
    numberOf(context) {
      const { states, excluded } = context
      const key = listNumber(states) * MOST_LISTS + listNumber(excluded)
      let number = known.get(key)
      if (number === undefined) {
        known.set(key, (number = contexts.push(context) - 1))
        told = all = undefined
        columns = []
      }
      return number
    },
    column(number, way) {
      const id = number * WAYS + way
      let column = columns[id]
      if (!column) {
        told ??= valuesIn(contexts)
        columns[id] = column = columnOf(id, told(id))
      }
      return column
    },
    settingsBy(columns) {
      if (!all || kept > SETTINGS_KEPT) {
        all = { ...unsplit(contexts.length), more: new Map() }
        kept = 0
      }
      return [...columns].sort((a, b) => a.id - b.id).reduce(withMore, all)
    },
  }
}

function columnOf(id: number, values: Int16Array | number): SwitchColumn {
  if (typeof values === 'number') return { id, values, places: NONE, most: 0 }
  const [first] = values
  let most = first
  let alike = true
  for (const value of values) {
    if (value > most) most = value
    if (value !== first) alike = false
  }
  if (alike) return { id, values: first, places: NONE, most: 0 }
  if (most <= MOST_NEAR) return { id, values, places: values, most }
  // (a count's values are far apart: numbered as they come)
  const known = new Map<number, number>()
  const places = new Int16Array(values.length)
  for (let i = 0; i < values.length; i++) {
    let place = known.get(values[i])
    if (place === undefined) known.set(values[i], (place = known.size))
    places[i] = place
  }
  return { id, values, places, most: known.size - 1 }
}
const NONE = new Int16Array()

const numbersOf = (count: number) =>
  count < 2 ** 16 ? new Uint16Array(count) : new Uint32Array(count)

const unsplit = (count: number): ContextSettings => ({
  settingOf: numbersOf(count),
  contexts: [0],
})

/** `ContextSettings` by one switch more */
function splitBy(
  { settingOf, contexts }: ContextSettings,
  { values, places, most }: SwitchColumn
): ContextSettings {
  if (typeof values === 'number') return { settingOf, contexts }
  const split = {
    settingOf: numbersOf(settingOf.length),
    contexts: [] as number[],
  }
  const width = most + 1
  const next = new Int32Array(contexts.length * width).fill(-1)
  for (let i = 0; i < settingOf.length; i++) {
    const at = settingOf[i] * width + places[i]
    if (next[at] < 0) next[at] = split.contexts.push(i) - 1
    split.settingOf[i] = next[at]
  }
  return split
}
