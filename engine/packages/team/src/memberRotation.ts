import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamOpt,
  TeamOptAttack,
  TeamOptBuffState,
} from '@genshin-optimizer/gi/db'
import { attackSegments } from './attackSegments'
import type { BuffRef } from './members'
import { buffRefKey, buffStateKey } from './members'
import { isInField, rotationField, TEAM_BUFF_INSIDE } from './polestarField'
import type { Votes } from './votes'
import { mostOf, sharesOf, vote } from './votes'

/** What a member's hits meet in the saved rotation (`memberRotation`) */
export interface MemberRotation {
  /**
   * Each buff the rotation times in the state that stands for them ('' = off, `mostOf`). A Polestar
   * Field is on or off as a whole
   */
  states: readonly (TeamOptBuffState & {
    /** The part of the hits that have it so (0 to 1) */
    share: number
    /** The part that has it on, where the state is only close to the average of theirs */
    on?: number
  })[]
  /** Who is on the field for most of them (undefined: the team's default) */
  onField: CharacterKey | undefined
}

const known = new WeakMap<
  object,
  { buffs: readonly BuffRef[]; members: Map<CharacterKey, MemberRotation> }
>()
/**
 * The buffs `characterKey`'s hits meet in the team's written rotation, and who is on the field for
 * them (for a member without any, the whole team's hits): what its own pages show its stats with.
 * Undefined for attacks that keep no list of the buffs they time.
 */
export function memberRotation(
  teamOpt: Pick<TeamOpt, 'attacks' | 'rotationBuffs'> | undefined,
  characterKey: CharacterKey
): MemberRotation | undefined {
  if (!teamOpt?.rotationBuffs) return undefined
  const { attacks, rotationBuffs: buffs } = teamOpt
  let kept = known.get(attacks)
  if (kept?.buffs !== buffs)
    known.set(attacks, (kept = { buffs, members: new Map() }))
  let found = kept.members.get(characterKey)
  if (!found)
    kept.members.set(
      characterKey,
      (found = readRotation(attacks, buffs, characterKey))
    )
  return found
}

function readRotation(
  attacks: TeamOpt['attacks'],
  rotationBuffs: readonly BuffRef[],
  characterKey: CharacterKey
): MemberRotation {
  const members = Object.keys(attacks) as CharacterKey[]
  const own = attacks[characterKey]?.some(({ hits }) => hits > 0)
  const rows = (own ? [characterKey] : members).flatMap((attacker) =>
    (attacks[attacker] ?? [])
      .filter(({ hits }) => hits > 0)
      .map((attack) => ({ attacker, attack }))
  )
  const timed = new Set(rotationBuffs.map(buffRefKey))
  const refs = new Map<string, BuffRef>(
    rotationBuffs.map((ref) => [buffRefKey(ref), ref])
  )
  const field = rotationField(rotationBuffs, members)
  for (const { ref } of field.inside) {
    const key = buffRefKey(ref)
    timed.add(key)
    if (!refs.has(key)) refs.set(key, ref)
  }
  const states = new Map<string, Votes>()
  const count = (key: string, value: string, hits: number) => {
    let votes = states.get(key)
    if (!votes) states.set(key, (votes = new Map()))
    vote(votes, value, hits)
  }
  /** The states of the hits in a Polestar Field, or in the Radiance that outlasts it by 2 s */
  const inField: { now: ReadonlyMap<string, string>; hits: number }[] = []
  const fields: Votes<CharacterKey> = new Map()
  let all = 0
  for (const { attacker, attack } of rows) {
    const cast = own ? castSnapshot(attack, characterKey) : undefined
    const onField = cast?.onField ?? attack.onField
    if (onField) vote(fields, onField, attack.hits)
    const values = new Map<string, string>()
    for (const s of [...(attack.states ?? []), ...(cast?.states ?? [])])
      if (s.value) values.set(buffRefKey(s), s.value)
    for (const s of [...(attack.states ?? []), ...(attack.limits ?? [])])
      if (!refs.has(buffRefKey(s))) refs.set(buffRefKey(s), s)
    const held = new Set(
      cast?.states.flatMap((s) => (s.value ? buffRefKey(s) : []))
    )
    for (const { hits, excluded } of attackSegments(attack)) {
      const off = new Set(excluded.map(buffRefKey))
      /** (any member's copy of a party switch has it on) */
      const now = new Map<string, string>()
      for (const [key, ref] of refs) {
        const value =
          off.has(key) && !held.has(key) ? '' : (values.get(key) ?? '')
        // (gear the attack does not list is in its switch's or its rule's state)
        if (!value && !off.has(key) && !timed.has(key)) continue
        const state = buffStateKey(ref)
        if (!now.get(state)) now.set(state, value)
      }
      if (isInField(field, now, attacker)) {
        for (const { key, value } of field.inside)
          if (!now.get(key)) now.set(key, value)
        inField.push({ now, hits })
      }
      for (const [key, value] of now) count(key, value, hits)
      all += hits
    }
  }

  const values = new Map(
    [...states].map(([key, votes]) => [key, mostOf(votes)])
  )
  // (the field is there with all it has or not at all: where the character has a state for being
  // inside, by that)
  const says = field.inside.find(({ ref }) => ref.owner === characterKey)
  const fieldHits = inField.reduce((sum, { hits }) => sum + hits, 0)
  if (says ? values.get(says.key) === says.value : 2 * fieldHits >= all) {
    for (const key of field.own) {
      const votes: Votes = new Map()
      for (const { now, hits } of inField) vote(votes, now.get(key) ?? '', hits)
      values.set(key, mostOf(votes))
    }
    for (const { key, value } of field.inside)
      if (!values.get(key)) values.set(key, value)
  } else
    for (const { ref, key, value } of field.inside)
      if (values.get(key) === value && !TEAM_BUFF_INSIDE.has(ref.owner))
        values.set(key, '')

  const listed = new Set<string>()
  return {
    states: [...refs.values()].flatMap((ref) => {
      const key = buffStateKey(ref)
      const votes = states.get(key)
      if (!votes || listed.has(key)) return []
      listed.add(key)
      const value = values.get(key) ?? ''
      return [
        {
          owner: ref.owner,
          path: [...ref.path],
          value,
          ...sharesOf(votes, value),
        },
      ]
    }),
    onField: mostOf(fields) || undefined,
  }
}

/** The moment an attack took its member's own stats at, if before it hits (Pyronado, at its cast) */
const castSnapshot = (attack: TeamOptAttack, characterKey: CharacterKey) =>
  attack.statSnapshots?.find(
    (s) =>
      s.path[0] === 'total' &&
      (!s.characterKey || s.characterKey === characterKey)
  )
