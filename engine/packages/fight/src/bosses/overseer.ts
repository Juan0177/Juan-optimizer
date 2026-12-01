import { cycleCovered } from '../cycles'
import { FIGHT_LIMIT, hpRun, phaseRes } from '../fightModel'
import type {
  FightCycle,
  FightEstimate,
  FightNote,
  FightSettings,
  FightTeam,
} from '../fightTypes'
import type { StygianBoss, StygianPhaseKey } from '../stygianBosses'

/** The team's Cryo DMG instances in [from, to) of the fight: [seconds, instances], in order */
function cryoHitsIn(team: FightTeam, from: number, to: number) {
  const out: [number, number][] = []
  const cycle = team.cycle
  if (cycle && cycle.seconds > 0) {
    for (
      let base = Math.floor(from / cycle.seconds) * cycle.seconds;
      base < to;
      base += cycle.seconds
    )
      for (const [t, n] of cycle.cryoHits) {
        const at = base + t
        if (at >= from && at < to) out.push([at, n])
      }
    return out
  }
  const rate = team.cryoRate ?? 0
  if (rate > 0) for (let t = from; t < to; t += 1 / rate) out.push([t, 1])
  return out
}

/**
 * The moments the active member enters Nightsoul's Blessing in [from, to) of the fight (a window
 * carried over the rotation's end is no new entry)
 */
function blessingEntries(cycle: FightCycle, from: number, to: number) {
  const { seconds, nightsoul } = cycle
  const out: number[] = []
  if (!(seconds > 0)) return out
  const carried = nightsoul.some(([, b]) => b >= seconds - 1e-9)
  for (
    let base = Math.floor(from / seconds) * seconds;
    base < to;
    base += seconds
  )
    for (const [a] of nightsoul) {
      if (a <= 1e-9 && carried) continue
      const at = base + a
      if (at > from && at < to) out.push(at)
    }
  return out.sort((x, y) => x - y)
}

/** Secret Source Automaton: Overseer Device - Obliterator Panoply's stage (its boss id) */
export const OVERSEER_BOSS = 1001063

/**
 * The Overseer Device's Fearless/Dire values: the game files' DragonCollar abilities (their Abyss
 * version, the LeyLineChallenge_MonsterLevelHigh branch), with the wiki and stygian.moe
 */
export const OVERSEER = {
  /** A Sweeper Mode every 75 s (its StateChange cooldown), the first at once */
  cycle: 75,
  /** Its transform and blink to the arena's centre, out of its loop (estimate) */
  entry: 5,
  /** Its Sweeper Mode's countdown (55 s; 35 s elsewhere), from its transform's end (estimate) */
  sweeper: 55,
  start: 2.5,
  /** Flow Momentum: 32 at each Sweeper Mode, at most 135, +2 every 0.4 s in its loop */
  momentumStart: 32,
  momentumMax: 135,
  tick: 0.4,
  gain: 2,
  /** …−3 a Cryo DMG instance (−4 elsewhere); at 10 or less, stopped */
  perCryo: 3,
  stopAt: 10,
  /** Adaptive Countermeasures: +30 as the active member enters Nightsoul's Blessing, +10 a second kept */
  countermeasures: 180,
  enter: 30,
  perSecond: 10,
  /** Its switch to Forced Counterstrike: its Flow Momentum frozen, Cryo hits not counted (estimate) */
  switch: 2,
} as const

/**
 * Secret Source Automaton: Overseer Device - Obliterator Panoply (`OVERSEER`): a Sweeper Mode every
 * 75 s at 270% RES. In its loop, Flow Momentum rises 5/s and each Cryo DMG instance takes 3 off;
 * at 10 or less it stops (30% RES, Cryo −30%). The active member's Nightsoul's Blessing fills its
 * Adaptive Countermeasures (30 an entry, 10 a second; at 180, Forced Counterstrike: 110% RES until
 * the mode ends, stopped by Cryo the same way). Between modes its normal attacks: 80% RES, 10% if
 * it was stopped or in Forced Counterstrike in the mode before.
 */
