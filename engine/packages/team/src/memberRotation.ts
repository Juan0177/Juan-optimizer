import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamOpt,
  TeamOptAttack,
  TeamOptBuffState,
} from '@genshin-optimizer/gi/db'
import { attackSegments } from './attackSegments'
import type { BuffRef } from './members'
import { buffRefKey, buffStateKey } from './members'

/** What a member's hits meet in the saved rotation (`memberRotation`) */
export interface MemberRotation {
  /** Each buff the rotation times, in the state most of them have it in ('' = off) */
  states: readonly (TeamOptBuffState & {
    /** The part of the hits that have it so (0 to 1) */
    share: number
  })[]
  /** Who is on the field for most of them (undefined: the team's default) */
  onField: CharacterKey | undefined
}

/**
 * Kits whose rotations saved up to v1.120 have only their Stellar hits say that they land in a
 * Polestar Field: the switch of their sheet, and what it is inside one
 */
const HITS_INSIDE_FIELD: Partial<Record<CharacterKey, [string, string]>> = {
  Odette: ['a0StellarRadiance', 'sc'],
  Sandrone: ['a0StellarRadianceSc', 'on'],
}
const FIELD_STATES = ['oppInsidePole', 'polestarStacks'].map((cond) =>
  buffStateKey({ owner: 'team', path: ['reaction', cond] })
)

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
  const own = attacks[characterKey]?.filter(({ hits }) => hits > 0)
  const rows = own?.length
    ? own
    : Object.values(attacks).flatMap(
        (list) => list?.filter(({ hits }) => hits > 0) ?? []
      )
  const timed = new Set(rotationBuffs.map(buffRefKey))
  const refs = new Map<string, BuffRef>(
    rotationBuffs.map((ref) => [buffRefKey(ref), ref])
  )
  const [cond, insideValue] =
    (own?.length && HITS_INSIDE_FIELD[characterKey]) || []
  const inside =
    cond && buffStateKey({ owner: characterKey, path: [characterKey, cond] })
  const states = new Map<string, Map<string, number>>()
  const fields = new Map<CharacterKey, number>()
  for (const attack of rows) {
    const cast = own?.length ? castSnapshot(attack, characterKey) : undefined
    const onField = cast?.onField ?? attack.onField
    if (onField) addTo(fields, onField, attack.hits)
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
      if (
        inside &&
        insideValue &&
        now.get(inside) === '' &&
        FIELD_STATES.some((key) => now.get(key))
      )
        now.set(inside, insideValue)
      for (const [key, value] of now) {
        let weights = states.get(key)
        if (!weights) states.set(key, (weights = new Map()))
        addTo(weights, value, hits)
      }
    }
  }
  const listed = new Set<string>()
  return {
    states: [...refs.values()].flatMap((ref) => {
      const key = buffStateKey(ref)
      const most = listed.has(key) ? undefined : mostOf(states.get(key))
      listed.add(key)
      return most ? [{ owner: ref.owner, path: [...ref.path], ...most }] : []
    }),
    onField: mostOf(fields)?.value,
  }
}

/** The moment an attack took its member's own stats at, if before it hits (Pyronado, at its cast) */
const castSnapshot = (attack: TeamOptAttack, characterKey: CharacterKey) =>
  attack.statSnapshots?.find(
    (s) =>
      s.path[0] === 'total' &&
      (!s.characterKey || s.characterKey === characterKey)
  )

const addTo = <T>(weights: Map<T, number>, value: T, hits: number) =>
  weights.set(value, (weights.get(value) ?? 0) + hits)

function mostOf<T>(weights: ReadonlyMap<T, number> | undefined) {
  let most: [T, number] | undefined
  let total = 0
  for (const entry of weights ?? []) {
    total += entry[1]
    if (!most || entry[1] > most[1]) most = entry
  }
  return most && { value: most[0], share: most[1] / total }
}
