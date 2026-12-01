import {
  FIGHT_LIMIT,
  gaugeFor,
  hpRun,
  phaseParts,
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

/** Guardian Blade of Drifting Snow: Endless Reverberation's stage (its boss id) */
export const DRIFTING_SNOW_BOSS = 1012063

/**
 * The Guardian Blade's Fearless/Dire values (the game files' Snegurochka_Contessa_02 IceShield
 * LeyLineChallenge ability; stygian.moe and the wiki agree)
 */
export const DRIFTING_SNOW = {
  /** Its first Ice Coffin at 81% HP (its HP held at 80% till then) */
  trigger: 0.81,
  /** Its blink to the centre and its cast, out of reach (estimate) */
  entry: 2,
  /** The coffin holds 20 s: a 1050 durability Frozen ward (42U), its HP untouched */
  window: 20,
  ward: 1050,
  /** Ward units off per unit applied: Pyro 2 (Melt), Electro 1, Anemo and Geo 0.5; DMG none */
  wear: { pyro: 2, electro: 1, anemo: 0.5, geo: 0.5 },
  /** Radiance on it: the ward becomes a shield of 15% of its Max HP (× the ward left), all DMG */
  shield: 0.15,
  /** Broken: 10% of its Max HP off, a shield's 60% of what it took more (10% at most), 10 s weak */
  backlash: 0.1,
  shieldBacklash: 0.6,
  shieldCap: 0.1,
  weak: 10,
  /** Not broken: its exit (estimate), then 10% of its Max HP back */
  exit: 1.5,
  heal: 0.1,
  /** Its second (and last) coffin 25 s after the weakness ends or the heal */
  gap: 25,
  coffins: 2,
} as const

/**
 * Guardian Blade of Drifting Snow: Endless Reverberation (`DRIFTING_SNOW`): at 81% HP it encases
 * itself in an Ice Coffin, a Frozen ward the team's Pyro, Electro, Anemo and Geo wear down (its DMG
 * does nothing); with Radiance: Stellar Glimmer on it, a shield of 15% of its Max HP instead.
 * Broken within 20 s: 10% of its Max HP off (and 60% of what the shield took), 10 s at −40% RES;
 * not broken: 10% back. Its second coffin 25 s later; then none.
 */
export function driftingSnow(
  boss: StygianBoss,
  hp: number,
  team: FightTeam,
  settings: FightSettings = {}
): FightEstimate {
  const D = DRIFTING_SNOW
  const regular = phaseRes(boss, 'regular')!
  const weak = phaseRes(boss, 'stunned')!
  const notes: FightNote[] = ['transitionsEstimated']
  const gauge = gaugeFor(team, notes)
  const radiance = radianceOf(team, notes)
  const run = hpRun(hp, team, settings)
  if (run.opening) notes.push('opening')
  // ward durability the team takes off per second
  const wear =
    25 *
    ((gauge.pyro ?? 0) * D.wear.pyro +
      (gauge.electro ?? 0) * D.wear.electro +
      (gauge.anemo ?? 0) * D.wear.anemo +
      (gauge.geo ?? 0) * D.wear.geo)
  let coffins = 0
  let broken = 0
  let shields = 0
  let held = 0
  let breakHp = 0
  let heals = 0
  let healed = 0
  // until 81% (its HP held at 80% till then: what goes past it is lost)
  run.to('regular', regular, FIGHT_LIMIT, 0, {}, D.trigger * hp)
  while (run.left > 0 && run.t < FIGHT_LIMIT && coffins < D.coffins) {
    coffins++
    run.to('leap', null, run.t + D.entry)
    if (run.t >= FIGHT_LIMIT) break
    const start = run.t
    const end = start + D.window
    const breaksAt = wear > 0 ? start + D.ward / wear : Number.POSITIVE_INFINITY
    const radianceAt = radiance.firstIn(start, Math.min(end, breaksAt))
    let done = false
    if (radianceAt !== undefined) {
      // the ward until Radiance, then the shield of what is left
      const wardLeft = Math.max(0, D.ward - wear * (radianceAt - start))
      run.hold('warded', null, radianceAt, [D.ward, wardLeft])
      const shield = D.shield * hp * (wardLeft / D.ward)
      shields++
      const shieldDps = run.dps(regular)
      const lasts =
        shieldDps > 0 ? shield / shieldDps : Number.POSITIVE_INFINITY
      const shieldEnd = Math.min(end, radianceAt + lasts)
      const took = run.hold('barrier', regular, shieldEnd, [wardLeft, 0], {
        backlashRatio: D.shieldBacklash,
        backlashCap: D.backlash + D.shieldCap,
        backlashBefore: D.backlash * hp,
      })
      if (took >= shield - 1e-6 && shieldEnd < end - 1e-9) {
        done = true
        breakHp += run.take(
          'backlash',
          D.backlash * hp + Math.min(D.shieldBacklash * took, D.shieldCap * hp)
        )
      }
    } else if (breaksAt <= end + 1e-9) {
      run.hold('warded', null, breaksAt, [D.ward, 0])
      done = true
      breakHp += run.take('backlash', D.backlash * hp)
    } else {
      run.hold('warded', null, end, [
        D.ward,
        Math.max(0, D.ward - wear * D.window),
      ])
    }
    held += run.t - start
    if (run.left <= 0 || run.t >= FIGHT_LIMIT) break
    if (done) {
      broken++
      if (run.to('stunned', weak, run.t + D.weak)) break
    } else {
      run.to('leap', null, run.t + D.exit)
      heals++
      healed += run.heal('heal', D.heal * hp)
    }
    if (coffins >= D.coffins) break
    if (run.to('regular', regular, run.t + D.gap)) break
  }
  if (run.left > 0) run.to('regular', regular, FIGHT_LIMIT)
  return {
    seconds: run.seconds(),
    parts: [
      {
        key: 'coffins',
        count: coffins,
        broken,
        shields,
        seconds: coffins ? held / coffins : 0,
      },
      ...(broken
        ? [{ key: 'coffinBreak' as const, count: broken, hp: breakHp / hp }]
        : []),
      ...(heals
        ? [{ key: 'coffinHeal' as const, count: heals, hp: healed / hp }]
        : []),
      ...phaseParts(run.segments, ['regular', 'stunned']),
    ],
    timeline: {
      segments: run.segments,
      events: run.events,
      meter: { key: 'wardGauge', max: D.ward },
    },
    notes,
    modelled: true,
  }
}
