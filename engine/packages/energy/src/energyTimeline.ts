import { energyCalcData, particleDelay } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamEnergyTrace,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { enemyDropStart, SCALED_ENERGY } from './energyParticles'
import {
  energyWeaponFlat,
  energyWeaponPerBurst,
  energyWeaponTeam,
  isCalcEnergyWeapon,
  isFavonius,
} from './energyWeapons'
import { favoniusTriggers } from './favoniusCrit'

type TeamValues<T> = Partial<Record<CharacterKey, T>>
/** What gives Energy besides a Skill's particles: a weapon, an artifact set, Electro Resonance */
export interface EnergyItem {
  kind: 'weapon' | 'set' | 'resonance'
  key: string
}
export interface TrackedEnergyRequirement {
  required: number
  castTime?: number
  /** First Burst waiting for Energy from an empty start. `required` then covers later Bursts. */
  waits?: number
}
type Requirements = TeamValues<TrackedEnergyRequirement>
type Loadout = {
  weapons?: TeamValues<WeaponKey>
  refinements?: TeamValues<number>
  sets?: TeamValues<Partial<Record<string, number>>>
}

/** On-field member when an event lands, after a same-frame swap. */
function catcherAt(trace: TeamEnergyTrace, frame: number) {
  const at = trace.repeat ? frame % trace.frames : frame
  let catcher = trace.members[0]
  for (const { frame, character } of trace.active) {
    if (frame > at) break
    catcher = character
  }
  return catcher
}

interface GaugeEvent {
  frame: number
  /** Arrivals are available to the cast. A cast's own immediate refunds follow it. */
  order: 0 | 1 | 2
  cost?: number
  minimum?: number
  flat?: number
  perEr?: number
  giver?: CharacterKey
  /** Particles: how many, their element (none: clear), whose Skill made them, caught by this member */
  particles?: number
  element?: string
  /** Whose Skill made the particles, or who holds what gave the Energy */
  source?: CharacterKey
  item?: EnergyItem
  /** A Favonius trigger's particles: the chance of the trigger they are the share of */
  chance?: number
  caught?: boolean
  /**
   * The frame of what gives it (the hit that made particles, the Burst a refund follows); none:
   * it comes whatever the party does (a turret, the enemy's drops)
   */
  cause?: number
  /** A Burst: its place among the member's Bursts, and whether it was written optional */
  cast?: number
  optional?: true
}

