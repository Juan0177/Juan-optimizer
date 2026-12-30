import { energyCalcData } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamEnergyTrace,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { SCALED_ENERGY } from './energyParticles'
import { ownEnergySets } from './energySets'
import { isCalcEnergyWeapon, isFavonius } from './energyWeapons'
import type { EnergyItem, GaugeEvent, Loadout, TeamValues } from './gaugeEvents'
import { gaugeEvents, gaugeTotals } from './gaugeEvents'

export interface TrackedEnergyRequirement {
  required: number
  castTime?: number
  /** First Burst waiting for Energy from an empty start. `required` then covers later Bursts. */
  waits?: number
}
type Requirements = TeamValues<TrackedEnergyRequirement>
const EPSILON = 1e-8
/** ER (×100%) told apart: far below the 0.1% a requirement is rounded up to */
const ER_STEP = 1e-6

/**
 * A gain's flat Energy at `er`: one that grows with its giver's ER at the giver's (Dori's, its 15
 * at most a use)
 */
function flatGain(
  event: GaugeEvent,
  er: number,
  owner: CharacterKey,
  allyER: TeamValues<number>
) {
  if (event.giver === 'Dori') return Math.min(15, (event.flat ?? 0) * er)
  const scale = event.giver ? SCALED_ENERGY[event.giver] : undefined
  return scale && event.giver
    ? (event.flat ?? 0) *
        (scale.flat +
          scale.perER *
            (event.giver === owner ? er : (allyER[event.giver] ?? 1)))
    : (event.flat ?? 0)
}
/** An ER past this (×100%) counts as unreachable: 1,000,000%, as `UNREACHABLE_OPENING_ER` */
const UNREACHABLE_ER = 10_000
/** More ER (%) than any build has (about 450% at most: ER on every artifact, weapon and ascension) */
export const MAX_BUILD_ER = 500

/** How much a gain grows per 100% more of its receiver's ER */
function gainSlope(event: GaugeEvent, er: number, owner: CharacterKey) {
  const perEr = event.perEr ?? 0
  if (event.giver === 'Dori')
    return perEr + ((event.flat ?? 0) * er < 15 ? (event.flat ?? 0) : 0)
  const scale = event.giver === owner ? SCALED_ENERGY[event.giver] : undefined
  return scale ? perEr + (event.flat ?? 0) * scale.perER : perEr
}

/**
 * Exact feasibility of the expected-event gauge, including overflow and drains that floor at 0.
 * What a cast lacks at an ER is the most of sums that each fall in a straight line with ER, so
 * where the largest one meets zero is never past the ER needed: a few such steps reach it exactly
 * (Dinkelbach's method). A drain costs nothing once the gauge may be empty there: a step ends
 * where that happens first.
 */