export function overseer(
  boss: StygianBoss,
  hp: number,
  team: FightTeam,
  settings: FightSettings = {}
): FightEstimate {
  const O = OVERSEER
  const res = (key: StygianPhaseKey) => phaseRes(boss, key)!
  const R = {
    sweeper: res('enhanced'),
    stopped: res('lowEnergy'),
    counter: res('nightsoul'),
    normal: res('normalMode'),
    broken: res('regular'),
  }
  const run = hpRun(hp, team, settings)
  const notes: FightNote[] = ['transitionsEstimated']
  if (!team.cycle) notes.push(team.cryoRate ? 'cryoEstimated' : 'noRotation')
  if (run.opening) notes.push('opening')
  const cycle = team.cycle
  let modes = 0
  let loopTime = 0
  let stoppedTime = 0
  let counterTime = 0
  let normalTime = 0
  let brokenTime = 0
  let cryoCount = 0
  for (let c = 0; run.left > 0 && c < FIGHT_LIMIT; c += O.cycle) {
    modes++
    // its transform: out of its loop, at its Sweeper RES
    if (run.to('enhanced', R.sweeper, c + O.entry, O.momentumStart)) break
    const loopStart = c + O.entry
    const loopEnd = c + O.start + O.sweeper
    const hits = cryoHitsIn(team, loopStart, loopEnd)
    const entries = cycle ? blessingEntries(cycle, loopStart, loopEnd) : []
    let momentum: number = O.momentumStart
    let countermeasures = 0
    let counter = false
    let switchEnd = Number.NEGATIVE_INFINITY
    let broken = false
    let nextTick = loopStart + O.tick
    let h = 0
    let e = 0
    let t = loopStart
    while (t < loopEnd - 1e-9 && run.left > 0 && t < FIGHT_LIMIT) {
      const next = Math.min(
        nextTick,
        hits[h]?.[0] ?? Number.POSITIVE_INFINITY,
        entries[e] ?? Number.POSITIVE_INFINITY,
        loopEnd
      )
      const stopped = momentum <= O.stopAt
      if (stopped || counter) broken = true
      const state = stopped ? 'lowEnergy' : counter ? 'nightsoul' : 'enhanced'
      if (
        next > t &&
        run.to(
          state,
          stopped ? R.stopped : counter ? R.counter : R.sweeper,
          next,
          momentum
        )
      )
        break
      if (stopped) stoppedTime += next - t
      else if (counter) counterTime += next - t
      const detecting = next >= switchEnd
      if (cycle && !counter && detecting)
        countermeasures +=
          O.perSecond *
          cycleCovered(
            cycle.nightsoul,
            cycle.seconds,
            Math.max(t, switchEnd),
            next
          )
      t = next
      if (t >= nextTick - 1e-9) {
        if (detecting) momentum = Math.min(O.momentumMax, momentum + O.gain)
        nextTick += O.tick
      }
      while (h < hits.length && hits[h][0] <= t + 1e-9) {
        if (detecting) {
          momentum = Math.max(0, momentum - O.perCryo * hits[h][1])
          cryoCount += hits[h][1]
        }
        h++
      }
      while (e < entries.length && entries[e] <= t + 1e-9) {
        if (detecting && !counter) countermeasures += O.enter
        e++
      }
      if (!counter && countermeasures >= O.countermeasures - 1e-9) {
        counter = true
        switchEnd = t + O.switch
      }
    }
    loopTime += Math.max(0, Math.min(t, loopEnd) - loopStart)
    if (run.left <= 0 || run.t >= FIGHT_LIMIT) break
    // its normal attacks until the next Sweeper Mode
    const normalStart = run.t
    if (
      run.to(
        broken ? 'regular' : 'normalMode',
        broken ? R.broken : R.normal,
        c + O.cycle,
        0
      )
    ) {
      if (broken) brokenTime += run.t - normalStart
      else normalTime += run.t - normalStart
      break
    }
    if (broken) brokenTime += run.t - normalStart
    else normalTime += run.t - normalStart
  }
  return {
    seconds: run.seconds(),
    parts: [
      {
        key: 'sweeper',
        count: modes,
        seconds: loopTime,
        stopped: stoppedTime,
        counterstrike: counterTime,
        cryo: loopTime > 0 ? cryoCount / loopTime : 0,
      },
      ...(normalTime
        ? [
            {
              key: 'phase' as const,
              phase: 'normalMode' as const,
              seconds: normalTime,
            },
          ]
        : []),
      ...(brokenTime
        ? [
            {
              key: 'phase' as const,
              phase: 'regular' as const,
              seconds: brokenTime,
            },
          ]
        : []),
    ],
    timeline: {
      segments: run.segments,
      events: run.events,
      meter: { key: 'momentum', max: O.momentumMax },
    },
    notes,
    modelled: true,
  }
}
