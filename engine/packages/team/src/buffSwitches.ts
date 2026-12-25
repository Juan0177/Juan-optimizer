import type { BuffContext } from './data'
import { buffContextKey } from './data'
import type { BuffRef } from './members'
import type { SwitchValues } from './teamDataSelect'
import type { SharedTeam } from './teamSources'

/** A buff context of a play, one object for those alike */
export interface PlannedContext extends BuffContext {
  /** Its number in the play */
  id: number
  /** What the switches are in it, by their number and which of their gear counts (-1: not told) */
  known: Int16Array
  values?: SwitchValues
}

/** What counts in a problem: not the buffs of gear that nobody in it can have */
export interface CountingBuffs {
  /** Whether a gear's buffs count, by its number (`gearOf`) */
  counts: (gear: number) => boolean
  /** What some switches are in a context (all by number, `numberOf`) */
  tell: (
    context: PlannedContext,
    switches: readonly number[],
    into: Int16Array
  ) => void
}

/** Which gear of a switch counts: that of the member's own buff, and the team's */
const OWN = 1
const TEAM = 2
const WAYS = 4

/** A team's buffs as switches: what each is in a play's buff context is worked out once */
export function buffSwitches({
  switches: buffsOf,
  values,
}: Pick<SharedTeam, 'switches' | 'values'>) {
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

  /** What a switch is where only some of its gear counts (`way`) */
  const valueIn = (context: PlannedContext, number: number, way: number) => {
    context.values ??= values(context)
    if (!context.values)
      throw new Error(`Buff context not prepared: ${buffContextKey(context)}`)
    const { key } = switches[number]
    return context.values(key, !!(way & OWN), !!(way & TEAM)) ?? 0
  }

  return {
    gearOf,
    /** A play's buff contexts, one object for those alike */
    contextPool() {
      const contexts = new Map<string, PlannedContext>()
      return ({ excluded, states }: BuffContext): PlannedContext => {
        const key = buffContextKey({ excluded, states })
        let context = contexts.get(key)
        if (!context) {
          const known = new Int16Array(switches.length * WAYS).fill(-1)
          context = { id: contexts.size, excluded, states, known }
          contexts.set(key, context)
        }
        return context
      }
    },
    /** A read's number among the switches (undefined: it is none) */
    numberOf: (name: string) => numbers.get(name),
    /** For a problem in which only the buffs that `keep` tells of count */
    where(keep: (buff: BuffRef) => boolean): CountingBuffs {
      const counting: boolean[] = []
      const counts = (gear: number) => (counting[gear] ??= keep(gears[gear]))
      const ways = switches.map(
        ({ own, team }) =>
          (counts(own) ? OWN : 0) |
          (team !== undefined && counts(team) ? TEAM : 0)
      )
      return {
        counts,
        tell(context, switches, into) {
          const { known } = context
          for (let i = 0; i < switches.length; i++) {
            const number = switches[i]
            const at = number * WAYS + ways[number]
            if (known[at] < 0)
              known[at] = valueIn(context, number, ways[number])
            into[i] = known[at]
          }
        },
      }
    },
  }
}
export type BuffSwitches = ReturnType<typeof buffSwitches>
