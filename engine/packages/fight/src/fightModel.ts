import type { ElementWithPhyKey } from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import { cycleNext, cycleShare, windowNext } from './cycles'
import type {
  ElectroHits,
  FightCycle,
  FightEstimate,
  FightEvent,
  FightNote,
  FightPart,
  FightSegment,
  FightSettings,
  FightTeam,
} from './fightTypes'
import type { StygianBoss, StygianPhaseKey, StygianRes } from './stygianBosses'

/**
 * Wavebinder's Courage (stygian.moe's mechanical guide, the game files' Stygian values): 600 at
 * most; a drink gives 600 (540 under Radiance: Stellar Glimmer); outside its drinks, each Electro
 * hit takes 1.5 per element unit it applies, at least 0.6, and Electro Stellar Glimmer DMG 6; its
 * Valiant Assault drains 15/s (40 s on its own), the hits 8 times as much
 */
export const COURAGE = {
  max: 600,
  decay: 15,
  stellar: 6,
  unit: 1.5,
  plain: 0.6,
  valiant: 8,
  drink: 600,
  stellarDrink: 540,
} as const

/** Courage the team's Electro hits take per second, outside its drinks and Valiant Assault */
export const courageDrain = (hits: ElectroHits | undefined) =>
  hits
    ? COURAGE.stellar * hits.stellar +
      COURAGE.unit * hits.units +
      COURAGE.plain * hits.plain
    : 0

/** Longer than this (seconds): too slow to say */
export const FIGHT_LIMIT = 600

/** The game's RES multiplier */
export function resMultiplier(res: number) {
  if (res < 0) return 1 - res / 2
  if (res >= 0.75) return 1 / (res * 4 + 1)
  return 1 - res
}

const fraction = (v: number | 'immune') =>
  v === 'immune' ? Number.POSITIVE_INFINITY : v / 100

/**
 * The team's DPS against another phase's RES: each element's, its shred kept (`dps`: its DPS by
 * element in another state, against the same enemy; `only`: these elements' alone)
 */
export function dpsAt(
  team: FightTeam,
  res: StygianRes,
  dps: Partial<Record<ElementWithPhyKey, number>> = team.dps,
  only?: (e: ElementWithPhyKey) => boolean
) {
  let total = 0
  for (const e of allElementWithPhyKeys) {
    if (only && !only(e)) continue
    const value = dps[e] ?? 0
    if (value <= 0) continue
    const target = fraction(res[e])
    if (!Number.isFinite(target)) continue
    const base = team.baseRes[e]
    const eff = team.effRes[e]
    if (!Number.isFinite(base) || !Number.isFinite(eff)) continue
    total += (value * resMultiplier(eff + target - base)) / resMultiplier(eff)
  }
  return total
}

export const phaseRes = (boss: StygianBoss, key: StygianPhaseKey) =>
  boss.phases.find((p) => p.key === key)?.res

/** HP ÷ DPS at a phase (its first rotation from no energy at its own DPS) */
export function plain(
  boss: StygianBoss,
  hp: number,
  team: FightTeam,
  phase: StygianPhaseKey,
  settings: FightSettings = {}
): FightEstimate {
  const res = phaseRes(boss, phase)
  const dps = res ? dpsAt(team, res) : 0
  const open = openingOf(team, settings)
  const openDps = open && res ? dpsAt(team, res, open.dps) : dps
  const openFor = open?.seconds ?? 0
  const openDone = Math.min(openFor, openDps > 0 ? hp / openDps : openFor)
  const left = Math.max(0, hp - openDps * openDone)
  const seconds =
    left <= 1e-6 ? openDone : dps > 0 ? openDone + left / dps : undefined
  const end = Math.min(seconds ?? FIGHT_LIMIT, FIGHT_LIMIT)
  const segments: FightSegment[] = []
  if (openDone > 0)
    segments.push({
      start: 0,
      end: Math.min(openDone, end),
      state: phase,
      hpStart: 1,
      hpEnd: Math.max(0, 1 - (openDps * Math.min(openDone, end)) / hp),
      dps: openDps,
    })
  if (end > openDone)
    segments.push({
      start: openDone,
      end,
      state: phase,
      hpStart: left / hp,
      hpEnd: Math.max(0, (left - dps * (end - openDone)) / hp),
      dps,
    })
  return {
    seconds:
      seconds !== undefined && seconds <= FIGHT_LIMIT ? seconds : undefined,
    parts: seconds ? [{ key: 'phase', phase, seconds }] : [],
    timeline: { segments, events: [] },
    notes: open ? ['opening'] : [],
    modelled: false,
  }
}

