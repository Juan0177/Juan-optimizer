import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationAction } from '../parse'
import { FPS, type SimContext } from '../types'
import type { GearState } from './gearState'

/** Frames into a dash at which it has reached a shard beside the enemy */
const REACH = 18
/** The longest a member stays for a shard about to land (KQM's sims wait as long) */
const STAY = 45
/** An Archaic Petra window with this much left is not worth another dash */
const FRESH = 360

const pickableAt = (g: GearState, from: number, to: number) => {
  const there = g.shards.filter((s) => s.pickable <= to && from < s.expiry)
  return there.length
    ? Math.max(from, Math.min(...there.map((s) => s.pickable)))
    : undefined
}

/** A dash picks up a shard there as it starts, and for Archaic Petra's wearer one it reaches */
export function dashForShard(g: GearState, ctx: SimContext, who: CharacterKey) {
  if (g.takeOne(ctx, who) || !g.petra.includes(who)) return
  ctx.at(REACH, (c) => g.pickUp(c, who))
}

const DASH: RotationAction = { kind: 'dash', text: 'D' }
/** Whether an action is the dash to a shard that `fetchShard` adds */
export const isShardDash = (action: RotationAction) => action === DASH

/**
 * What Archaic Petra's wearer does before it leaves the field: a dash to a shard, after a wait for
 * one about to land (nothing: none there, or its last one still fresh). A set only tried (KQM's
 * candidates) opens its window then, without the dash: the play stays as it is without the set.
 */
export function fetchShard(
  g: GearState,
  ctx: SimContext,
  who: CharacterKey
): RotationAction[] {
  if (!g.autoShards || !g.petra.includes(who)) return []
  const t = ctx.now
  if ((g.petraUntil.get(who) ?? 0) - t >= FRESH) return []
  const at = pickableAt(g, t + REACH, t + REACH + STAY)
  if (at === undefined) return []
  if (g.wears(who, 'ArchaicPetra')) {
    const wait = at - t - REACH
    return wait > 0
      ? [{ kind: 'wait', count: wait / FPS, text: `W${wait}f` }, DASH]
      : [DASH]
  }
  const shard = g.shards.find((s) => s.pickable <= at && at < s.expiry)
  if (shard) g.petraProc(ctx, who, shard.element, at - t)
  return []
}
