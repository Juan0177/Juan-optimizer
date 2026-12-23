import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimContext } from '../types'
import type { GearState } from './gearState'

/**
 * Nighttime Whispers in the Echoing Woods (game files: Relic_CrystalShieldToRockDamageUp): its Geo
 * DMG for 10 s after the wearer's Skill is larger while the wearer is on the field under a
 * Crystallize shield or near a Moondrift, and until 1 s after that ends
 */
export const NIGHTTIME_WHISPERS = 'NighttimeWhispersInTheEchoingWoods'
/** A Crystallize shield (kqmsim crystallize/shard.go) */
const SHIELD = 906
/** Moondrifts are looked for this often */
const LOOK = 120
const LINGER = 60

/** A wearer (or a build that may get the set) */
export interface NighttimeWearer {
  /** What covers it while it is on the field: Moondrifts near, shards it would pick up */
  cover: { start: number; end: number }[]
  /** Its bonus lasts until this frame of its clock */
  until: number
  /** The current run of looks for Moondrifts */
  run: number
}

const look = (
  g: GearState,
  ctx: SimContext,
  k: CharacterKey,
  w: NighttimeWearer,
  run: number
) => {
  if (w.run !== run || g.live.active !== k || ctx.characterFrame(k) >= w.until)
    return
  if (ctx.moondrifts > 0) w.cover.push({ start: ctx.now, end: ctx.now + LOOK })
  ctx.atCharacter(k, LOOK, (c) => look(g, c, k, w, run))
}

/** The wearer uses its Skill, or takes the field while the bonus is up */
export function nighttimeLook(
  g: GearState,
  ctx: SimContext,
  k: CharacterKey,
  skill = false
) {
  const w = g.nighttime.get(k)
  if (!w) return
  if (skill) {
    w.until = ctx.characterFrame(k) + 600
    ctx.buff(k, [NIGHTTIME_WHISPERS, 'afterSkill'], 'on', 0, 600, {
      hitlag: 'recipient',
    })
  }
  look(g, ctx, k, w, ++w.run)
}

/**
 * On the field with a shard to pick up and no Crystallize shield, the wearer counts as under one.
 * Only its own window: the shard and its shield stay as they are without the set
 */
export function nighttimeShard(g: GearState, k: CharacterKey, t: number) {
  const w = g.nighttime.get(k)
  if (
    w &&
    g.shards.some((x) => x.pickable <= t && t < x.expiry) &&
    ![...g.shields.filter((s) => s.kind === 'crystallize'), ...w.cover].some(
      (s) => s.start <= t && t < s.end
    )
  )
    w.cover.push({ start: t, end: t + SHIELD })
}

/** The run ends at `t` */
export function nighttimeEnd(g: GearState, t: number) {
  for (const [k, w] of g.nighttime) {
    const spans = g.protectedSpans(k, t, [
      ...g.shields.filter((s) => s.kind === 'crystallize'),
      ...w.cover,
    ])
    spans.forEach(([from, to], i) => {
      const next = spans[i + 1]?.[0] ?? Number.POSITIVE_INFINITY
      g.window(
        k,
        [NIGHTTIME_WHISPERS, 'crystallize'],
        'on',
        from,
        Math.min(to + LINGER, next)
      )
    })
  }
  g.nighttime.clear()
}