function gaugeEvents(
  trace: TeamEnergyTrace,
  settings: TeamOptEnergyCalculator,
  { weapons, refinements, sets }: Loadout
) {
  const keys = trace.members
  const by = new Map(keys.map((key) => [key, [] as GaugeEvent[]]))
  const elements = Object.fromEntries(keys.map((key) => [key, getCharEle(key)]))
  const offField = 1 - 0.1 * keys.length
  const rng = settings.rng === 'worst' ? 1 : settings.rng === 'safe' ? 0.5 : 0
  const frameInTrace = (frame: number) =>
    trace.repeat ? frame % trace.frames : frame
  const add = (character: CharacterKey, event: GaugeEvent) => {
    const frame = frameInTrace(event.frame)
    if (frame < trace.frames) by.get(character)?.push({ ...event, frame })
  }
  const flat = (
    character: CharacterKey,
    frame: number,
    amount: number,
    giver?: CharacterKey,
    cause = frame,
    from?: { source: CharacterKey; item?: EnergyItem }
  ) => {
    if (amount)
      add(character, { frame, order: 2, flat: amount, giver, cause, ...from })
  }
  const particles = (
    frame: number,
    amount: number,
    catcher: CharacterKey,
    element?: string,
    made?: {
      cause?: number
      source?: CharacterKey
      item?: EnergyItem
      chance?: number
    }
  ) => {
    if (amount <= 0) return
    for (const character of keys) {
      const perEr =
        amount *
        (element ? (elements[character] === element ? 3 : 1) : 2) *
        (character === catcher ? 1 : offField)
      add(character, {
        frame,
        order: 0,
        perEr,
        flat: perEr * (energyCalcData[character]?.erDiscount ?? 0),
        particles: amount,
        element,
        caught: character === catcher,
        ...made,
      })
    }
  }
  const casts = new Map<CharacterKey, number>()
  const burstRefunds: { frame: number; character: CharacterKey }[] = []
  const favonius = new Map<CharacterKey, { frame: number; crit?: string }[]>()
  const electro = keys.filter((key) => elements[key] === 'electro')
  const resonance =
    keys.length === 4 &&
    electro.length >= 2 &&
    keys.some((key) =>
      ['pyro', 'hydro', 'cryo', 'dendro'].includes(elements[key])
    )
  for (const event of trace.events) {
    const { frame } = event
    switch (event.kind) {
      case 'particle':
        particles(
          frame,
          event.amount * (1 - (event.variance ?? 0) * rng),
          event.catcher,
          event.element,
          {
            source: event.source,
            cause: event.turret
              ? undefined
              : frame - (event.source ? particleDelay(event.source) : 0),
          }
        )
        break
      case 'flat':
        flat(event.character, frame, event.amount, event.giver, frame, {
          source: event.giver ?? event.character,
        })
        break
      case 'burst': {
        const { character, amount } = event
        const cast = casts.get(character) ?? 0
        casts.set(character, cast + 1)
        const optional = event.optional && { optional: true as const }
        if (amount && event.drainDelay) {
          add(character, {
            frame,
            order: 1,
            minimum: amount,
            cast,
            ...optional,
          })
          flat(character, frame + event.drainDelay, -amount, undefined, frame)
        } else if (amount)
          add(character, { frame, order: 1, cost: amount, cast, ...optional })
        const amber = weapons?.[character]
        if (amber && energyWeaponPerBurst(amber))
          for (const wait of [120, 240, 360])
            flat(
              character,
              frame + wait,
              energyWeaponFlat(amber, refinements?.[character]) / 3,
              undefined,
              frame,
              { source: character, item: { kind: 'weapon', key: amber } }
            )
        if ((sets?.[character]?.['TheExile'] ?? 0) >= 4)
          burstRefunds.push({ frame, character })
        break
      }
      case 'weapon': {
        const { character, weapon } = event
        if (
          weapons?.[character] !== weapon ||
          (weapon === 'ExaiphanesBlade' && !character.startsWith('Traveler'))
        )
          break
        const own = energyWeaponFlat(weapon, refinements?.[character])
        const from = {
          source: character,
          item: { kind: 'weapon' as const, key: weapon },
        }
        if (
          weapon === 'KitainCrossSpear' ||
          weapon === 'KatsuragikiriNagamasa'
        ) {
          flat(character, frame, -3)
          for (const wait of [120, 240, 360])
            flat(character, frame + wait, (own + 3) / 3, undefined, frame, from)
        } else flat(character, frame, own, undefined, frame, from)
        for (const recipient of keys)
          if (recipient !== character)
            flat(
              recipient,
              frame,
              energyWeaponTeam(weapon, refinements?.[character]),
              undefined,
              frame,
              from
            )
        break
      }
      case 'favonius': {
        if (!isFavonius(weapons?.[event.character])) break
        let hits = favonius.get(event.character)
        if (!hits) favonius.set(event.character, (hits = []))
        hits.push({ frame, crit: event.crit })
        break
      }
      case 'resonance':
        if (resonance)
          particles(frame, 1, event.catcher, 'electro', {
            cause: frame - 100,
            item: { kind: 'resonance', key: 'electro' },
          })
        break
      case 'nightsoul':
        for (const character of keys)
          if ((sets?.[character]?.['ScrollOfTheHeroOfCinderCity'] ?? 0) >= 2)
            flat(character, frame, 6, undefined, frame, {
              source: character,
              item: { kind: 'set', key: 'ScrollOfTheHeroOfCinderCity' },
            })
        break
    }
  }
  // The native set ignores another activation while The Exile is still ticking.
  let exileReady = Number.NEGATIVE_INFINITY
  burstRefunds.sort((a, b) => a.frame - b.frame)
  const warmExile = trace.repeat ? Math.ceil(360 / trace.frames) + 1 : 0
  for (let cycle = -warmExile; cycle <= 0; cycle++)
    for (const burst of burstRefunds) {
      const frame = burst.frame + cycle * trace.frames
      if (frame < exileReady) continue
      exileReady = frame + 360
      if (cycle === 0)
        for (const wait of [120, 240, 360])
          for (const character of keys)
            if (character !== burst.character)
              flat(character, frame + wait, 2, undefined, frame, {
                source: burst.character,
                item: { kind: 'set', key: 'TheExile' },
              })
    }
  // (each trigger gives 3 clear particles)
  for (const [character, hits] of favonius) {
    const weapon = weapons?.[character]
    for (const { frame, chance } of favoniusTriggers(
      trace,
      settings,
      character,
      hits,
      refinements?.[character]
    )) {
      const arrival = frame + particleDelay(character)
      particles(arrival, 3 * chance, catcherAt(trace, arrival), undefined, {
        cause: frame,
        source: character,
        ...(weapon && { item: { kind: 'weapon', key: weapon } }),
        chance,
      })
    }
  }
  // The calculator exposes a drop rate, without damage thresholds or a drop schedule.
  // Integrate the expected rate over each active interval, at most a second per installment.
  const dropsFrom = trace.repeat ? 0 : 60 * enemyDropStart(settings)
  if (settings.enemyParticles > 0)
    for (const [i, active] of trace.active.entries()) {
      const end = Math.min(
        trace.frames,
        trace.active[i + 1]?.frame ?? trace.frames
      )
      for (
        let from = Math.max(active.frame, dropsFrom);
        from < end;
        from += 60
      ) {
        const span = Math.min(60, end - from)
        particles(
          from + span / 2,
          (settings.enemyParticles * span) / (60 * settings.clearTime),
          active.character
        )
      }
    }
  for (const events of by.values())
    events.sort((a, b) => a.frame - b.frame || a.order - b.order)
  return by
}