function gaugeRequirement(
  events: readonly GaugeEvent[],
  capacity: number,
  owner: CharacterKey,
  allyER: TeamValues<number>,
  repeat: boolean,
  empty: boolean
): TrackedEnergyRequirement {
  if (!events.some((event) => event.cost || event.minimum))
    return { required: 100 }
  /** More ER until a drain stops costing, in the passes of one `check` */
  let drainFree = Number.POSITIVE_INFINITY
  /** The gauge needed before the events for `need` after them, and how it falls with ER (`slope`) */
  const budget = (er: number, need: number, slope: number) => {
    let frame: number | undefined
    for (let i = events.length - 1; i >= 0; i--) {
      const event = events[i]
      if (event.cost) {
        if (need <= EPSILON) frame = event.frame
        need += event.cost
      } else if (event.minimum) {
        if (event.minimum > need) {
          frame = event.frame
          need = event.minimum
          slope = 0
        }
      } else if (need > EPSILON) {
        const gain =
          flatGain(event, er, owner, allyER) + (event.perEr ?? 0) * er
        if (gain < 0 && slope > 0) drainFree = Math.min(drainFree, need / slope)
        need -= gain
        slope += gainSlope(event, er, owner)
        if (need <= 0) {
          need = 0
          slope = 0
        }
      }
      if (need > capacity + EPSILON)
        return { need, over: need - capacity, slope, frame }
    }
    return { need, over: 0, slope, frame }
  }
  /** The cast that lacks Energy at `er`, and how much more ER it asks for (0: none does) */
  const check = (er: number) => {
    drainFree = Number.POSITIVE_INFINITY
    const asks = (lacks: number, slope: number) =>
      lacks > EPSILON
        ? Math.max(ER_STEP, Math.min(lacks / Math.max(0, slope), drainFree))
        : 0
    // Back-propagate the minimum gauge to end the span at zero. The next copy must be able to
    // replenish that minimum. Each reversed step is a translation clamped at zero, so if that
    // requirement grows on the second pass, every further loop would run a deficit.
    const first = budget(er, 0, 0)
    const { slope, frame } = first
    if (first.over) return { more: asks(first.over, slope), frame }
    if (empty) return { more: asks(first.need, slope), frame }
    if (!repeat) return { more: 0, frame }
    const next = budget(er, first.need, slope)
    return {
      more: next.over
        ? asks(next.over, next.slope)
        : asks(next.need - first.need, next.slope - slope),
      frame: next.frame ?? frame,
    }
  }
  let er = 1
  for (let { more } = check(er); more; { more } = check(er)) {
    er += more
    if (!(er <= UNREACHABLE_ER))
      return {
        required: Number.POSITIVE_INFINITY,
        castTime: (check(UNREACHABLE_ER).frame ?? 0) / 60,
      }
  }
  if (er === 1) return { required: 100 }
  return {
    required: Math.ceil((er - ER_STEP / 2) * 1000) / 10,
    castTime: (check(Math.max(1, er - ER_STEP)).frame ?? 0) / 60,
  }
}

/**
 * A whole steady run's requirement: each stretch from one of the member's full Bursts (the gauge
 * empty after it) to its next full Burst, from an empty gauge, the first refills before the counted
 * rotations too (Columbina's Gravity Ripple carries over: they get less). Repeating the counted
 * span instead would join its end to its start and move effects whose cooldowns don't follow the
 * rotation (Mitya's C1 every ~8.6 s), checking a window that never happens.
 */
function steadyRequirement(
  events: readonly GaugeEvent[],
  capacity: number,
  owner: CharacterKey,
  allyER: TeamValues<number>,
  countedFrom: number
): TrackedEnergyRequirement | undefined {
  const full = events.flatMap((event, i) =>
    (event.cost ?? event.minimum ?? 0) >= capacity - EPSILON ? [i] : []
  )
  let worst: TrackedEnergyRequirement | undefined
  let firstRefills = 0
  for (let k = 1; k < full.length; k++) {
    const loop = events.slice(full[k - 1] + 1, full[k] + 1)
    const { required, castTime } = gaugeRequirement(
      loop,
      capacity,
      owner,
      allyER,
      false,
      true
    )
    if (events[full[k]].frame < countedFrom) {
      if (required < Number.POSITIVE_INFINITY)
        firstRefills = Math.max(firstRefills, required)
      continue
    }
    if (!worst || required > worst.required)
      worst = {
        required,
        ...(castTime !== undefined && {
          castTime: Math.max(0, castTime - countedFrom / 60),
        }),
      }
  }
  return worst && firstRefills > worst.required
    ? { required: firstRefills }
    : worst
}

/**
 * An empty start whose first full Burst no build's ER charges in time (too little reaches its
 * member before it): that Burst waits for its Energy, as a player would, and the requirement is the
 * later Bursts', from the gauge it empties. Undefined when nothing would ever charge it, or the
 * later Bursts can't be paid either.
 */
