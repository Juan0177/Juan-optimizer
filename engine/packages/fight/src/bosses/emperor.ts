import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import { dpsAt, FIGHT_LIMIT, phaseRes } from '../fightModel'
import type {
  FightEstimate,
  FightEvent,
  FightNote,
  FightSegment,
  FightTeam,
} from '../fightTypes'
import type { StygianBoss, StygianRes } from '../stygianBosses'

/**
 * Emperor of Fire and Iron: Ordained Conquest (the wiki; stygian.moe): its horns, a 64U Pyro aura,
 * add 150% to all its RES. Elemental reactions on them take them down (gauge per reaction: Hydro
 * 2x, Electro 1x, Cryo, Anemo and Geo 0.5x); broken, it takes 10% of its Max HP, and 10 s later it
 * grows new ones. Its Sternshield Crabs (12U Pyro each, slamming into it when depleted) take the
 * same reactions to the same end, and are not counted.
 */
export function emperor(
  boss: StygianBoss,
  hp: number,
  team: FightTeam
): FightEstimate {
  const regular = phaseRes(boss, 'regular')!
  const hornsRes = Object.fromEntries(
    allElementWithPhyKeys.map((e) => {
      const v = regular[e]
      return [e, v === 'immune' ? v : v + 150]
    })
  ) as StygianRes
  const withHorns = dpsAt(team, hornsRes)
  const without = dpsAt(team, regular)
  const g = team.gauge ?? {}
  const removal =
    2 * (g.hydro ?? 0) +
    (g.electro ?? 0) +
    0.5 * ((g.cryo ?? 0) + (g.anemo ?? 0) + (g.geo ?? 0))
  const notes: FightNote[] = ['crabs']
  if (!team.gauge) notes.push('noRotation')
  else if (removal <= 0) notes.push('noHornRemoval')
  const hornTime = removal > 0 ? 64 / removal : Number.POSITIVE_INFINITY
  const segments: FightSegment[] = []
  const events: FightEvent[] = []
  let t = 0
  let left = hp
  let breaks = 0
  let hornsTime = 0
  let regularTime = 0
  while (left > 0 && t < FIGHT_LIMIT) {
    // horns on: until they break (or it falls)
    const hpStart = left / hp
    if (withHorns * hornTime >= left || !Number.isFinite(hornTime)) {
      const dt = withHorns > 0 ? left / withHorns : Number.POSITIVE_INFINITY
      const end = Math.min(t + dt, FIGHT_LIMIT)
      segments.push({
        start: t,
        end,
        state: 'horns',
        hpStart,
        hpEnd: Math.max(0, hpStart - (withHorns * (end - t)) / hp),
        dps: withHorns,
        meterStart: 64,
        meterEnd: Math.max(0, 64 - removal * (end - t)),
      })
      t += dt
      hornsTime += dt
      left = 0
      break
    }
    left -= withHorns * hornTime
    const hornsEnd = Math.min(t + hornTime, FIGHT_LIMIT)
    segments.push({
      start: t,
      end: hornsEnd,
      state: 'horns',
      hpStart,
      hpEnd: left / hp,
      dps: withHorns,
      meterStart: 64,
      meterEnd: Math.max(0, 64 - removal * (hornsEnd - t)),
    })
    t += hornTime
    hornsTime += hornTime
    breaks++
    const taken = Math.min(0.1 * hp, left)
    left -= taken
    if (t <= FIGHT_LIMIT) events.push({ t, kind: 'hornsBreak', hp: taken / hp })
    if (left <= 0) break
    // 10 s without them
    const hpAfter = left / hp
    if (without * 10 >= left) {
      const dt = left / without
      segments.push({
        start: t,
        end: t + dt,
        state: 'regular',
        hpStart: hpAfter,
        hpEnd: 0,
        dps: without,
        meterStart: 0,
        meterEnd: 0,
      })
      t += dt
      regularTime += dt
      left = 0
      break
    }
    left -= without * 10
    segments.push({
      start: t,
      end: Math.min(t + 10, FIGHT_LIMIT),
      state: 'regular',
      hpStart: hpAfter,
      hpEnd: left / hp,
      dps: without,
      meterStart: 0,
      meterEnd: 0,
    })
    t += 10
    regularTime += 10
  }
  const seconds = left <= 0 && t <= FIGHT_LIMIT ? t : undefined
  return {
    seconds,
    parts: [
      // (each pair of horns: how long it takes to break; never broken: the whole fight)
      {
        key: 'horns',
        count: breaks,
        seconds: breaks ? hornTime : hornsTime,
        removal,
      },
      ...(breaks
        ? [{ key: 'hornsBreak' as const, count: breaks, hp: breaks * 0.1 }]
        : []),
      ...(regularTime
        ? [
            {
              key: 'phase' as const,
              phase: 'regular' as const,
              seconds: regularTime,
            },
          ]
        : []),
    ],
    timeline: {
      segments,
      events,
      meter: { key: 'hornGauge', max: 64 },
    },
    notes,
    modelled: true,
  }
}