const EPSILON = 1e-8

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

/** Exact feasibility of the expected-event gauge, including overflow and drains that floor at 0. */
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
  const budget = (er: number, endEnergy: number) => {
    let need = endEnergy
    let frame: number | undefined
    for (let i = events.length - 1; i >= 0; i--) {
      const event = events[i]
      if (event.cost) {
        if (need <= EPSILON) frame = event.frame
        need += event.cost
      } else if (event.minimum) {
        if (event.minimum > need) frame = event.frame
        need = Math.max(event.minimum, need)
      } else if (need > EPSILON)
        need = Math.max(
          0,
          need - flatGain(event, er, owner, allyER) - (event.perEr ?? 0) * er
        )
      if (need > capacity + EPSILON)
        return { need: Number.POSITIVE_INFINITY, frame }
    }
    return { need, frame }
  }
  const check = (er: number) => {
    // Back-propagate the minimum gauge to end the span at zero. The next copy must be able to
    // replenish that minimum. Each reversed step is a translation clamped at zero, so if that
    // requirement grows on the second pass, every further loop would run a deficit.
    const first = budget(er, 0)
    if (empty) return { ok: first.need <= EPSILON, frame: first.frame }
    if (!repeat || !Number.isFinite(first.need))
      return { ok: Number.isFinite(first.need), frame: first.frame }
    const next = budget(er, first.need)
    return {
      ok: next.need <= first.need + EPSILON,
      frame: next.frame ?? first.frame,
    }
  }
  if (check(1).ok) return { required: 100 }
  let low = 1
  let high = 2
  while (high < UNREACHABLE_ER && !check(high).ok) {
    low = high
    high *= 2
  }
  const atHigh = check(UNREACHABLE_ER)
  if (!atHigh.ok)
    return {
      required: Number.POSITIVE_INFINITY,
      castTime: (atHigh.frame ?? 0) / 60,
    }
  high = Math.min(high, UNREACHABLE_ER)
  while (high - low > 0.000001) {
    const mid = (low + high) / 2
    if (check(mid).ok) high = mid
    else low = mid
  }
  return {
    required: Math.ceil((high - 0.000001) * 1000) / 10,
    castTime: (check(low).frame ?? 0) / 60,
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

/** A whole steady run's counted rotations as a repeating span */
function countedSpan(trace: TeamEnergyTrace): TeamEnergyTrace {
  const from = trace.countedFrom ?? 0
  return {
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
        (loadout.sets?.[key]?.['ScrollOfTheHeroOfCinderCity'] ?? 0) >= 2,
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
  const gauges = gaugeEvents(trace, settings, loadout)
  // (a member with no full Burst to Burst stretch in the counted rotations: the span repeated)
  const spanGauges = steady
    ? gaugeEvents(countedSpan(trace), settings, loadout)
    : undefined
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
      const span = spanGauges?.get(key)
      const required =
        (steady &&
          steadyRequirement(events, capacity, key, er, trace.countedFrom!)) ||
        gaugeRequirement(
          span ? refunded(span) : events,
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
  /** Written optional ("Q?"): left out instead of waiting */
  optional?: true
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
            ...(event.optional && { optional: true as const }),
            frame: event.frame,
            need,
            short,
            wait: waitFor(i, energy, need),
          })
        if (event.cost) energy = Math.max(0, energy - event.cost)
      } else {
        const amount = gain(event)
        const before = energy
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
