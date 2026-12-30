import { energyCalcData, particleDelay } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamEnergyTrace,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { enemyDropStart } from './energyParticles'
import {
  energyWeaponFlat,
  energyWeaponPerBurst,
  energyWeaponTeam,
  isFavonius,
} from './energyWeapons'
import { favoniusTriggers } from './favoniusCrit'

export type TeamValues<T> = Partial<Record<CharacterKey, T>>
/** What gives Energy besides a Skill's particles: a weapon, an artifact set, Electro Resonance */
export interface EnergyItem {
  kind: 'weapon' | 'set' | 'resonance'
  key: string
}
export type Loadout = {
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

export interface GaugeEvent {
  frame: number
  /** Arrivals are available to the cast. A cast's own immediate refunds follow it. */
  order: 0 | 1 | 2
  cost?: number
  minimum?: number
  flat?: number
  /** A set that takes Energy (`flat`): only from a gauge that has all of it */
  whole?: true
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
  /** The frames an optional one waits for its Energy ("Q?1") */
  patience?: number
}

/** A `GaugeEvent` with its place among those of its frame and order */
interface PlacedEvent extends GaugeEvent {
  place: number
}
type MemberEvents = Map<CharacterKey, PlacedEvent[]>

/** Places after the trace's own events: The Exile's Energy, Favonius particles, enemy drops */
const [EXILE, FAVONIUS, DROPS] = [1e6, 2e6, 3e6]

const inPlace = (a: PlacedEvent, b: PlacedEvent) =>
  a.frame - b.frame || a.order - b.order || a.place - b.place

/** Collects members' events, a particle's for everyone it reaches */
function eventsOf(trace: TeamEnergyTrace) {
  const keys = trace.members
  const by: MemberEvents = new Map(keys.map((key) => [key, []]))
  const elements = Object.fromEntries(keys.map((key) => [key, getCharEle(key)]))
  const offField = 1 - 0.1 * keys.length
  const add = (character: CharacterKey, place: number, event: GaugeEvent) => {
    const frame = trace.repeat ? event.frame % trace.frames : event.frame
    if (frame < trace.frames)
      by.get(character)?.push({ ...event, frame, place })
  }
  const flat = (
    character: CharacterKey,
    place: number,
    frame: number,
    amount: number,
    giver?: CharacterKey,
    cause = frame,
    from?: { source: CharacterKey; item?: EnergyItem }
  ) => {
    if (amount)
      add(character, place, {
        frame,
        order: 2,
        flat: amount,
        giver,
        cause,
        ...from,
      })
  }
  const particles = (
    place: number,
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
      add(character, place, {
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
  const sorted = () => {
    for (const events of by.values()) events.sort(inPlace)
    return by
  }
  return { add, elements, flat, particles, sorted }
}

/** The events that come whatever the members hold */
function traceEvents(
  trace: TeamEnergyTrace,
  settings: TeamOptEnergyCalculator
): MemberEvents {
  const { add, elements, flat, particles, sorted } = eventsOf(trace)
  const keys = trace.members
  const rng = settings.rng === 'worst' ? 1 : settings.rng === 'safe' ? 0.5 : 0
  const casts = new Map<CharacterKey, number>()
  const electro = keys.filter((key) => elements[key] === 'electro')
  const resonance =
    keys.length === 4 &&
    electro.length >= 2 &&
    keys.some((key) =>
      ['pyro', 'hydro', 'cryo', 'dendro'].includes(elements[key])
    )
  for (const [place, event] of trace.events.entries()) {
    const { frame } = event
    switch (event.kind) {
      case 'particle':
        particles(
          place,
          frame,
          event.amount * (1 - (event.variance ?? 0) * rng),
          event.catcher,
          event.element,
          {
            source: event.source,
            cause: event.turret
              ? undefined
              : frame -
                (event.source
                  ? particleDelay(event.source, trace.particleTravel)
                  : 0),
          }
        )
        break
      case 'flat':
        flat(event.character, place, frame, event.amount, event.giver, frame, {
          source: event.giver ?? event.character,
        })
        break
      case 'burst': {
        const { character, amount } = event
        const cast = casts.get(character) ?? 0
        casts.set(character, cast + 1)
        const optional = event.optional && {
          optional: true as const,
          patience: event.patience,
        }
        if (amount && event.drainDelay) {
          add(character, place, {
            frame,
            order: 1,
            minimum: amount,
            cast,
            ...optional,
          })
          flat(
            character,
            place,
            frame + event.drainDelay,
            -amount,
            undefined,
            frame
          )
        } else if (amount)
          add(character, place, {
            frame,
            order: 1,
            cost: amount,
            cast,
            ...optional,
          })
        break
      }
      case 'resonance':
        if (resonance)
          particles(place, frame, 1, event.catcher, 'electro', {
            cause: frame - 100,
            item: { kind: 'resonance', key: 'electro' },
          })
        break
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
          DROPS,
          from + span / 2,
          (settings.enemyParticles * span) / (60 * settings.clearTime),
          active.character
        )
      }
    }
  return sorted()
}

/** The events of what the members hold, but for Favonius particles: Energy weapons and sets */
function gearEvents(
  trace: TeamEnergyTrace,
  { weapons, refinements, sets }: Loadout
) {
  const events = eventsOf(trace)
  const { add, flat } = events
  const keys = trace.members
  const burstRefunds: { frame: number; character: CharacterKey }[] = []
  for (const [place, event] of trace.events.entries()) {
    const { frame } = event
    switch (event.kind) {
      case 'burst': {
        const { character } = event
        const amber = weapons?.[character]
        if (amber && energyWeaponPerBurst(amber))
          for (const wait of [120, 240, 360])
            flat(
              character,
              place,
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
          flat(character, place, frame, -3)
          for (const wait of [120, 240, 360])
            flat(
              character,
              place,
              frame + wait,
              (own + 3) / 3,
              undefined,
              frame,
              from
            )
        } else flat(character, place, frame, own, undefined, frame, from)
        for (const recipient of keys)
          if (recipient !== character)
            flat(
              recipient,
              place,
              frame,
              energyWeaponTeam(weapon, refinements?.[character]),
              undefined,
              frame,
              from
            )
        break
      }
      case 'setDrain': {
        const { character, set, amount } = event
        if ((sets?.[character]?.[set] ?? 0) >= 4)
          add(character, place, {
            frame,
            order: 2,
            flat: -amount,
            whole: true,
            cause: frame,
            source: character,
            item: { kind: 'set', key: set },
          })
        break
      }
      case 'nightsoul':
        for (const character of keys)
          if ((sets?.[character]?.['ScrollOfTheHeroOfCinderCity'] ?? 0) >= 2)
            flat(character, place, frame, 6, undefined, frame, {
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
              flat(character, EXILE, frame + wait, 2, undefined, frame, {
                source: burst.character,
                item: { kind: 'set', key: 'TheExile' },
              })
    }
  return events
}

interface FavoniusHit {
  frame: number
  crit?: string
  /** When its particles would arrive, and who is on the field then */
  arrival: number
  catcher: CharacterKey
}

/** The hits a Favonius weapon can trigger on, by who does them */
function favoniusHits(trace: TeamEnergyTrace) {
  const by = new Map<CharacterKey, FavoniusHit[]>()
  for (const event of trace.events) {
    if (event.kind !== 'favonius') continue
    const { character, crit, frame } = event
    const arrival = frame + particleDelay(character, trace.particleTravel)
    const hit = { frame, crit, arrival, catcher: catcherAt(trace, arrival) }
    const hits = by.get(character)
    if (hits) hits.push(hit)
    else by.set(character, [hit])
  }
  for (const hits of by.values()) hits.sort((a, b) => a.frame - b.frame)
  return by
}

/** A Favonius trigger's clear particles */
const FAVONIUS_PARTICLES = 3

/** Each Favonius holder's hits, with the chance each one triggers it */
function* favoniusChances(
  trace: TeamEnergyTrace,
  settings: TeamOptEnergyCalculator,
  hits: ReadonlyMap<CharacterKey, FavoniusHit[]>,
  { weapons, refinements }: Loadout
) {
  for (const [character, own] of hits) {
    const weapon = weapons?.[character]
    if (!weapon || !isFavonius(weapon)) continue
    const triggers = favoniusTriggers(
      trace,
      settings,
      character,
      own,
      refinements?.[character]
    )
    yield { character, weapon, hits: own, triggers }
  }
}

/** What reaches a member between two events that take Energy: added up, in any order it is the same */
interface Gains {
  flat: number
  perEr: number
  /** The ones that grow with an ER */
  scaled: GaugeEvent[]
}
/** A trace's own events of a member: the ones that take Energy, and the gains before each (and after all) */
interface Stretches {
  takes: PlacedEvent[]
  gains: Gains[]
}
interface TraceGauges {
  settings: string
  events: MemberEvents
  stretches: Map<CharacterKey, Stretches>
  favonius: Map<CharacterKey, FavoniusHit[]>
  /** By member and Favonius holder: the stretch each of the holder's hits' particles fall in (-1: none) */
  favoniusIn: Map<string, Int32Array>
}

const takesEnergy = (event: GaugeEvent) =>
  !!event.cost || !!event.minimum || (event.flat ?? 0) < 0

function stretchesOf(events: readonly PlacedEvent[]): Stretches {
  const none = (): Gains => ({ flat: 0, perEr: 0, scaled: [] })
  const takes: PlacedEvent[] = []
  const gains = [none()]
  for (const event of events)
    if (takesEnergy(event)) {
      takes.push(event)
      gains.push(none())
    } else addGain(gains[takes.length], event)
  return { takes, gains }
}

function addGain(gains: Gains, event: GaugeEvent) {
  if (event.giver) gains.scaled.push(event)
  else {
    gains.flat += event.flat ?? 0
    gains.perEr += event.perEr ?? 0
  }
}

/** A trace's own events, made once: a run asks for many loadouts on the same play */
const traceKept = new WeakMap<TeamEnergyTrace, TraceGauges>()

function traceGauges(
  trace: TeamEnergyTrace,
  settings: TeamOptEnergyCalculator
): TraceGauges {
  const { rng, enemyParticles, clearTime } = settings
  const by = JSON.stringify([rng, enemyParticles, clearTime])
  let kept = traceKept.get(trace)
  if (kept?.settings !== by) {
    const events = traceEvents(trace, settings)
    const stretches = new Map(
      [...events].map(([key, own]) => [key, stretchesOf(own)])
    )
    kept = {
      settings: by,
      events,
      stretches,
      favonius: favoniusHits(trace),
      favoniusIn: new Map(),
    }
    traceKept.set(trace, kept)
  }
  return kept
}

/** The stretch each hit's Favonius particles reach a member in */
function stretchOfHits(
  trace: TeamEnergyTrace,
  hits: readonly FavoniusHit[],
  { takes }: Stretches
) {
  return Int32Array.from(hits, ({ arrival }) => {
    const frame = trace.repeat ? arrival % trace.frames : arrival
    if (frame >= trace.frames) return -1
    const after = takes.findIndex(
      (take) => inPlace({ frame, order: 0, place: FAVONIUS }, take) < 0
    )
    return after < 0 ? takes.length : after
  })
}

/** Each member's Energy events over a trace, in order, with what `loadout`'s gear gives */
export function gaugeEvents(
  trace: TeamEnergyTrace,
  settings: TeamOptEnergyCalculator,
  loadout: Loadout
): Map<CharacterKey, GaugeEvent[]> {
  const { events, favonius } = traceGauges(trace, settings)
  const gear = gearEvents(trace, loadout)
  const holders = favoniusChances(trace, settings, favonius, loadout)
  for (const { character, weapon, hits, triggers } of holders)
    triggers.forEach(({ frame, chance }, i) => {
      const { arrival, catcher } = hits[i]
      gear.particles(
        FAVONIUS,
        arrival,
        FAVONIUS_PARTICLES * chance,
        catcher,
        undefined,
        {
          cause: frame,
          source: character,
          item: { kind: 'weapon', key: weapon },
          chance,
        }
      )
    })
  const more = gear.sorted()
  return new Map(
    trace.members.map((key) => [key, merged(events.get(key)!, more.get(key)!)])
  )
}

function merged(
  own: PlacedEvent[],
  more: readonly PlacedEvent[]
): GaugeEvent[] {
  if (!more.length) return own
  const all: GaugeEvent[] = []
  let next = 0
  for (const event of own) {
    while (next < more.length && inPlace(more[next], event) < 0)
      all.push(more[next++])
    all.push(event)
  }
  while (next < more.length) all.push(more[next++])
  return all
}

/**
 * `gaugeEvents` for the ER they need: the gains between two events that take Energy as one, a few
 * dozen events in place of hundreds
 */
export function gaugeTotals(
  trace: TeamEnergyTrace,
  settings: TeamOptEnergyCalculator,
  loadout: Loadout
): Map<CharacterKey, GaugeEvent[]> {
  const { stretches, favonius, favoniusIn } = traceGauges(trace, settings)
  const gear = gearEvents(trace, loadout).sorted()
  // (a weapon or set that takes Energy: more events to split the gains at)
  if ([...gear.values()].some((more) => more.some(takesEnergy)))
    return gaugeEvents(trace, settings, loadout)
  const holders = [...favoniusChances(trace, settings, favonius, loadout)]
  const offField = 1 - 0.1 * trace.members.length
  return new Map(
    trace.members.map((key) => {
      const own = stretches.get(key)!
      const { takes, gains } = own
      const sums = gains.map((sum) => ({ ...sum, scaled: [...sum.scaled] }))
      let at = 0
      for (const event of gear.get(key)!) {
        while (at < takes.length && inPlace(event, takes[at]) > 0) at++
        addGain(sums[at], event)
      }
      const discount = energyCalcData[key]?.erDiscount ?? 0
      for (const { character, hits, triggers } of holders) {
        const id = `${key}|${character}`
        let places = favoniusIn.get(id)
        if (!places)
          favoniusIn.set(id, (places = stretchOfHits(trace, hits, own)))
        for (let i = 0; i < triggers.length; i++) {
          if (places[i] < 0) continue
          const energy =
            FAVONIUS_PARTICLES *
            triggers[i].chance *
            2 *
            (hits[i].catcher === key ? 1 : offField)
          sums[places[i]].perEr += energy
          sums[places[i]].flat += energy * discount
        }
      }
      return [
        key,
        sums.flatMap(({ flat, perEr, scaled }, i): GaugeEvent[] => {
          const take = takes[i]
          const frame = take?.frame ?? trace.frames
          return [
            { frame, order: 0, flat, perEr },
            ...scaled,
            ...(take ? [take] : []),
          ]
        }),
      ]
    })
  )
}
