import type { SimulationResult } from '@genshin-optimizer/engine/sim'
import { rotationBuffs, TRAVELER_STORY } from '@genshin-optimizer/engine/sim'
import type {
  TeamOpt,
  TeamOptAttack,
  TeamOptBuffOwner,
  TeamOptBuffState,
} from '@genshin-optimizer/gi/db'
import type { BuffRef } from './members'
import { buffRefKey, buffStateKey, partySwitch } from './members'

/** Switches the rotation sets in place of a sheet's own: the sheet's, and the state it then has */
export const SHEET_SWITCHES: Record<
  string,
  readonly (readonly [cond: string, value: string])[]
> = {
  'Bennett.fieldRecipient': [['activeInArea', 'activeInArea']],
  'Illuga.c4Recipient': [['c4BurstActive', 'on']],
  'KujouSara.tenguRecipient': [
    ['TenguJuuraiAmbush', 'TenguJuuraiAmbush'],
    ['c6', 'c6'],
  ],
  'Prune.c6Recipient': [['c6RallyReaction', 'on']],
  'Prune.hexRecipient': [['lockRallyReaction', 'swirl']],
  'Qiqi.a1Recipient': [['QiqiA1', 'on']],
  'Venti.hexSwirlRecipient': [['lockBurstSwirl', 'on']],
  'Vodyanitsa.a4Hit': [['a4LeadVocal', 'on']],
}

/** The buffs a play times (`TeamOpt.rotationBuffs`), and the sheets' switches its own stand for */
export function playedBuffs(sim: SimulationResult) {
  const buffs = rotationBuffs(sim)
  const known = new Set(buffs.map(buffRefKey))
  for (const { owner, path } of [...buffs])
    for (const [cond] of SHEET_SWITCHES[path.join('.')] ?? []) {
      const ref = { owner, path: [path[0], cond] }
      if (known.has(buffRefKey(ref))) continue
      known.add(buffRefKey(ref))
      buffs.push(ref)
    }
  return buffs
}

const listed = new WeakMap<readonly BuffRef[], ReadonlySet<string>>()
/**
 * Whether the written rotation times `ref` (`TeamOpt.rotationBuffs`): it is on only where an attack
 * lists it, and the members' own switch for it does not count
 */
export function isRotationBuff(
  teamOpt: Pick<TeamOpt, 'rotationBuffs'> | undefined,
  ref: BuffRef
) {
  const buffs = teamOpt?.rotationBuffs
  if (!buffs?.length) return false
  let keys = listed.get(buffs)
  if (!keys) listed.set(buffs, (keys = new Set(buffs.map(buffStateKey))))
  return keys.has(buffStateKey(ref))
}

/** A member's own switches (or the team's), without the ones for what the written rotation times */
export function countedSwitches<T extends object>(
  teamOpt: Pick<TeamOpt, 'rotationBuffs'> | undefined,
  owner: TeamOptBuffOwner,
  own: T
): T {
  if (
    !teamOpt?.rotationBuffs?.some(
      (ref) => ref.owner === owner || partySwitch(ref)
    )
  )
    return own
  return Object.fromEntries(
    Object.entries(own).flatMap(([item, conds]) => {
      const all = Object.entries((conds ?? {}) as Record<string, unknown>)
      const counted = all.filter(
        ([cond]) => !isRotationBuff(teamOpt, { owner, path: [item, cond] })
      )
      if (counted.length === all.length) return [[item, conds]]
      return counted.length ? [[item, Object.fromEntries(counted)]] : []
    })
  ) as T
}

/**
 * The Traveler's story bonuses a written rotation takes as unlocked, as switches: it lists them with
 * the buffs it times, but they last, so a stat asked of the Traveler has them with no hit to list them
 */
export function storySwitches(
  teamOpt: Pick<TeamOpt, 'rotationBuffs'> | undefined,
  owner: TeamOptBuffOwner
): Partial<Record<string, Record<string, string>>> | undefined {
  const story = teamOpt?.rotationBuffs?.filter(
    ({ owner: of, path: [sheet, name] }) =>
      of === owner && sheet === 'Traveler' && TRAVELER_STORY.includes(name)
  )
  if (!story?.length) return undefined
  return {
    Traveler: Object.fromEntries(story.map(({ path }) => [path[1], 'on'])),
  }
}

/**
 * `attack` with the state `own` gives each of `buffs` it does not list: one entered outside the play
 * that times them would have them off
 */
export function withOwnStates(
  attack: TeamOptAttack,
  buffs: readonly BuffRef[],
  own: (ref: BuffRef) => string | undefined
): TeamOptAttack {
  const known = new Set(
    [...(attack.states ?? []), ...(attack.limits ?? [])].map(buffRefKey)
  )
  const added = buffs.flatMap((ref): TeamOptBuffState[] => {
    const value = known.has(buffRefKey(ref)) ? undefined : own(ref)
    return value ? [{ owner: ref.owner, path: [...ref.path], value }] : []
  })
  return added.length
    ? { ...attack, states: [...(attack.states ?? []), ...added] }
    : attack
}
