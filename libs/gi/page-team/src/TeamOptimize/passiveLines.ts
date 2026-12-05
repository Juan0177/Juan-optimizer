import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { DocumentConditional } from '@genshin-optimizer/gi/sheets'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import type { Data, StrNode } from '@genshin-optimizer/gi/wr'
import { constant } from '@genshin-optimizer/gi/wr'
import type { ReactNode } from 'react'

/** A weapon or set passive's switch: one value at `path`, or one of several states */
export type PassiveLine = {
  label: ReactNode
  path: readonly string[]
  /** One state: on or off; several: a choice */
  states: [string, ReactNode][]
  /** The members it is a switch for (a sheet can offer one member a switch it does not offer another) */
  members: CharacterKey[]
}

type StateEntry = [string, { name?: ReactNode; path?: readonly string[] }]
const entryId = ([key, state]: StateEntry) =>
  `${(state.path ?? []).join('.')}|${key}`

/**
 * Each section's states for a member, and again with every switch they name turned on until no new
 * one shows (Scroll of the Hero of Cinder City offers its Nightsoul switches only for the reactions
 * on, in another section)
 */
function memberStates(
  passives: DocumentConditional[],
  data: UIData | undefined
): StateEntry[][] {
  const found = passives.map(() => new Map<string, StateEntry>())
  const dynamic = passives.some((s) => typeof s.states === 'function')
  let current = data
  for (let pass = 0; pass < 4; pass++) {
    let added = false
    for (const [i, section] of passives.entries()) {
      const states =
        typeof section.states !== 'function'
          ? section.states
          : current
            ? section.states(current)
            : {}
      for (const entry of Object.entries(states) as StateEntry[])
        if (!found[i].has(entryId(entry))) {
          found[i].set(entryId(entry), entry)
          added = true
        }
    }
    if (!added || !data || !dynamic) break
    const on: Record<string, Record<string, StrNode>> = {}
    for (const entries of found)
      for (const [key, state] of entries.values())
        if (state.path?.length === 2)
          (on[state.path[0]] ??= {})[state.path[1]] = constant(key)
    current = data.child({ conditional: on } as Data)
  }
  return found.map((entries) => [...entries.values()])
}

/** `entries` merged into `order`, each new one after the one before it in its own list */
function mergeOrder(order: StateEntry[], entries: StateEntry[]) {
  let at = -1
  for (const entry of entries) {
    const known = order.findIndex((e) => entryId(e) === entryId(entry))
    if (known >= 0) at = known
    else order.splice(++at, 0, entry)
  }
}

/**
 * A weapon's (or set's) passive switches for the members who could wield it, each read from that
 * member's own data: a section whose states depend on the character (its element, its other
 * switches) offers each member its own, and a line lists the members it is for
 */
export function passiveLines(
  passives: DocumentConditional[],
  weaponKey: string,
  wielders: readonly CharacterKey[],
  teamData: TeamData | undefined
): PassiveLine[] {
  const states = wielders.map((characterKey) =>
    memberStates(passives, teamData?.[characterKey]?.target)
  )
  const out: PassiveLine[] = []
  for (const [i, section] of passives.entries()) {
    const perMember = wielders.map((characterKey, m) => ({
      characterKey,
      entries: states[m][i],
    }))
    const order: StateEntry[] = []
    for (const { entries } of perMember) mergeOrder(order, entries)
    const membersWith = (entry: StateEntry) =>
      perMember
        .filter(({ entries }) =>
          entries.some((e) => entryId(e) === entryId(entry))
        )
        .map(({ characterKey }) => characterKey)
    if ('path' in section && section.path) {
      if (section.path[0] !== weaponKey) continue
      out.push({
        label: section.name,
        path: section.path,
        states: order.map(([key, state]) => [key, state.name ?? key]),
        members: [...wielders],
      })
    } else
      for (const entry of order) {
        const [key, state] = entry
        if (state.path && state.path[0] === weaponKey)
          out.push({
            label: state.name ?? (section as { name?: ReactNode }).name,
            path: state.path,
            states: [[key, state.name ?? key]],
            members: membersWith(entry),
          })
      }
  }
  return out
}
