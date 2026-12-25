import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamOptAttack,
  TeamOptBuffLimit,
  TeamOptBuffState,
} from '@genshin-optimizer/gi/db'
import { type BuffRef, collectBuffRefs } from './buffStates'
import { refKey } from './buffWindows'
import { GEAR_KEYS } from './gearEffects'
import type { SimulationResult } from './simulationTypes'
import type { SimBuffOwner } from './types'

type Attacks = Partial<Record<CharacterKey, TeamOptAttack[]>>

/** The attacks of some of a play's samples (`rotationAttacks`), as another worker joins them */
export interface AttackPart {
  attacks: Attacks
  /** The buffs these samples have; `off`: an attack says so where it is off */
  buffs: (BuffRef & { off?: true })[]
}

/** What `joinedAttacks` has to know of a play whose attacks were made with the same arguments */
export function attackBuffs(
  sim: SimulationResult,
  current: (owner: SimBuffOwner, path: string[]) => string | undefined,
  explicitGear: boolean
): AttackPart['buffs'] {
  const refs: BuffRef[] = []
  const known = new Set<string>()
  for (const { result } of sim.samples ?? [{ result: sim }])
    collectBuffRefs(result, refs, known)
  return refs.map((ref) => ({
    ...ref,
    ...(((explicitGear && GEAR_KEYS.has(ref.path[0])) ||
      current(ref.owner, ref.path)) && { off: true as const }),
  }))
}

/**
 * Parts with as many samples each as the attacks of all of them: an attack the same in several is
 * one, and a buff only one part has is off in the others
 */
export function joinedAttacks(parts: readonly AttackPart[]): Attacks {
  const all = new Map<string, AttackPart['buffs'][number]>()
  for (const { buffs } of parts)
    for (const buff of buffs)
      if (!all.has(refKey(buff))) all.set(refKey(buff), buff)
  const places = new Map([...all.keys()].map((key, place) => [key, place]))
  /** One list for each distinct one, in the order that all the buffs have, and its number */
  const known = new Map<string, BuffRef[]>()
  const numbers = new Map<unknown, number>()
  const listOf = (refs: (BuffRef & { value?: string })[]) => {
    const placed = refs
      .map((ref) => ({ ref, place: places.get(refKey(ref)) ?? places.size }))
      .sort((a, b) => a.place - b.place)
    const key = placed
      .map(({ ref, place }) => `${place}=${ref.value}`)
      .join('|')
    let list = known.get(key)
    if (!list) {
      known.set(key, (list = placed.map(({ ref }) => ref)))
      numbers.set(list, numbers.size)
    }
    return list
  }
  const byNumber = (_: string, value: unknown) => numbers.get(value) ?? value

  const groups = new Map<
    string,
    { member: CharacterKey; attack: TeamOptAttack }
  >()
  for (const { attacks, buffs } of parts) {
    const has = new Set(buffs.map(refKey))
    const missing = [...all].flatMap(([key, { off, owner, path }]) =>
      off && !has.has(key) ? { owner, path } : []
    )
    /** The part's lists as `listOf` has them, with what each says of the buffs the part has not */
    const joined = <T extends BuffRef>(says?: Omit<T, keyof BuffRef>) => {
      const more = says ? missing.map((ref) => ({ ...ref, ...says })) : []
      const made = new Map<T[] | undefined, BuffRef[]>()
      return (list: T[] | undefined) => {
        if (!list && !more.length) return undefined
        let own = made.get(list)
        if (!own) made.set(list, (own = listOf([...(list ?? []), ...more])))
        return own as T[]
      }
    }
    const on = joined<TeamOptBuffState>()
    const off = joined<TeamOptBuffLimit>({ hits: 0 })
    const captured = joined<TeamOptBuffState>({ value: '' })
    for (const [member, list] of Object.entries(attacks) as [
      CharacterKey,
      TeamOptAttack[],
    ][])
      for (const own of list) {
        const states = on(own.states)
        const limits = off(own.limits)
        const { reactionContributorStates, statSnapshots } = own
        const attack: TeamOptAttack = {
          ...own,
          hits: 0,
          ...(reactionContributorStates && {
            reactionContributorStates: Object.fromEntries(
              Object.entries(reactionContributorStates).map(([ck, list]) => [
                ck,
                captured(list),
              ])
            ),
          }),
          ...(statSnapshots && {
            statSnapshots: statSnapshots.map((snapshot) => ({
              ...snapshot,
              states: captured(snapshot.states)!,
            })),
          }),
          ...(states && { states }),
          ...(limits && { limits }),
        }
        const key = JSON.stringify([member, attack], byNumber)
        let group = groups.get(key)
        if (!group) groups.set(key, (group = { member, attack }))
        group.attack.hits += own.hits / parts.length
      }
  }
  const out: Attacks = {}
  for (const { member, attack } of groups.values())
    (out[member] ??= []).push(attack)
  return out
}
