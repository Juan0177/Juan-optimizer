import { cycleCovered, cycleShare } from '../cycles'
import { FIGHT_LIMIT, hpRun, phaseParts, phaseRes } from '../fightModel'
import type {
  FightEstimate,
  FightNote,
  FightSettings,
  FightTeam,
} from '../fightTypes'
import type { StygianBoss } from '../stygianBosses'

/** Secret Source Automaton: Configuration Device - Lysis Shears' stage (its boss id) */
export const LYSIS_BOSS = 1010063

/**
 * Lysis Shears' Fearless/Dire values (the game files' DragonClaw ShieldManager_LeyLineChallenge;
 * stygian.moe and the wiki agree)
 */
export const LYSIS = {
  /** Adaptive Countermeasures fill at 200: +2 a second, +5 as a member enters Nightsoul's Blessing, +3 a second while one is in it (off the field too) */
  max: 200,
  passive: 2,
  enter: 5,
  kept: 3,
  /** Till then a shield of 200% of its Max HP at 110% RES, its HP untouched */
  shield: 2,
  /** Filled: the shield breaks, 50% of what it took (its Max HP at most) off its HP, its RES at 10% */
  backlash: 0.5,
  absorbedCap: 1,
  /** Its cannon charges: the 2 mechanisms climbed to and broken (estimates) */
  mechanisms: 13,
  /** Both broken: 15% of its Max HP off, 15 s paralyzed (−30% RES) */
  hpLoss: 0.15,
  stun: 15,
} as const

/**
 * Secret Source Automaton: Configuration Device - Lysis Shears (`LYSIS`): a shield of twice its Max
 * HP and 110% RES until its Adaptive Countermeasures fill (on their own in 100 s; sooner with
 * Nightsoul's Blessing). Filled: the shield breaks, 50% of what it took off its HP (50% at most),
 * its RES 10%; its cannon's mechanisms broken: 15% off and 15 s paralyzed (−30%); then 10% RES.
 */
export function lysis(
  boss: StygianBoss,
  hp: number,
  team: FightTeam,
  settings: FightSettings = {}
): FightEstimate {
  const Y = LYSIS
  const shielded = phaseRes(boss, 'shielded')!
  const recovered = phaseRes(boss, 'recovered')!
  const stunned = phaseRes(boss, 'stunned')!
  const notes: FightNote[] = ['mechanismsEstimated']
  const run = hpRun(hp, team, settings)
  if (run.opening) notes.push('opening')
  const cycle = team.cycle
  const blessed = cycle?.anyNightsoul
  if (!cycle) notes.push('noNightsoul')
  // its progress, second by second (entries as they come): when it fills
  let progress = 0
  let fillAt: number | undefined
  const entryTimes: number[] = []
  if (cycle)
    for (let base = 0; base < FIGHT_LIMIT; base += cycle.seconds)
      for (const at of cycle.nightsoulEntries ?? [])
        if (base + at < FIGHT_LIMIT) entryTimes.push(base + at)
  entryTimes.sort((a, b) => a - b)
  let e = 0
  for (let tick = 1; tick <= FIGHT_LIMIT && fillAt === undefined; tick++) {
    while (e < entryTimes.length && entryTimes[e] <= tick) {
      progress += Y.enter
      if (progress >= Y.max) {
        fillAt = entryTimes[e]
        break
      }
      e++
    }
    if (fillAt !== undefined) break
    const kept =
      cycle && blessed
        ? cycleCovered(blessed, cycle.seconds, tick - 1, tick)
        : 0
    progress += Y.passive + Y.kept * kept
    if (progress >= Y.max) fillAt = tick
  }
  const meterAt = fillAt ?? FIGHT_LIMIT
  const took = run.hold(
    'shielded',
    shielded,
    meterAt,
    [0, Math.min(Y.max, progress)],
    {
      backlashRatio: Y.backlash,
      backlashCap: Y.backlash * Y.absorbedCap,
    }
  )
  let backlash = 0
  let lost = 0
  if (fillAt !== undefined && run.t < FIGHT_LIMIT) {
    backlash = run.take(
      'backlash',
      Y.backlash * Math.min(took, Y.absorbedCap * hp)
    )
    if (
      run.left > 0 &&
      !run.to('cannon', recovered, run.t + Y.mechanisms) &&
      run.t < FIGHT_LIMIT
    ) {
      lost = run.take('hpLoss', Y.hpLoss * hp)
      if (run.left > 0 && !run.to('stunned', stunned, run.t + Y.stun))
        run.to('recovered', recovered, FIGHT_LIMIT)
    }
  }
  return {
    seconds: run.seconds(),
    parts: [
      {
        key: 'countermeasures',
        seconds: fillAt,
        nightsoul: cycle && blessed ? cycleShare(blessed, cycle.seconds) : 0,
      },
      ...(fillAt !== undefined
        ? [
            {
              key: 'wardBacklash' as const,
              count: 1,
              hp: backlash / hp,
              ratio: Y.backlash,
              cap: Y.backlash * Y.absorbedCap,
            },
          ]
        : []),
      ...(lost ? [{ key: 'cannon' as const, hp: lost / hp }] : []),
      ...phaseParts(run.segments, ['recovered', 'stunned']),
    ],
    timeline: {
      segments: run.segments,
      events: run.events,
      meter: { key: 'progress', max: Y.max },
    },
    notes,
    modelled: true,
  }
}
