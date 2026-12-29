import type { TeamEnergyEvent, TeamEnergyTrace } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { defaultEnergyCalculator } from '../calculatorSettings'
import {
  calculateEnergyRecharge,
  solverEnergyTargets,
  timedEnergyStatus,
  UNREACHABLE_OPENING_ER,
} from '../energyCalc'
import { trackEnergyRecharge } from '../energyTimeline'
import { energyWeaponFlat } from '../energyWeapons'

const members = ['Bennett'] as const
const cast = (frame: number, drainDelay?: number): TeamEnergyEvent => ({
  kind: 'burst',
  frame,
  character: 'Bennett',
  amount: 60,
  drainDelay,
})
const particles = (
  frame: number,
  amount: number
): Extract<TeamEnergyEvent, { kind: 'particle' }> => ({
  kind: 'particle',
  frame,
  amount,
  catcher: 'Bennett',
  element: 'pyro',
})
const trace = (events: TeamEnergyEvent[], repeat = true): TeamEnergyTrace => ({
  members: [...members],
  frames: 600,
  repeat,
  active: [{ frame: 0, character: 'Bennett' }],
  events,
})
const settings = () => ({
  ...defaultEnergyCalculator(members, 10),
  enemyParticles: 0,
})

describe('the written rotation Energy gauge', () => {
  it('sizes ER for the tightest interval across the loop boundary', () => {
    const rotation = trace([
      cast(0),
      particles(100, 10),
      cast(290),
      particles(500, 5),
    ])
    expect(
      trackEnergyRecharge(rotation, settings(), {}, false).Bennett?.required
    ).toBe(400)
  })

  it('requires enough for the input and only releases capacity at the drain frame', () => {
    const events = [
      particles(10, 10),
      cast(70, 36),
      particles(90, 20),
      cast(220),
    ]
    const opening = trace(events, false)
    expect(
      trackEnergyRecharge(opening, settings(), {}, true).Bennett?.required
    ).toBe(Number.POSITIVE_INFINITY)
    const later = trace(
      [particles(10, 10), cast(70, 36), particles(120, 20), cast(220)],
      false
    )
    expect(
      trackEnergyRecharge(later, settings(), {}, true).Bennett?.required
    ).toBe(200)
  })

  it('rejects gradual Energy loss in a repeating partial-Burst rotation', () => {
    const rotation = trace([
      { ...cast(50), amount: 30 } as TeamEnergyEvent,
      particles(300, 5),
    ])
    expect(
      trackEnergyRecharge(rotation, settings(), {}, false).Bennett?.required
    ).toBe(200)
  })

  it('applies the timed minimum by default and retains the averaged target for comparison', () => {
    const rotation = trace([
      cast(0),
      particles(100, 10),
      cast(290),
      particles(500, 5),
    ])
    const config = settings()
    config.rng = 'average'
    config.members.Bennett!.skillUses = 6
    config.members.Bennett!.burstEvery = 0.5
    const previous = calculateEnergyRecharge(members, config)
    config.timeline = { rotation }
    // (the rotation average chosen: the trace is left out)
    config.method = 'average'
    expect(calculateEnergyRecharge(members, config)).toEqual(previous)
    // (none chosen: Timed rotation, the default)
    config.method = undefined
    const next = calculateEnergyRecharge(members, config)
    expect(next.targets.Bennett).toBe(400)
    expect(next.averageTargets).toEqual(previous.targets)
    expect(
      calculateEnergyRecharge(members, { ...config, method: 'timed' })
    ).toEqual(next)
    config.members.Bennett!.edited = ['skillUses']
    expect(calculateEnergyRecharge(members, config).targets).toEqual(
      previous.targets
    )
  })

  it('keeps overrides and only uses a timed trace for the current team and Burst schedule', () => {
    const config = settings()
    config.method = 'timed'
    const rotation = trace([particles(10, 10), cast(70)])
    config.timeline = { rotation }
    expect(timedEnergyStatus(['Bennett', 'Sucrose'], config)).toBe('noRotation')
    config.edited = ['electroInterval']
    expect(timedEnergyStatus(members, config)).toBe('editedSources')
    config.edited = undefined
    rotation.pendingOptional = ['Bennett']
    expect(timedEnergyStatus(members, config)).toBe('pendingCadence')
    config.members.Bennett!.edited = ['burstEvery']
    config.members.Bennett!.burstEvery = 1
    expect(timedEnergyStatus(members, config)).toBe('ready')
    config.members.Bennett!.burstEvery = 3
    expect(timedEnergyStatus(members, config)).toBe('pendingCadence')
    rotation.cadence = { Bennett: 3 }
    expect(timedEnergyStatus(members, config)).toBe('ready')
    config.members.Bennett!.burstEvery = 0
    expect(timedEnergyStatus(members, config)).toBe('skippedBurst')
  })

  it('lets a full starting gauge pay an early Burst; from an empty one it waits for its Energy', () => {
    const opening = trace([cast(0), particles(200, 20)], false)
    const config = { ...settings(), method: 'timed' as const }
    const full = calculateEnergyRecharge(members, {
      ...config,
      timeline: { rotation: opening },
    })
    expect(full.targets.Bennett).toBe(100)
    expect(full.waiting).toBeUndefined()
    const empty = calculateEnergyRecharge(members, {
      ...config,
      timeline: { opening },
    })
    expect(empty.targets.Bennett).toBe(100)
    expect(empty.waiting).toEqual({ Bennett: { castTime: 0 } })
    expect(solverEnergyTargets(empty).Bennett).toBe(100)
    // (nothing would ever charge it: no ER helps)
    const never = calculateEnergyRecharge(members, {
      ...config,
      timeline: { opening: trace([cast(0)], false) },
    })
    expect(never.targets.Bennett).toBeUndefined()
    expect(never.waiting).toBeUndefined()
    expect(solverEnergyTargets(never).Bennett).toBe(UNREACHABLE_OPENING_ER)
  })

  it('needs, from an empty start, ER for the Bursts after a first one nothing reaches in time', () => {
    // (a player report: Alyosha's first Q at 1.9 s from 0 Energy, his particles arriving after
    // it, read as unreachable: it waits for them, and his ER is for the next Burst, 30 Energy of
    // particles at 100% for its 60)
    const opening = trace(
      [cast(113), particles(130, 5), particles(700, 5), cast(1200)],
      false
    )
    expect(
      trackEnergyRecharge({ ...opening, frames: 1300 }, settings(), {}, true)
        .Bennett
    ).toEqual({ required: 200, castTime: 20, waits: 113 / 60 })
    const result = calculateEnergyRecharge(members, {
      ...settings(),
      method: 'timed',
      timeline: { opening: { ...opening, frames: 1300 } },
    })
    expect(result.targets.Bennett).toBe(200)
    expect(result.waiting?.Bennett?.castTime).toBeCloseTo(1.88, 2)
    expect(result.opening?.Bennett).toEqual({ required: 200, castTime: 20 })
    // (a later Burst that can't be paid either stays unreachable)
    const broken = calculateEnergyRecharge(members, {
      ...settings(),
      method: 'timed',
      timeline: {
        opening: {
          ...trace(
            [cast(113), particles(130, 5), cast(1200), cast(1250)],
            false
          ),
          frames: 1300,
        },
      },
    })
    expect(broken.targets.Bennett).toBeUndefined()
    // (one particle before it: 2000%, more than any build has: it waits too)
    const short = trace(
      [
        particles(50, 1),
        cast(282),
        particles(372, 5),
        particles(700, 5),
        cast(1486),
      ],
      false
    )
    expect(
      trackEnergyRecharge({ ...short, frames: 1600 }, settings(), {}, true)
        .Bennett
    ).toEqual({ required: 200, castTime: 1486 / 60, waits: 282 / 60 })
    // (five: 400%, which a build can have: it is paid)
    const paid = trace(
      [
        particles(50, 5),
        cast(282),
        particles(372, 5),
        particles(700, 5),
        cast(1486),
      ],
      false
    )
    expect(
      trackEnergyRecharge({ ...paid, frames: 1600 }, settings(), {}, true)
        .Bennett?.required
    ).toBe(400)
  })

  it('counts enemy drops in an empty opening from half a drop interval in', () => {
    // (27 drops in 90 s: one every 3⅓ s, from 1⅔ s on; 2 Energy each, on the field)
    const config = { ...settings(), enemyParticles: 27 }
    const timed = (frame: number) =>
      trackEnergyRecharge(
        { ...trace([cast(frame)], false), frames: 1800 },
        config,
        {},
        true
      ).Bennett
    // (a Burst at 1 s, before the first drop: it waits for the drops)
    expect(timed(60)).toEqual({ required: 100, waits: 1 })
    expect(timed(1500)?.required).toBe(434.8)

    const members = {
      Bennett: {
        ...config.members.Bennett!,
        fieldTime: 100,
        skillUses: 0,
        favoniusProcs: 0,
      },
    }
    const window = (castTime: number, enemyParticles = 27) =>
      calculateEnergyRecharge(['Bennett'], {
        ...config,
        enemyParticles,
        members,
        opening: [
          {
            characterKey: 'Bennett',
            cost: 60,
            castTime,
            seconds: 25,
            electroInterval: 0,
            members,
          },
        ],
      })
    expect(window(25).opening?.Bennett?.required).toBeCloseTo(428.57)
    expect(window(35).opening?.Bennett?.required).toBeCloseTo(400)
    // (9 drops: 1500%, more than any build has: it waits for them)
    expect(window(25, 9).waiting).toEqual({ Bennett: { castTime: 25 } })
  })

  // (4 rotations of 10 s, a Burst at 5 s into each, `perRotation` Energy of particles in each
  // and 10 flat Energy every 8.6 s: each Burst to Burst stretch has 1 or 2 of them)
  const steadyEvents = (perRotation: (rotation: number) => number) =>
    [
      ...[0, 1, 2, 3].flatMap((r) => [
        particles(100 + 600 * r, perRotation(r)),
        cast(300 + 600 * r),
      ]),
      ...[0, 516, 1032, 1548, 2064].map(
        (frame): TeamEnergyEvent => ({
          kind: 'flat',
          frame,
          amount: 10,
          character: 'Bennett',
        })
      ),
    ].sort((a, b) => a.frame - b.frame)

  it('checks a steady run Burst to Burst, not its counted span repeated', () => {
    const events = steadyEvents(() => 10)
    const run = { ...trace(events, false), frames: 2400, countedFrom: 1200 }
    expect(
      trackEnergyRecharge(run, settings(), {}, false).Bennett?.required
    ).toBe(166.7)
    // (rotations 3–4 repeated whole: the stretch across their seam has none)
    const span = trace(
      events
        .filter((e) => e.frame >= 1200)
        .map((e) => ({ ...e, frame: e.frame - 1200 })),
      true
    )
    expect(
      trackEnergyRecharge({ ...span, frames: 1200 }, settings(), {}, false)
        .Bennett?.required
    ).toBe(200)
  })

  it('checks a steady run’s first refills too, before the counted rotations', () => {
    // (the 2nd rotation gets half the particles, as when an effect carried over from the one
    // before it is missing: its Burst, the first refill, needs (60 − 10) / 15)
    const run = {
      ...trace(
        steadyEvents((r) => (r === 1 ? 5 : 10)),
        false
      ),
      frames: 2400,
      countedFrom: 1200,
    }
    expect(
      trackEnergyRecharge(run, settings(), {}, false).Bennett?.required
    ).toBe(333.4)
  })

  it('repeats a steady run’s counted span with each late particle once', () => {
    // (rotations 3–4 counted, one Burst in the run: the span repeated. The 2nd rotation's late
    // particles arrive at the span's start, as the 4th's do after its end: once, not twice)
    const events = [
      particles(1250, 5),
      particles(1500, 5),
      cast(2100),
      particles(2450, 5),
    ]
    const run = { ...trace(events, false), frames: 2400, countedFrom: 1200 }
    expect(
      trackEnergyRecharge(run, settings(), {}, false).Bennett?.required
    ).toBe(200)
  })

  it('needs a refunded Burst’s whole cost for its first cast from 0 Energy', () => {
    // (Jean's Burst costs 80 and gives 16 back after it: 64 a loop, all 80 the first time)
    const jean: TeamEnergyTrace = {
      members: ['Jean'],
      frames: 900,
      repeat: false,
      active: [{ frame: 0, character: 'Jean' }],
      events: [
        {
          kind: 'particle',
          frame: 100,
          amount: 8,
          catcher: 'Jean',
          element: 'anemo',
        },
        {
          kind: 'burst',
          frame: 600,
          character: 'Jean',
          amount: 64,
          drainDelay: 41,
        },
      ],
    }
    const config = {
      ...defaultEnergyCalculator(['Jean'], 15),
      enemyParticles: 0,
    }
    expect(trackEnergyRecharge(jean, config, {}, true).Jean?.required).toBe(
      333.4
    )
    // (looping, a cast needs what it spends: 64)
    expect(
      trackEnergyRecharge({ ...jean, repeat: true }, config, {}, false).Jean
        ?.required
    ).toBe(266.7)
  })

  it('needs nothing for a trace with no frames, and calls a need past 1,000,000% unreachable', () => {
    expect(
      trackEnergyRecharge(
        { ...trace([cast(0)]), frames: 0 },
        settings(),
        {},
        false
      )
    ).toEqual({})
    // (a sliver of particles before an early Burst from 0 Energy)
    const sliver = trace([particles(10, 0.000001), cast(20)], false)
    expect(
      trackEnergyRecharge(sliver, settings(), {}, true).Bennett?.required
    ).toBe(Number.POSITIVE_INFINITY)
  })

  it('keeps the timed check when a partial-Burst kit skips its full Burst (Varesa’s Kablam)', () => {
    const varesa: TeamEnergyTrace = {
      members: ['Varesa'],
      frames: 600,
      repeat: true,
      active: [{ frame: 0, character: 'Varesa' }],
      events: [{ kind: 'burst', frame: 300, character: 'Varesa', amount: 30 }],
    }
    const calc = defaultEnergyCalculator(['Varesa'], 10)
    calc.members.Varesa!.burstEvery = 0
    calc.members.Varesa!.edited = ['burstEvery']
    expect(
      timedEnergyStatus(['Varesa'], {
        ...calc,
        timeline: { rotation: varesa },
      })
    ).not.toBe('skippedBurst')
  })

  it('credits a particle on the cast frame and respects the selected particle RNG', () => {
    const opening = trace(
      [{ ...particles(180, 20), variance: 0.25 } as TeamEnergyEvent, cast(180)],
      false
    )
    const config = {
      ...settings(),
      method: 'timed' as const,
      timeline: { opening },
    }
    const average = calculateEnergyRecharge(members, {
      ...config,
      rng: 'average',
    })
    expect(average.opening?.Bennett).toEqual({ required: 100, castTime: 3 })
    const worst = calculateEnergyRecharge(members, { ...config, rng: 'worst' })
    expect(worst.targets.Bennett).toBe(133.4)
  })

  it('counts only timely, equipped Favonius procs and applies refinement', () => {
    const opening = trace(
      [
        particles(30, 10),
        { kind: 'favonius', frame: 60, character: 'Bennett' },
        cast(240),
        { kind: 'favonius', frame: 260, character: 'Bennett' },
      ],
      false
    )
    const bare = trackEnergyRecharge(opening, settings(), {}, true)
    const favonius = { weapons: { Bennett: 'FavoniusSword' as const } }
    const first = trackEnergyRecharge(
      opening,
      settings(),
      { ...favonius, refinements: { Bennett: 1 } },
      true
    )
    const fifth = trackEnergyRecharge(
      opening,
      settings(),
      { ...favonius, refinements: { Bennett: 5 } },
      true
    )
    expect(bare.Bennett?.required).toBe(200)
    expect(first.Bennett?.required).toBe(188.7)
    expect(fifth.Bennett?.required).toBe(181.9)
  })

  it('pays a weapon drain right after a refunded Burst from the refund, looping', () => {
    // (Jean's Burst costs 80 and gives 16 back after it: Katsuragikiri Nagamasa's Skill drain of 3
    // just after comes out of those 16, and is not floored at 0 as if the gauge were empty)
    const jean = (nagamasa: boolean): TeamEnergyTrace => ({
      members: ['Jean'],
      frames: 900,
      repeat: true,
      active: [{ frame: 0, character: 'Jean' }],
      events: [
        { kind: 'burst', frame: 100, character: 'Jean', amount: 64 },
        ...(nagamasa
          ? [
              {
                kind: 'weapon' as const,
                frame: 150,
                character: 'Jean' as const,
                weapon: 'KatsuragikiriNagamasa' as const,
              },
            ]
          : []),
        {
          kind: 'particle',
          frame: 600,
          amount: 10,
          catcher: 'Jean',
          element: 'anemo',
        },
      ],
    })
    const config = {
      ...defaultEnergyCalculator(['Jean'], 15),
      enemyParticles: 0,
    }
    const loadout = {
      weapons: { Jean: 'KatsuragikiriNagamasa' as const },
      refinements: { Jean: 1 },
    }
    const need = (nagamasa: boolean) =>
      trackEnergyRecharge(jean(nagamasa), config, loadout, false).Jean!.required
    // (64 a loop from particles without it; with it, 64 less its net Energy: the drain paid)
    const own = energyWeaponFlat('KatsuragikiriNagamasa', 1)
    expect(need(true) / need(false)).toBeCloseTo((64 - own) / 64, 2)
  })

  it('floors the weapon drain at zero and credits only the refund ticks before the Burst', () => {
    const opening: TeamEnergyTrace = {
      members: ['Xiangling'],
      frames: 600,
      repeat: false,
      active: [{ frame: 0, character: 'Xiangling' }],
      events: [
        {
          kind: 'weapon',
          frame: 0,
          character: 'Xiangling',
          weapon: 'KitainCrossSpear',
        },
        { ...particles(150, 10), catcher: 'Xiangling', kind: 'particle' },
        { kind: 'burst', frame: 300, character: 'Xiangling', amount: 80 },
      ],
    }
    const config = {
      ...defaultEnergyCalculator(opening.members, 10),
      enemyParticles: 0,
    }
    expect(
      trackEnergyRecharge(opening, config, {}, true).Xiangling?.required
    ).toBe(266.7)
    expect(
      trackEnergyRecharge(
        opening,
        config,
        {
          weapons: { Xiangling: 'KitainCrossSpear' },
          refinements: { Xiangling: 5 },
        },
        true
      ).Xiangling?.required
    ).toBe(233.4)
  })

  it('takes Shimenawa’s Reminiscence’s 15 Energy from a build wearing its 4 pieces', () => {
    const drain = (frame: number): TeamEnergyEvent => ({
      kind: 'setDrain',
      frame,
      amount: 15,
      character: 'Bennett',
      set: 'ShimenawasReminiscence',
    })
    const need = (events: TeamEnergyEvent[], pieces?: number) =>
      trackEnergyRecharge(
        trace(events),
        settings(),
        pieces
          ? { sets: { Bennett: { ShimenawasReminiscence: pieces } } }
          : {},
        false
      ).Bennett?.required
    const early = [cast(0), drain(20), particles(100, 10)]
    expect(need(early)).toBe(200)
    expect(need(early, 2)).toBe(200)
    // (just after the Burst the gauge is empty: nothing to take)
    expect(need(early, 4)).toBe(200)
    const late = [cast(0), particles(100, 10), drain(300), particles(400, 5)]
    expect(need(late)).toBe(133.4)
    // 60 + 15 from 15 particles of 3
    expect(need(late, 4)).toBe(166.7)
    // (right before the Burst, from a full gauge: no ER pays it)
    expect(need([cast(0), particles(100, 10), drain(590)], 4)).toBe(
      Number.POSITIVE_INFINITY
    )
  })
})
