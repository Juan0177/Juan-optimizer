import {
  FIGHT_LIMIT,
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

/** Chimeric Shellspinner: Immutable Chitin's stage (its boss id) */
export const SHELLSPINNER_BOSS = 1014061

/**
 * The Chimeric Shellspinner's Fearless/Dire values: the game files' Chimera_Starlutra ChargeBar,
 * Stage and WhirlAtk abilities, their LeyLineChallenge branch
 */
export const SHELLSPINNER = {
  /** Rage per damaging hit: Cryo Stellar Glimmer DMG, other Cryo DMG, anything else */
  rage: { cryoStellar: 10, cryo: 3, other: 1 },
  /** Its first fill (80) ends its turtling up; the second (240 more) sets off its spin */
  first: 80,
  second: 240,
  /** Its spin: ~12 s (an estimate: not in the files), Radiance checked from 28.5% to 82% of it */
  spin: 12,
  checkFrom: 0.285,
  checkTo: 0.82,
  /** Interrupted by Radiance: 5% of its Max HP as backlash, and enraged at once */
  backlash: 0.05,
  /** Its Enraged State: 30 s (its Rage drains 1/s), then turtled up again with none */
  enraged: 30,
} as const

/**
 * Chimeric Shellspinner: Immutable Chitin (`SHELLSPINNER`): turtled up at 130% RES until its Rage
 * fills once (80), then at 80% until it fills again (240 more); none gained while it spins or is
 * enraged. Then it spins, enraged once the spin ends; Radiance: Stellar Glimmer on it mid-spin
 * interrupts it for 5% of its HP. Enraged for 30 s (10% RES, Cryo −30%), then turtled up again.
 */
export function shellspinner(
  boss: StygianBoss,
  hp: number,
  team: FightTeam,
  settings: FightSettings = {}
): FightEstimate {
  const S = SHELLSPINNER
  const notes: FightNote[] = ['transitionsEstimated']
  const radiance = radianceOf(team, notes)
  const run = hpRun(hp, team, settings)
  if (run.opening) notes.push('opening')
  const hits = team.hitRates ?? { cryoStellar: 0, cryo: 0, other: 0 }
  const rage =
    hits.cryoStellar * S.rage.cryoStellar +
    hits.cryo * S.rage.cryo +
    hits.other * S.rage.other
  const full = S.first + S.second
  // its Rage on the segments since `first`: `from` at `start`, changing at `rate` per second
  const meter = (first: number, start: number, from: number, rate: number) => {
    for (const s of run.segments.slice(first)) {
      s.meterStart = Math.max(
        0,
        Math.min(full, from + rate * (s.start - start))
      )
      s.meterEnd = Math.max(0, Math.min(full, from + rate * (s.end - start)))
    }
  }
  const climb = (
    state: 'turtled' | 'enragedOnce',
    from: number,
    to: number
  ) => {
    const start = run.t
    const first = run.segments.length
    const until = rage > 0 ? start + (to - from) / rage : FIGHT_LIMIT
    const done = run.to(state, phaseRes(boss, state)!, until, to)
    meter(first, start, from, rage)
    return done
  }
  let spins = 0
  let interrupted = 0
  let backlash = 0
  while (run.left > 0 && run.t < FIGHT_LIMIT) {
    if (climb('turtled', 0, S.first)) break
    if (climb('enragedOnce', S.first, full)) break
    if (run.t >= FIGHT_LIMIT - 1e-9) break
    spins++
    const start = run.t
    const at = radiance.firstIn(
      start + S.checkFrom * S.spin,
      start + S.checkTo * S.spin
    )
    const first = run.segments.length
    const done = run.to(
      'spinning',
      phaseRes(boss, 'enragedOnce')!,
      at ?? start + S.spin,
      full
    )
    meter(first, start, full, 0)
    if (done) break
    if (at !== undefined) {
      interrupted++
      backlash += run.take('backlash', S.backlash * hp)
      if (run.left <= 0) break
    }
    const enraged = run.t
    const next = run.segments.length
    const over = run.to(
      'enraged',
      phaseRes(boss, 'enraged')!,
      enraged + S.enraged,
      0
    )
    meter(next, enraged, full, -full / S.enraged)
    if (over) break
  }
  return {
    seconds: run.seconds(),
    parts: [
      { key: 'spins', count: spins, interrupted, hp: backlash / hp, rage },
      ...phaseParts(run.segments, ['turtled', 'enragedOnce', 'enraged']),
    ],
    timeline: {
      segments: run.segments,
      events: run.events,
      meter: { key: 'rage', max: full },
    },
    notes,
    modelled: true,
  }
}
