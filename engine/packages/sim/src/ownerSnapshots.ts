import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { InputPremodKey } from '@genshin-optimizer/gi/wr-types'
import { refKey, windowKey } from './buffWindows'
import { isTakenLive } from './liveSnapshots'
import type { SimBuffWindow, SimHit, SimSnapshot } from './types'

/** Whether a snapshot's path is a stat's total */
export const isTotalOf = (path: readonly string[], stat: string) =>
  path.length === 2 && path[0] === 'total' && path[1] === stat

/**
 * The owners' snapshots hits take for the buffs whose amounts snapshot their owner's stats when
 * applied (`SimBuffWindow.snapshot`), read with a simulation's buff states (`buffStates`)
 */
export function ownerSnapshots({
  windows,
  stateAt,
  statesOf,
  numberOf,
  endAt,
}: {
  windows: readonly SimBuffWindow[]
  /** Every buff's state at a member's frame: one list for the same ones */
  stateAt: (member: CharacterKey, t: number) => readonly string[]
  /** Such a list as states */
  statesOf: (values: readonly string[]) => NonNullable<SimSnapshot['states']>
  /** Such a list's number */
  numberOf: (values: readonly string[]) => number
  /** A window's end for a member (its hitlag counted) */
  endAt: (window: SimBuffWindow, member: CharacterKey) => number
}) {
  const byBuff = new Map<string, SimBuffWindow[]>()
  for (const w of windows)
    if (w.value && w.snapshot?.length && w.snapshotT !== undefined) {
      const key = windowKey(w)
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
            isTotalOf(s.path, stat)
        )?.t ??
        hit.snapshotT ??
        hit.t)
  /**
   * The owners' snapshots a hit takes for the snapshotting buffs on it, for each member it counts
   * for (a reaction's contributors); a buff the hit sets itself is its own. One taken in the very
   * buffs the hit has (`values`, at its impact), with the same member on the field, changes nothing
   * and is left out. `key`: what they take, whenever their buffs were applied (hits group by it).
   */
  return (hit: SimHit, values: readonly string[]) => {
    const snapshots: NonNullable<SimHit['statSnapshots']> = []
    const taken: string[] = []
    if (!snapshotting.length) return { snapshots, key: '' }
    const own = new Set(hit.states?.map(refKey))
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
            const then = stateAt(w.owner, w.snapshotT!)
            if (
              t === hit.t &&
              recipient === hit.characterKey &&
              w.snapshotOnField === hit.onField &&
              then === values
            )
              continue
            snapshots.push({
              characterKey: w.owner,
              recipient,
              stat,
              path: amount.path,
              t: w.snapshotT!,
              onField: w.snapshotOnField!,
              states: statesOf(then),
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
                numberOf(then),
              ].join('|')
            )
          }
        }
    }
    return { snapshots, key: taken.join(';') }
  }
}