function waitingFirstBurst(
  events: readonly GaugeEvent[],
  capacity: number,
  owner: CharacterKey,
  allyER: TeamValues<number>
): TrackedEnergyRequirement | undefined {
  const first = events.findIndex(
    (event) => (event.cost ?? event.minimum ?? 0) >= capacity - EPSILON
  )
  if (first < 0) return undefined
  const opening = gaugeRequirement(
    events.slice(0, first + 1),
    capacity,
    owner,
    allyER,
    false,
    true
  )
  if (opening.required <= MAX_BUILD_ER) return undefined
  const cast = events[first]
  // (a cast whose Energy leaves a few frames after it: that drain is its own, paid when it is)
  const drain = cast.minimum
    ? events.findIndex(
        (event, i) =>
          i > first && (event.flat ?? 0) < 0 && event.cause === cast.frame
      )
    : -1
  const eventually = gaugeRequirement(
    [
      ...events.filter(
        (event) => !event.cost && !event.minimum && (event.flat ?? 0) >= 0
      ),
      { ...cast, cost: cast.cost ?? cast.minimum, minimum: undefined },
    ],
    capacity,
    owner,
    allyER,
    false,
    true
  )
  if (!Number.isFinite(eventually.required)) return undefined
  const later = gaugeRequirement(
    events.filter((_, i) => i > first && i !== drain),
    capacity,
    owner,
    allyER,
    false,
    true
  )
  if (!Number.isFinite(later.required)) return undefined
  return { ...later, waits: opening.castTime ?? events[first].frame / 60 }
}

const spanKept = new WeakMap<TeamEnergyTrace, TeamEnergyTrace>()

/** A whole steady run's counted rotations as a repeating span */
function countedSpan(trace: TeamEnergyTrace): TeamEnergyTrace {
  const kept = spanKept.get(trace)
  if (kept) return kept
  const from = trace.countedFrom ?? 0
  const span: TeamEnergyTrace = {
    ...trace,
    repeat: true,
    frames: trace.frames - from,
    countedFrom: undefined,
    active: [
      {
        frame: 0,
        character:
          trace.active.filter((a) => a.frame <= from).at(-1)?.character ??
          trace.members[0],
      },
      ...trace.active
        .filter((a) => a.frame > from)
        .map((a) => ({ ...a, frame: a.frame - from })),
    ],
    // (a late arrival past the run's end is left out: repeated, it would land on the span's start
    // with the one from before the span that stands for it)
    events: trace.events
      .filter((event) => event.frame >= from && event.frame < trace.frames)
      .map((event) => ({ ...event, frame: event.frame - from })),
  }
  spanKept.set(trace, span)
  return span
}

/**
 * A member's gauge as the game has it for a Burst that refunds `refund` after it: each cast needs
 * its whole cost (the drain's net amount stays as recorded, the cost less the refund)
 */
function withRefund(events: readonly GaugeEvent[], refund: number) {
  return events.flatMap((event): GaugeEvent[] =>
    event.minimum
      ? [{ ...event, minimum: event.minimum + refund }]
      : event.cost
        ? [
            { ...event, cost: event.cost + refund },
            { frame: event.frame, order: 2, flat: refund },
          ]
        : [event]
  )
}

const cache = new WeakMap<TeamEnergyTrace, Map<string, Requirements>>()

