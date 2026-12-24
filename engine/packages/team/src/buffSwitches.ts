import type { BuffContext } from './data'
import { buffContextKey } from './data'
import type { BuffRef } from './members'
import type { SharedTeam } from './teamSources'

/** A buff context of a play, one object for those alike */
export interface PlannedContext extends BuffContext {
  /** Its number in the play */
  id: number
  /** What the switches are in it, by their number and which of their gear counts (-1: not told) */
  known: Int16Array
  /** What they are when all gear counts, by their key */
  told?: (key: string) => number | undefined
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

/** A switch hangs on two gears at most: that of a member's own buff, and the team's */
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
  const switches = [...buffsOf].map(([key, buffs]) => ({
    key,
    gear: [...new Set(buffs.map(gearOf))],
  }))
  const numbers = new Map(switches.map(({ key }, i) => [key, i]))

  /** What a switch is where only some of its gear counts (`way`: a bit each) */
  const valueIn = (context: PlannedContext, number: number, way: number) => {
    const { key, gear } = switches[number]
    const { excluded, states } = context
    let told = context.told
    if (!told || way !== (1 << gear.length) - 1) {
      const counting = states.filter((state) => {
        const i = gear.indexOf(gearOf(state))
        return i < 0 || way & (1 << i)
      })
      told = values({ excluded, states: counting })
      if (!told)
        throw new Error(`Buff context not prepared: ${buffContextKey(context)}`)
      if (counting.length === states.length) context.told = told
    }
    return told(key) ?? 0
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
      const ways = switches.map(({ gear }) =>
        gear.reduce((way, g, i) => way | (counts(g) ? 1 << i : 0), 0)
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