/** The fight's first rotation from no energy, unless it starts with full energy */
export function openingOf(team: FightTeam, settings: FightSettings) {
  return !settings.fullEnergy && team.opening && team.opening.seconds > 0
    ? team.opening
    : undefined
}

/**
 * A fight's HP over time, stretch by stretch: each at a state's RES (out of reach: none), its first
 * rotation from no energy at the opening's DPS; a state's stretches in a row make one segment
 */
export function hpRun(hp: number, team: FightTeam, settings: FightSettings) {
  const open = openingOf(team, settings)
  const openEnd = open?.seconds ?? 0
  const rates = new Map<StygianRes, [number, number]>()
  const rateOf = (res: StygianRes, opening: boolean) => {
    let r = rates.get(res)
    if (!r) {
      r = [dpsAt(team, res), open ? dpsAt(team, res, open.dps) : 0]
      rates.set(res, r)
    }
    return opening ? r[1] : r[0]
  }
  const segments: FightSegment[] = []
  const events: FightEvent[] = []
  // (an event since the last stretch: the next one starts a segment of its own)
  let cut = false
  const run = {
    t: 0,
    left: hp,
    segments,
    events,
    opening: !!open,
    /** The DPS at a RES now (its opening's in the first rotation) */
    dps: (res: StygianRes) => rateOf(res, run.t < openEnd - 1e-9),
    /** The damage dealt at a RES until `until` (`from`: now) */
    deals(res: StygianRes, until: number, from?: number): number {
      const start = from ?? run.t
      const opening = Math.max(0, Math.min(until, openEnd) - start)
      const steady = Math.max(0, until - Math.max(start, openEnd))
      return opening * rateOf(res, true) + steady * rateOf(res, false)
    },
    /** When `amount` of damage at a RES is dealt (`from`: now; never: Infinity) */
    dealtAt(res: StygianRes, amount: number, from?: number): number {
      const start = from ?? run.t
      if (amount <= 0) return start
      const first = start < openEnd ? run.deals(res, openEnd, start) : 0
      if (first >= amount) return start + amount / rateOf(res, true)
      const rate = rateOf(res, false)
      return rate > 0
        ? Math.max(start, openEnd) + (amount - first) / rate
        : Number.POSITIVE_INFINITY
    },
    /**
     * In `state` at `res` until `until` (the fight's limit at most), its meter at `meter` there and
     * the stretch's other fields: whether it falls in it
     */
    to(
      state: FightSegment['state'],
      res: StygianRes | null,
      until: number,
      meter = 0,
      extra: Partial<FightSegment> = {},
      /** HP it stops at (its HP held there, or a mechanic it sets off) */
      floor = 0
    ): boolean {
      const end = Math.min(until, FIGHT_LIMIT)
      while (run.t < end - 1e-9 && run.left > floor) {
        const opening = run.t < openEnd - 1e-9
        const stop = opening ? Math.min(end, openEnd) : end
        const dps = res ? rateOf(res, opening) : 0
        const reaches = dps > 0 && dps * (stop - run.t) >= run.left - floor
        const finish = reaches ? run.t + (run.left - floor) / dps : stop
        const hpStart = run.left / hp
        run.left = reaches ? floor : run.left - dps * (finish - run.t)
        const last = segments[segments.length - 1]
        if (
          last &&
          !cut &&
          last.state === state &&
          last.dps === dps &&
          Math.abs(last.end - run.t) < 1e-9 &&
          !extra.backlashRatio
        ) {
          last.end = finish
          last.hpEnd = run.left / hp
          last.meterEnd = meter
        } else
          segments.push({
            start: run.t,
            end: finish,
            state,
            hpStart,
            hpEnd: run.left / hp,
            dps,
            meterStart: meter,
            meterEnd: meter,
            ...extra,
          })
        cut = false
        run.t = finish
        if (reaches) return true
      }
      return run.left <= floor
    },
    /**
     * Its HP untouched until `until` while something else takes the damage at `res` (a ward, a
     * shield): what it took. `meter` from → to over the stretch, `extra` on its segments
     */
    hold(
      state: FightSegment['state'],
      res: StygianRes | null,
      until: number,
      meter: [number, number] = [0, 0],
      extra: Partial<FightSegment> = {}
    ): number {
      const from = run.t
      const end = Math.min(until, FIGHT_LIMIT)
      let taken = 0
      const meterAt = (t: number) =>
        end > from
          ? meter[0] + ((meter[1] - meter[0]) * (t - from)) / (end - from)
          : meter[1]
      while (run.t < end - 1e-9) {
        const opening = run.t < openEnd - 1e-9
        const stop = opening ? Math.min(end, openEnd) : end
        const dps = res ? rateOf(res, opening) : 0
        segments.push({
          start: run.t,
          end: stop,
          state,
          hpStart: run.left / hp,
          hpEnd: run.left / hp,
          dps,
          meterStart: meterAt(run.t),
          meterEnd: meterAt(stop),
          ...extra,
          ...(extra.backlashRatio !== undefined
            ? {
                absorbedBefore: (extra.absorbedBefore ?? 0) + taken,
                backlashBefore:
                  (extra.backlashBefore ?? 0) + extra.backlashRatio * taken,
              }
            : {}),
        })
        taken += dps * (stop - run.t)
        run.t = stop
      }
      return taken
    },
    /** HP back (at most to its Max HP), as `kind` */
    heal(kind: FightEvent['kind'], amount: number) {
      const healed = Math.min(Math.max(0, amount), hp - run.left)
      run.left += healed
      cut = true
      if (run.t <= FIGHT_LIMIT)
        events.push({ t: run.t, kind, hp: -healed / hp })
      return healed
    },
    /** HP off at once (at most what is left), as `kind` */
    take(kind: FightEvent['kind'], amount: number) {
      const taken = Math.min(Math.max(0, amount), run.left)
      run.left -= taken
      cut = true
      if (run.t <= FIGHT_LIMIT) events.push({ t: run.t, kind, hp: taken / hp })
      return taken
    },
    /** Its time to defeat: undefined past the limit */
    seconds: () =>
      run.left <= 1e-6 && run.t <= FIGHT_LIMIT ? run.t : undefined,
  }
  return run
}

