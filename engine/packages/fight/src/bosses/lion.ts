import {
  FIGHT_LIMIT,
  gaugeFor,
  hpRun,
  phaseRes,
  radianceOf,
} from '../fightModel'
import type {
  FightEstimate,
  FightNote,
  FightSettings,
  FightTeam,
} from '../fightTypes'
import type { StygianBoss } from '../stygianBosses'

/** Chimeric Winged Lion: Power Overwhelming's stage (its boss id) */
export const LION_BOSS = 1011061

/**
 * The Winged Lion's Fearless/Dire values (the game files' Chimera_Manticore abilities, their
 * LeyLineChallenge_MonsterLevelHigh branch; stygian.moe and the wiki agree)
 */
export const LION = {
  /** Before its first ward: +200% RES (estimate; 5 s at most) */
  opening: 2.5,
  /** Its Electro Ward: 1000 durability (40U), its HP untouched */
  ward: 1000,
  /** Ward units off per unit applied: Cryo, Pyro, Dendro 1; Anemo, Geo 0.5; Hydro: Electro-Charged */
  wear: { cryo: 1, pyro: 1, dendro: 1, anemo: 0.5, geo: 0.5 },
  /** Hydro on it: an Electro-Charged tick a second, 10 durability each */
  charged: 10,
  /** Its shockwave 12.5 s in, then 30 s after the last; Radiance in its wind-up turns it on its ward */
  shockFirst: 12.5,
  shockEvery: 30,
  shockWindow: 4,
  shockDelay: 2.1,
  shockWear: 400,
  /** Broken: true DMG of 30% of what the ward took, 100% of its Stellar Glimmer DMG; 80% at most */
  backlash: 0.3,
  stellar: 0.7,
  cap: 0.8,
  /** Then 12 s paralyzed */
  paralysis: 12,
  /** Its flight and circling, then its vortex (estimates) */
  flight: 10,
  vortexStart: 1,
  /** The vortex: Radiance on it ends it 2.1 s later; Hydro/Pyro/Electro/Cryo hits on its orbs at 9.5 s */
  radianceDelay: 2.1,
  vortex: 9.5,
  /** Failed: 16 s paralyzed, then a new ward. Absorbed: a second flight and landing (estimate) */
  windParalysis: 16,
  regroup: 8,
} as const

/**
 * Chimeric Winged Lion: Power Overwhelming (`LION`): an Electro Ward (1000 durability) takes the
 * damage, worn down by the team's reactions (Cryo, Pyro and Dendro in full, Anemo and Geo half,
 * Hydro by Electro-Charged) and by its shockwave turned on it by Radiance (400). Broken: 30% of what
 * it took (100% of its Stellar Glimmer DMG) off its HP, at most 80%, then 12 s paralyzed (−60% RES,
 * Cryo and Anemo −120%), a flight, and its vortex: Radiance or Hydro/Pyro/Electro/Cryo hits on its
 * orbs make it fail, 16 s paralyzed; then its ward again.
 */
