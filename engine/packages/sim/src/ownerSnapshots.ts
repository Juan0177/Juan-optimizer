import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { InputPremodKey } from '@genshin-optimizer/gi/wr-types'
import { isTakenLive } from './liveSnapshots'
import type { SimBuffOwner, SimBuffWindow, SimHit, SimSnapshot } from './types'

type BuffRef = { owner: SimBuffOwner; path: string[] }

/**
 * The owners' snapshots hits take for the buffs whose amounts snapshot their owner's stats when
 * applied (`SimBuffWindow.snapshot`), read with a simulation's buff states (`rotationAttacks`'):
 * `stateAt` lists every buff's state at a hit, in `refs`' order
 */
export function ownerSnapshots({
  windows,
  refs,
  stateAt,
  endAt,
  keyOf,
}: {
  windows: readonly SimBuffWindow[]
  refs: readonly BuffRef[]
  stateAt: (hit: SimHit, index: number) => string[]
  /** A window's end for a member (its hitlag counted) */
  endAt: (window: SimBuffWindow, member: CharacterKey) => number
  /** A buff's key */
  keyOf: (ref: BuffRef) => string
}) {
  const byBuff = new Map<string, SimBuffWindow[]>()
  for (const w of windows)
    if (w.value && w.snapshot?.length && w.snapshotT !== undefined) {
      const key = keyOf(w)
      const list = byBuff.get(key)
      if (list) list.push(w)
      else byBuff.set(key, [w])
    }
  const snapshotting = [...byBuff].map(([key, list]) => ({
    key,
    windows: list,
    stats: [...new Set(list.flatMap((w) => w.snapshot!.map((a) => a.stat)))],
  }))
  /** The latest of a buff's windows on for a member at `t` */
  const latestOn = (
    list: readonly SimBuffWindow[],
    member: CharacterKey,
    t: number
  ) => {
    let found: SimBuffWindow | undefined
    for (const w of list)
      if (
        w.start <= t &&
        t < endAt(w, member) &&
        (!w.recipient || w.recipient === member) &&
        (!found || w.start >= found.start)
      )
        found = w
    return found
  }
  /**
   * The frame a hit takes a stat at: its own snapshot of the stat's total, else its cast's, else
   * its impact. A buff on then is the one it takes, as it was when its owner applied it.
   */
  const statTime = (hit: SimHit, stat: InputPremodKey) =>
    isTakenLive(stat)
      ? hit.t
      : (hit.statSnapshots?.find(
          (s) =>
            (!s.characterKey || s.characterKey === hit.characterKey) &&
            s.path.join('.') === `total.${stat}`
        )?.t ??
        hit.snapshotT ??
        hit.t)
  /**
   * An owner's buffs at a snapshot's frame, once (Nahida's field ticks share one): as one string
   * (`key`) and that string's number among the distinct ones (`id`)
   */
  const captured = new Map<
    string,
    { states: NonNullable<SimSnapshot['states']>; key: string; id: number }
  >()
  const ids = new Map<string, number>()
  const capturedAt = (owner: CharacterKey, t: number, hit: SimHit) => {
    const at = `${owner}|${t}`
    let found = captured.get(at)
    if (!found) {
      const values = stateAt(
        { ...hit, characterKey: owner, t, states: undefined },
        -1
      )
      const key = values.join('|')
      let id = ids.get(key)
      if (id === undefined) ids.set(key, (id = ids.size))
      found = {
        states: refs.map((ref, i) => ({ ...ref, value: values[i] })),
        key,
        id,
      }
      captured.set(at, found)
    }
    return found
  }
  /**
   * The owners' snapshots a hit takes for the snapshotting buffs on it, for each member it counts
   * for (a reaction's contributors); a buff the hit sets itself is its own. One taken in the very
   * buffs the hit has (`states`, at its impact), with the same member on the field, changes nothing
   * and is left out. `key`: what they take, whenever their buffs were applied (hits group by it).
   */
  return (hit: SimHit, states: readonly string[]) => {
    const snapshots: NonNullable<SimHit['statSnapshots']> = []
    const taken: string[] = []
    if (!snapshotting.length) return { snapshots, key: '' }
    let current: string | undefined
    const own = new Set(hit.states?.map(keyOf))
    const members = hit.contributors?.length
      ? [...new Set(hit.contributors)].slice(0, 4)
      : [hit.characterKey]
    for (const { key, windows: list, stats } of snapshotting) {
      if (own.has(key)) continue
      for (const recipient of members)
        for (const stat of stats) {
          const t = statTime(hit, stat)
          const w = latestOn(list, recipient, t)
          if (!w || w.owner === 'team') continue
          for (const amount of w.snapshot!) {
            if (
              amount.stat !== stat ||
              (amount.recipients && !amount.recipients.includes(recipient)) ||
              (amount.activeOnly && recipient !== hit.onField)
            )
              continue
            const then = capturedAt(w.owner, w.snapshotT!, hit)
            if (
              t === hit.t &&
              recipient === hit.characterKey &&
              w.snapshotOnField === hit.onField &&
              then.key === (current ??= states.join('|'))
            )
              continue
            snapshots.push({
              characterKey: w.owner,
              recipient,
              stat,
              path: amount.path,
              t: w.snapshotT!,
              onField: w.snapshotOnField!,
              states: then.states,
              buff: { owner: w.owner, path: w.path },
              ...(amount.level && { level: amount.level }),
            })
            taken.push(
              [
                w.owner,
                recipient,
                stat,
                amount.path.join('.'),
                amount.level ?? '',
                w.snapshotOnField,
                then.id,
              ].join('|')
            )
          }
        }
    }
    return { snapshots, key: taken.join(';') }
  }
}