/**
 * When the team has Radiance: Stellar Glimmer on the enemy: its written rotation's, looped; without
 * one, throughout if it deals Stellar Glimmer DMG (noted), else never
 */
export function radianceOf(team: FightTeam, notes: FightNote[]) {
  const cycle = team.cycle
  if (cycle)
    return {
      /** The first moment in [from, to] with Radiance on */
      firstIn: (from: number, to: number) => {
        const at = cycleNext(cycle.radiance, cycle.seconds, from)
        return at !== undefined && at <= to + 1e-9 ? at : undefined
      },
      share: cycleShare(cycle.radiance, cycle.seconds),
    }
  if ((team.stellarShare ?? 0) > 0) {
    notes.push('radianceAssumed')
    return { firstIn: (from: number) => from, share: 1 }
  }
  if (!notes.includes('noRotation')) notes.push('noRotation')
  return { firstIn: () => undefined, share: 0 }
}

/**
 * The written rotation over the whole fight: its first one as played from the start (`firstCycle`),
 * then its steady one repeated. No written rotation: undefined
 */
export function playedCycles(team: FightTeam, settings: FightSettings) {
  const cycle = team.cycle
  if (!cycle) return undefined
  const first = openingOf(team, settings)
    ? team.firstCycle?.empty
    : team.firstCycle?.full
  const firstEnd = first?.seconds ?? 0
  return {
    /** The first moment in [from, to] inside one of the windows `of` a cycle */
    firstIn(
      of: (cycle: FightCycle) => [number, number][] | undefined,
      from: number,
      to: number
    ): number | undefined {
      let at =
        first && from < firstEnd ? windowNext(of(first) ?? [], from) : undefined
      if (at === undefined) {
        const steady = cycleNext(
          of(cycle) ?? [],
          cycle.seconds,
          Math.max(0, from - firstEnd)
        )
        if (steady !== undefined) at = firstEnd + steady
      }
      return at !== undefined && at <= to + 1e-9 ? at : undefined
    },
  }
}

/** The team's gauge units per second by element: its written rotation's, else estimated (noted) */
export function gaugeFor(team: FightTeam, notes: FightNote[]) {
  if (team.gauge) return team.gauge
  if (team.estimatedGauge) {
    notes.push('gaugeEstimated')
    return team.estimatedGauge
  }
  if (!notes.includes('noRotation')) notes.push('noRotation')
  return {}
}

/** Seconds spent in each state, from a fight's segments */
function stateTimes(segments: FightSegment[]) {
  const out: Partial<Record<FightSegment['state'], number>> = {}
  for (const g of segments) out[g.state] = (out[g.state] ?? 0) + g.end - g.start
  return out
}

/** The phase parts of the states given, in that order, for those it spent time in */
export function phaseParts(
  segments: FightSegment[],
  keys: StygianPhaseKey[]
): FightPart[] {
  const times = stateTimes(segments)
  return keys.flatMap((phase) =>
    (times[phase] ?? 0) > 1e-6
      ? [{ key: 'phase' as const, phase, seconds: times[phase]! }]
      : []
  )
}