/** For each Burst user, the lowest total ER that pays every required cast on the timeline. */
export function trackEnergyRecharge(
  trace: TeamEnergyTrace,
  settings: TeamOptEnergyCalculator,
  loadout: Loadout,
  opening: boolean
): Requirements {
  const signature = JSON.stringify([
    opening,
    settings.favoniusCrit,
    settings.rng,
    settings.enemyParticles,
    settings.clearTime,
    trace.members.map((key) => {
      const weapon = loadout.weapons?.[key]
      return [
        isFavonius(weapon) || isCalcEnergyWeapon(weapon)
          ? [weapon, loadout.refinements?.[key]]
          : undefined,
        (loadout.sets?.[key]?.['TheExile'] ?? 0) >= 4,
        ownEnergySets(loadout.sets?.[key]),
      ]
    }),
  ])
  // (a trace with no frames has nothing to pay: its loops would never advance)
  if (!(trace.frames > 0)) return {}
  let entries = cache.get(trace)
  if (!entries) cache.set(trace, (entries = new Map()))
  const cached = entries.get(signature)
  if (cached) return cached
  const steady = !opening && trace.countedFrom !== undefined
  const gauges = gaugeTotals(trace, settings, loadout)
  // (a member with no full Burst to Burst stretch in the counted rotations: the span repeated)
  let spanGauges: typeof gauges | undefined
  const spanOf = (key: CharacterKey) =>
    (spanGauges ??= gaugeTotals(countedSpan(trace), settings, loadout)).get(key)
  let result: Requirements = {}
  let er: TeamValues<number> = {}
  const scaled = trace.events.some(
    (event) =>
      event.kind === 'flat' && event.giver && event.character !== event.giver
  )
  for (let pass = 0; pass < (scaled ? 8 : 1); pass++) {
    result = {}
    const next: TeamValues<number> = {}
    for (const [key, gauge] of gauges) {
      const data = energyCalcData[key]
      if (!data) continue
      // (a Burst that gives some of its cost back after it, Jean's, Venti's and Razor's: its
      // whole cost, and the refund after it; from 0 Energy its first cast takes the whole gauge,
      // and a loop spends the rest, but a drain right after the cast is paid from the refund)
      const refund = data.burstDiscount
      const capacity = Math.max(0, data.burstCost)
      const refunded = (events: readonly GaugeEvent[]) =>
        refund ? withRefund(events, refund) : events
      const events = refunded(gauge)
      const required =
        (steady &&
          steadyRequirement(events, capacity, key, er, trace.countedFrom!)) ||
        gaugeRequirement(
          refunded((steady && spanOf(key)) || gauge),
          capacity,
          key,
          er,
          steady || trace.repeat,
          opening
        )
      const waited =
        opening && required.required > MAX_BUILD_ER
          ? waitingFirstBurst(events, capacity, key, er)
          : undefined
      result[key] = waited ?? required
      if (Number.isFinite(result[key].required))
        next[key] = result[key].required / 100
    }
    if (trace.members.every((key) => er[key] === next[key])) break
    er = next
  }
  if (entries.size >= 96) entries.delete(entries.keys().next().value!)
  entries.set(signature, result)
  return result
}

/** A member's Energy as a played rotation gives it, at the members' ER */
export interface EnergyGauge {
  /** Its Burst's cost: a full gauge */
  capacity: number
  /** Its Energy after each change: the frame, the Energy */
  points: { frame: number; energy: number }[]
  /**
   * Particles reaching it, and flat Energy of at least 1 (`flat`) a weapon, set or kit gives it:
   * when, whose Skill (or turret) made them or who holds what gave it (`item`), the Energy, its
   * Energy before and after (a full gauge takes none), whether it caught particles on the field
   */
  arrivals: {
    frame: number
    source?: CharacterKey
    item?: EnergyItem
    /** Favonius particles: the chance of the trigger they are the share of */
    chance?: number
    energy: number
    before: number
    after: number
    caught: boolean
    flat?: true
  }[]
  /** Its Bursts: when, the Energy then, what the cast needs, what it lacks */
  casts: { frame: number; energy: number; cost: number; short: number }[]
}

/** A Burst short of Energy: its member, its place among the member's Bursts, how long it waits */
export interface EnergyShortfall {
  character: CharacterKey
  cast: number
  /** Written optional ("Q?"): left out instead of waiting longer than its `patience` ("Q?1") */
  optional?: true
  patience?: number
  frame: number
  /** The Energy it needs, and what it lacks */
  need: number
  short: number
  /**
   * Frames until it has the Energy with the party idle meanwhile, counting only what is sure to
   * come (Infinity: not within 30 s); what the kits still do meanwhile may make it sooner
   */
  wait: number
}

/** A wait longer than this counts as never having the Energy, as an action never ready */
const ENERGY_WAIT_LIMIT = 30 * 60
/** Energy a cast may lack and still play (the expected gains' rounding) */
export const SHORT_ENERGY = 0.05

