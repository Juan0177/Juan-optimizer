import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimContext } from '../types'
import type { GearState } from './gearState'
import { nighttimeLook, nighttimeShard } from './nighttimeWhispers'

/** The member on the field changes */
export function swapEffects(
  g: GearState,
  t: number,
  from: CharacterKey,
  to: CharacterKey,
  ctx?: SimContext
) {
  g.weapons.onSwap(t, from, to, ctx)
  // (Starsparks lost on the field up to the swap, and none off it for the incoming member:
  // both settled before it takes the field)
  g.settleSparks(from, t)
  g.settleSparks(to, t)
  g.live.active = to
  g.fieldLog.push([t, to])
  if (ctx && g.autoShards) {
    g.pickUp(ctx)
    nighttimeShard(g, to, t)
  }
  if (ctx) nighttimeLook(g, ctx, to)
  // Thrilling Tales of Dragon Slayers: the wielder's swap-out gives the incoming member
  // its ATK for 10 s. The 20 s cooldown runs on the holder's clock; it arms the next one as the
  // holder takes the field, or 1 s after its end while they stay on it (the game file's handler)
  const ttds = g.triedGear(from, 'ThrillingTalesOfDragonSlayers')
  if (ctx && g.triedGear(to, 'ThrillingTalesOfDragonSlayers'))
    g.rearm(`ttds.${to}`, ctx.characterFrame(to), 60)
  if (ctx && ttds && g.ready(`ttds.${from}`, ctx.characterFrame(from), 1261))
    ctx.buff(
      from,
      ['ThrillingTalesOfDragonSlayers', 'Heritage'],
      'on',
      0,
      600,
      {
        recipient: to,
        hitlag: 'recipient',
        ...(ttds === 'unheld' ? { offOnly: true } : {}),
      }
    )
  if (g.gleam.delete(from))
    ctx?.state(from, ['HereticsMoltenBlade', 'passive'], '')
  // The Widsith: taking the field plays one of its three songs at random for 10 s
  // (hitlag-extended), once per 30 s (gcsim): their average
  if (
    ctx &&
    g.holds(to, 'TheWidsith') &&
    // (its 30 s cooldown on the wielder's clock, as kqmsim widsith.go)
    g.ready(`widsith.${to}`, ctx.characterFrame(to), 1800)
  )
    ctx.buff(to, ['TheWidsith', 'Debut'], 'avg', 0, 600, {
      hitlag: 'recipient',
    })
  const vermillionState = g.vermillion.get(from)
  if (vermillionState) {
    // Close the live intervals on departure, including when no more damage is dealt.
    ctx?.state(from, ['VermillionHereafter', 'afterBurst'], '')
    ctx?.state(from, ['VermillionHereafter', 'stacks'], '')
    vermillionState.end = t
  }
  const outgoing = g.jadeStates.get(from)
  if (outgoing) {
    if (outgoing.onSince !== undefined && t >= outgoing.onSince + 600)
      g.closeJade(from, outgoing, outgoing.onSince + 600)
    outgoing.onSince = undefined
    outgoing.offSince = t
  }
  const incoming = g.jadeStates.get(to)
  if (incoming) {
    if (
      incoming.activeSince === undefined &&
      incoming.offSince !== undefined &&
      t >= incoming.offSince + 300
    )
      incoming.activeSince = incoming.offSince + 300
    incoming.offSince = undefined
    incoming.onSince = t
  }
  if (g.opens(from, 'GoldenTroupe')) g.offSince.set(from, t)
  if (g.opens(from, 'AubadeOfMorningstarAndMoon')) g.aubadeOff.set(from, t)
  const aubadeSince = g.aubadeOff.get(to)
  if (aubadeSince !== undefined) {
    g.window(
      to,
      ['AubadeOfMorningstarAndMoon', 'set4'],
      'on',
      aubadeSince,
      t + 180
    )
    g.aubadeOff.delete(to)
  }
  const since = g.offSince.get(to)
  if (since !== undefined) {
    // Golden Troupe's off-field bonus lasts until 2 s after taking the field
    g.window(to, ['GoldenTroupe', 'set4'], 'on', since, t + 120)
    g.offSince.delete(to)
  }
}

/** Whether `k` is protected by a shield at `t` */
export function shieldedAt(g: GearState, k: CharacterKey, t: number) {
  let field = g.fieldLog[0][1]
  for (const [from, member] of g.fieldLog) {
    if (from > t) break
    field = member
  }
  return g.shields.some(
    (s) =>
      s.start <= t && t < s.end && (s.target ? s.target === k : field === k)
  )
}

/** Crystallize shards picked up `arrive` frames from now */
export function takeShards(
  g: GearState,
  ctx: SimContext,
  who: CharacterKey,
  arrive: number
) {
  const at = ctx.now + arrive
  const taken = g.shards.filter(
    (x) => x.pickable - 31 <= ctx.now && x.pickable <= at && at < x.expiry
  )
  for (const shard of taken) {
    g.shards.splice(g.shards.indexOf(shard), 1)
    ctx.at(arrive, (c) => g.collect(c, who, shard))
  }
  return taken.length
}