export function lion(
  boss: StygianBoss,
  hp: number,
  team: FightTeam,
  settings: FightSettings = {}
): FightEstimate {
  const L = LION
  const regular = phaseRes(boss, 'regular')!
  const stunned = phaseRes(boss, 'stunned')!
  const opening = phaseRes(boss, 'opening') ?? regular
  const notes: FightNote[] = ['flightEstimated']
  const gauge = gaugeFor(team, notes)
  const radiance = radianceOf(team, notes)
  const run = hpRun(hp, team, settings)
  if (run.opening) notes.push('opening')
  const wear =
    25 *
      ((gauge.cryo ?? 0) * L.wear.cryo +
        (gauge.pyro ?? 0) * L.wear.pyro +
        (gauge.dendro ?? 0) * L.wear.dendro +
        (gauge.anemo ?? 0) * L.wear.anemo +
        (gauge.geo ?? 0) * L.wear.geo) +
    ((gauge.hydro ?? 0) > 0 ? L.charged : 0)
  const ratio = L.backlash + L.stellar * (team.stellarShare ?? 0)
  const orbs = (['hydro', 'pyro', 'electro', 'cryo'] as const).some(
    (e) => (team.dps[e] ?? 0) > 0
  )
  let wards = 0
  let broken = 0
  let wardTime = 0
  let backfires = 0
  let backlash = 0
  let paralyses = 0
  let paralyzed = 0
  let vortices = 0
  let failed = 0
  let nextShock: number = L.shockFirst
  run.to('opening', opening, L.opening)
  while (run.left > 0 && run.t < FIGHT_LIMIT) {
    wards++
    const start = run.t
    let durability: number = L.ward
    let absorbed = 0
    let breaksAt: number | undefined
    // the ward, shockwave by shockwave
    while (run.t < FIGHT_LIMIT) {
      const shock = Math.max(nextShock, run.t)
      const seen = radiance.firstIn(shock, shock + L.shockWindow)
      const hitAt = seen !== undefined ? seen + L.shockDelay : undefined
      const nextEvent = hitAt ?? shock + L.shockWindow
      const wornAt =
        wear > 0 ? run.t + durability / wear : Number.POSITIVE_INFINITY
      const stop = Math.min(wornAt, nextEvent, FIGHT_LIMIT)
      const from = durability
      durability = Math.max(0, durability - wear * (stop - run.t))
      absorbed += run.hold('warded', regular, stop, [from, durability], {
        backlashRatio: ratio,
        backlashCap: L.cap,
        absorbedBefore: absorbed,
        backlashBefore: ratio * absorbed,
      })
      if (stop >= FIGHT_LIMIT - 1e-9) break
      if (wornAt <= nextEvent + 1e-9) {
        breaksAt = run.t
        break
      }
      nextShock = shock + L.shockEvery
      if (hitAt !== undefined) {
        backfires++
        durability = Math.max(0, durability - L.shockWear)
        if (durability <= 1e-9) {
          breaksAt = run.t
          break
        }
      }
    }
    wardTime += run.t - start
    if (breaksAt === undefined) break
    broken++
    backlash += run.take('backlash', Math.min(ratio * absorbed, L.cap * hp))
    if (run.left <= 0) break
    paralyses++
    const p0 = run.t
    if (run.to('stunned', stunned, run.t + L.paralysis)) {
      paralyzed += run.t - p0
      break
    }
    paralyzed += run.t - p0
    // its flight, then its vortex
    if (run.to('airborne', regular, run.t + L.flight)) break
    vortices++
    const vortexAt = run.t
    const seen = radiance.firstIn(vortexAt + L.vortexStart, vortexAt + L.vortex)
    const failAt =
      seen !== undefined
        ? Math.min(
            seen + L.radianceDelay,
            orbs ? vortexAt + L.vortex : Number.POSITIVE_INFINITY
          )
        : orbs
          ? vortexAt + L.vortex
          : undefined
    if (failAt !== undefined) {
      failed++
      if (run.to('airborne', regular, failAt)) break
      const w0 = run.t
      if (run.to('stunned', stunned, run.t + L.windParalysis)) {
        paralyses++
        paralyzed += run.t - w0
        break
      }
      paralyses++
      paralyzed += run.t - w0
    } else if (run.to('airborne', regular, vortexAt + L.vortex + L.regroup))
      break
    nextShock = Math.max(nextShock, run.t)
  }
  return {
    seconds: run.seconds(),
    parts: [
      {
        key: 'electroWards',
        count: wards,
        broken,
        seconds: wards ? wardTime / wards : 0,
        rate: wear,
        backfires,
      },
      ...(broken
        ? [
            {
              key: 'wardBacklash' as const,
              count: broken,
              hp: backlash / hp,
              ratio,
              cap: L.cap,
            },
          ]
        : []),
      ...(paralyses
        ? [{ key: 'paralysis' as const, count: paralyses, seconds: paralyzed }]
        : []),
      ...(vortices
        ? [{ key: 'vortex' as const, count: vortices, failed }]
        : []),
    ],
    timeline: {
      segments: run.segments,
      events: run.events,
      meter: { key: 'wardGauge', max: L.ward },
    },
    notes,
    modelled: true,
  }
}
