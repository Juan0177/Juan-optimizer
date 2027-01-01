/** A written rotation taken apart to show it: who is on the field, and what they do there */
import { plain } from './characterNames'

export interface Turn {
  /** Whose it is, by their place in the team */
  member: number
  /** "E N2 3[N5 D]", as it is written */
  keys: string
}

// (of what engine/packages/sim/src/parse.ts reads: ours have arrows)
const BETWEEN_TURNS = /[-=]*>|[→,;\n]/
const KEY =
  /^\d*(?:[ht]?E|Q|N\d(?:-\d)?|C[AF\d]?|[HL]?P|[DFJ]|WK?[\d.]*f?|OUT[\d.]*f?|PU|[?!])+$/i
/** What a key has after it: "[bullets=4]" */
const NOTE = /(?<=[a-z]\d*[?!]*)\[[\w=.]*\]/gi

const isRead = (keys: string) =>
  keys
    .replace(NOTE, '')
    .split(/\d*\[|[\s/\]]+/)
    .every((key) => !key || KEY.test(key))

const LONGEST_NAME = 4

/**
 * `undefined` where it is written in a way this does not read. `team`: what everyone in it is called,
 * which a word of it can stand for ("Kazuha", "Raiden").
 */
export function turnsOf(
  rotation: string,
  team: readonly (readonly string[])[]
): Turn[] | undefined {
  const calls = team.map(
    (names) =>
      new Set(names.flatMap((name) => [name, ...name.split(' ')]).map(plain))
  )
  const turns = rotation
    .split(BETWEEN_TURNS)
    .flatMap((text) => text.trim() || [])
    .map((text) => {
      const words = text.split(/\s+/)
      for (let length = LONGEST_NAME; length > 0; length--) {
        const name = plain(words.slice(0, length).join(''))
        const called = calls.flatMap((each, i) => (each.has(name) ? [i] : []))
        if (called.length !== 1) continue
        const keys = words.slice(length).join(' ')
        return isRead(keys) ? { member: called[0]!, keys } : undefined
      }
      return undefined
    })
  return turns.every((turn) => turn !== undefined) ? turns : undefined
}
