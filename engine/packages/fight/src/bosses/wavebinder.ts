import {
  COURAGE,
  courageDrain,
  dpsAt,
  FIGHT_LIMIT,
  phaseRes,
} from '../fightModel'
import type {
  FightEstimate,
  FightEvent,
  FightNote,
  FightSegment,
  FightTeam,
} from '../fightTypes'
import type { StygianBoss } from '../stygianBosses'

/**
 * Wavebinder: Stormfang (stygian.moe's mechanical guide and the game files): ~10 s in, and every
 * 20 s while it is not in its Valiant Assault, it drinks for 3 s:
 * 600 Courage, or 540 under Radiance: Stellar Glimmer (a Stellar Glimmer team: its next drink
 * fills it). Outside its drinks, the team's Electro hits lower its Courage. At 600: Valiant Assault,
 * a shield of its Max HP at Valiant RES (+20% Electro, +60% the rest), Courage draining 15/s and 8
 * times the hits'. Leaving it, it takes 60% of what its shield took and 150% of the Stellar Glimmer
 * DMG in it, at most 15% of its Max HP; its next drink 20 s later (23 s after one left within 18 s
 * without Radiance).
 */
export function wavebinder(
  boss: StygianBoss,
  hp: number,
  team: FightTeam
): FightEstimate {
  const regular = dpsAt(team, phaseRes(boss, 'regular')!)
  const valiant = dpsAt(team, phaseRes(boss, 'shielded')!)
  const hits = team.electroHits
  // (its backlash: 60% of what its shield took, 150% of the Stellar Glimmer DMG in it)
  const stellarShare = team.stellarShare ?? 0
  const backlashRatio = 0.6 + 0.9 * stellarShare
  // a Stellar Glimmer team keeps Radiance on it as it drinks: 540 Courage a drink
  const radiance = stellarShare > 0
  const gain = radiance ? COURAGE.stellarDrink : COURAGE.drink
  const outside = courageDrain(hits)
  const courage = COURAGE.valiant * outside
  const drain = COURAGE.decay + courage
  const notes: FightNote[] = ['electroStun']
  if (radiance) notes.push('sip')
  if (!hits) notes.push('noRotation')
  else if (hits.estimated) notes.push('electroEstimated')
  const segments: FightSegment[] = []
  const events: FightEvent[] = []
  let t = 0
  let left = hp
  let meter = 0
  let nextDrink = 10
  let valiants = 0
  let valiantTime = 0
  let regularTime = 0
  let backlash = 0
  let radianceDrinks = 0
  // at its regular RES until `until`, its Courage moving at `rate` (kept within 0–600: a stretch
  // ends where it stops): whether it falls in it
  const atRegular = (
    state: 'regular' | 'drinking',
    until: number,
    rate: number
  ) => {
    while (t < until - 1e-9) {
      const moving =
        (rate < 0 && meter > 0) || (rate > 0 && meter < COURAGE.max)
      const stopAt = !moving
        ? Number.POSITIVE_INFINITY
        : t + (rate < 0 ? meter / -rate : (COURAGE.max - meter) / rate)
      const end = Math.min(until, stopAt)
      const r = moving ? rate : 0
      const span = end - t
      const hpStart = left / hp
      if (regular > 0 && regular * span >= left) {
        const dt = left / regular
        segments.push({
          start: t,
          end: t + dt,
          state,
          hpStart,
          hpEnd: 0,
          dps: regular,
          meterStart: meter,
          meterEnd: meter + r * dt,
        })
        t += dt
        regularTime += dt
        meter += r * dt
        left = 0
        return true
      }
      left -= regular * span
      segments.push({
        start: t,
        end,
        state,
        hpStart,
        hpEnd: left / hp,
        dps: regular,
        meterStart: meter,
        meterEnd: meter + r * span,
      })
      regularTime += span
      meter = Math.min(COURAGE.max, Math.max(0, meter + r * span))
      t = end
    }
    return false
  }
  while (left > 0 && t < FIGHT_LIMIT) {
    // until it drinks: its regular RES, its Courage worn down by the team's Electro hits
    if (atRegular('regular', Math.min(nextDrink, FIGHT_LIMIT), -outside)) break
    if (t >= FIGHT_LIMIT) break
    // its drink (3 s, its regular RES; Electro hits do not lower it then): full, its Valiant
    // Assault begins at once
    const drinkStart = t
    const rate = gain / 3
    const fillAt =
      meter + gain >= COURAGE.max - 1e-9
        ? t + (COURAGE.max - meter) / rate
        : Number.POSITIVE_INFINITY
    if (
      atRegular('drinking', Math.min(drinkStart + 3, fillAt, FIGHT_LIMIT), rate)
    )
      break
    if (t >= FIGHT_LIMIT) break
    if (meter < COURAGE.max - 1e-6) {
      // (Radiance cut its drink short: the next one, 20 s after this one began)
      radianceDrinks++
      nextDrink = drinkStart + 20
      continue
    }
    // Valiant Assault: until its Courage is drained, or its shield (its Max HP) is broken
    const length = Math.min(
      COURAGE.max / drain,
      valiant > 0 ? hp / valiant : Number.POSITIVE_INFINITY
    )
    const end = Math.min(t + length, FIGHT_LIMIT)
    segments.push({
      start: t,
      end,
      state: 'shielded',
      hpStart: left / hp,
      hpEnd: left / hp,
      dps: valiant,
      meterStart: COURAGE.max,
      meterEnd: Math.max(0, COURAGE.max - drain * (end - t)),
      backlashRatio,
    })
    t += length
    valiants++
    valiantTime += length
    meter = 0
    const taken = Math.min(backlashRatio * valiant * length, 0.15 * hp, left)
    backlash += taken
    left -= taken
    if (t <= FIGHT_LIMIT) events.push({ t, kind: 'backlash', hp: taken / hp })
    nextDrink = t + (length < 18 && !radiance ? 23 : 20)
  }
  const seconds = left <= 0 && t <= FIGHT_LIMIT ? t : undefined
  return {
    seconds,
    parts: [
      { key: 'phase', phase: 'regular', seconds: regularTime },
      ...(radianceDrinks
        ? [{ key: 'radianceDrinks' as const, count: radianceDrinks }]
        : []),
      ...(valiants
        ? [
            {
              key: 'valiant' as const,
              count: valiants,
              seconds: valiantTime / valiants,
              ...(hits
                ? {
                    courage,
                    ...(hits.stellar ? { stellar: hits.stellar } : {}),
                  }
                : {}),
            },
            { key: 'backlash' as const, count: valiants, hp: backlash / hp },
          ]
        : []),
    ],
    timeline: {
      segments,
      events,
      meter: { key: 'courage', max: COURAGE.max },
    },
    notes,
    modelled: true,
  }
}