/**
 * Each Burst user's gauge over a whole play (`trace`, from the fight's start: full, or `empty`),
 * at each member's ER (×100%), and the Bursts it can't pay for, earliest first. A Burst short of
 * Energy waits on the field for it: what was already on its way arrives (the particles of hits
 * before it, turrets, the enemy's drops, refunds), caught by the waiting member.
 */
export function energyGauges(
  trace: TeamEnergyTrace,
  settings: TeamOptEnergyCalculator,
  loadout: Loadout,
  er: TeamValues<number>,
  empty: boolean
) {
  const gauges: TeamValues<EnergyGauge> = {}
  const shortfalls: EnergyShortfall[] = []
  if (!(trace.frames > 0)) return { gauges, shortfalls }
  for (const [key, list] of gaugeEvents(trace, settings, loadout)) {
    const data = energyCalcData[key]
    const capacity = Math.max(0, data?.burstCost ?? 0)
    if (!data || !capacity) continue
    const own = er[key] ?? 1
    const element = getCharEle(key)
    const events = data.burstDiscount
      ? withRefund(list, data.burstDiscount)
      : list
    const gain = (event: GaugeEvent) =>
      flatGain(event, own, key, er) + (event.perEr ?? 0) * own
    // (the member waiting on the field catches what arrives)
    const caughtGain = (event: GaugeEvent) => {
      if (event.particles === undefined) return gain(event)
      const perEr =
        event.particles *
        (event.element ? (event.element === element ? 3 : 1) : 2)
      return perEr * (own + data.erDiscount)
    }
    const waitFor = (at: number, from: number, need: number) => {
      const frame = events[at].frame
      let energy = from
      for (let i = at + 1; i < events.length; i++) {
        const event = events[i]
        if (event.frame - frame > ENERGY_WAIT_LIMIT) break
        if (event.cost || event.minimum) continue
        if (event.cause !== undefined && event.cause >= frame) continue
        energy = Math.min(capacity, Math.max(0, energy + caughtGain(event)))
        if (energy >= need - SHORT_ENERGY)
          return Math.max(1, Math.ceil(event.frame - frame))
      }
      return Number.POSITIVE_INFINITY
    }
    let energy = empty ? 0 : capacity
    const gauge: EnergyGauge = {
      capacity,
      points: [{ frame: 0, energy }],
      arrivals: [],
      casts: [],
    }
    events.forEach((event, i) => {
      const need = event.cost ?? event.minimum
      if (need) {
        const short = Math.max(0, need - energy)
        gauge.casts.push({ frame: event.frame, energy, cost: need, short })
        if (short > SHORT_ENERGY && event.cast !== undefined)
          shortfalls.push({
            character: key,
            cast: event.cast,
            ...(event.optional && {
              optional: true as const,
              patience: event.patience,
            }),
            frame: event.frame,
            need,
            short,
            wait: waitFor(i, energy, need),
          })
        if (event.cost) energy = Math.max(0, energy - event.cost)
      } else {
        const before = energy
        const amount =
          event.whole && before < -(event.flat ?? 0) - SHORT_ENERGY
            ? 0
            : gain(event)
        energy = Math.min(capacity, Math.max(0, energy + amount))
        const flat = event.particles === undefined
        // (the drains and refunds of a cast, and trickles under 1 Energy, are left unmarked: a
        // weapon's or resonance's particles too, as Favonius's expected share on each hit)
        if (
          (event.source || event.item) &&
          ((!flat && !event.item) || amount >= 1)
        )
          gauge.arrivals.push({
            frame: event.frame,
            source: event.source,
            item: event.item,
            energy: amount,
            before,
            after: energy,
            caught: flat || !!event.caught,
            ...(flat && { flat: true as const }),
            ...(event.chance !== undefined && { chance: event.chance }),
          })
      }
      gauge.points.push({ frame: event.frame, energy })
    })
    gauges[key] = gauge
  }
  shortfalls.sort((a, b) => a.frame - b.frame)
  return { gauges, shortfalls }
}
