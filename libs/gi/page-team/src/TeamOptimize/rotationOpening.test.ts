/**
 * An automatic opener omits Bursts. A written opener can require a Burst at a particular time.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  calculateEnergyRecharge,
  defaultEnergyCalculator,
  solverEnergyTargets,
  timedEnergyStatus,
  updateEnergyCalcMember,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import { flatActions } from '@genshin-optimizer/engine/sim'
import {
  replayWithEnergy,
  simulateWritten,
  teamOptMembers,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  defaultTeamOptKqm,
  initTeamOpt,
  validateTeamOpt,
} from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { teamRotationEnergy } from './rotationReplay'
import { energyUntimed } from './useEnergyTimeline'

const MEMBERS: CharacterKey[] = ['Bennett', 'Sucrose']
const stored = new Map<string, string>()
const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => stored.set(k, String(v)),
      removeItem: (k: string) => stored.delete(k),
      clear: () => stored.clear(),
      key: (i: number) => [...stored.keys()][i] ?? null,
      get length() {
        return stored.size
      },
    },
  })
})
afterAll(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original)
})

describe('the first rotation from no energy', () => {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of MEMBERS)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
  const ids = MEMBERS.map((k) => database.teamChars.new(k))
  const teamId = database.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  const members = teamOptMembers(database, teamId)
  const playArgs = {
    timing: { edits: {} },
    frameData: {},
    team: {
      members: MEMBERS,
      constellations: {},
      elements: Object.fromEntries(
        MEMBERS.map((m) => [m, getCharEle(m)])
      ) as never,
      gear: {},
    },
    names: MEMBERS.map((characterKey) => ({
      characterKey,
      name: characterKey,
    })),
    members,
    database: database as never,
    teamId,
    gender: 'F' as const,
    openerWarning: (w: string) => w,
  }
  const play = (text: string, withoutBursts: boolean) =>
    simulateWritten({
      ...playArgs,
      text,
      opener: '',
      repeats: 1,
      keep: 'all',
      withoutBursts,
    })!
  it('leaves out a Skill not ready again, instead of waiting for it', () => {
    const text = 'Bennett E Q E -> Sucrose N1'
    const opening = play(text, true)
    const skills = opening.sim!.actions.filter(
      (a) => a.characterKey === 'Bennett' && a.text === 'E'
    )
    expect(skills.length).toBe(1)
    expect(Object.keys(opening.sim!.stalls ?? {})).toEqual([])
    // (with its Burst it waits for the Skill, as written)
    const played = play(text, false)
    expect(
      played.sim!.actions.filter(
        (a) => a.characterKey === 'Bennett' && a.text === 'E'
      ).length
    ).toBe(2)
  })
  it.each([
    'Bennett E E?/Q -> Sucrose N1',
    'Bennett E tE/Q -> Sucrose N1',
    'Bennett E [E? N1 : Q] -> Sucrose N1',
    'Bennett E [E? N1]?/[Q N2] -> Sucrose N1',
  ])('leaves out a Burst in a Skill’s fallback too, without its Bursts: %s', (text) => {
    const opening = play(text, true)
    expect(
      opening.sim!.actions.some((a) => a.frameKey?.startsWith('burst'))
    ).toBe(false)
    expect(opening.sim!.actions.some((a) => a.text.includes('/'))).toBe(false)
    expect(opening.sim!.warnings).toEqual([])
  })
  it('plays a Burst’s alternative ("Q/N1") in its place', () => {
    const opening = play('Bennett E Q/N1 -> Sucrose N1', true)
    expect(
      opening.sim!.actions.some(
        (a) => a.characterKey === 'Bennett' && a.text === 'N1'
      )
    ).toBe(true)
    expect(opening.sim!.actions.some((a) => a.text === 'Q')).toBe(false)
  })
  it('plays the explicit zero-Energy opener instead of stripping its required Burst', () => {
    const opening = simulateWritten({
      ...playArgs,
      text: 'Bennett N1 W10',
      opener: 'Bennett E W2 Q',
      startingEmpty: 'first',
      repeats: 1,
    })
    expect(opening?.sim?.actions.map((a) => a.text)).toEqual(['E', 'Q'])
  })

  // juanlab: the Stygian Onslaught page's fights (`stygianOpening`) only
  const written = (opener: string, team: CharacterKey[] = MEMBERS) => {
    const names = team.map((characterKey) => ({
      characterKey,
      name: characterKey,
    }))
    return simulateWritten({
      ...playArgs,
      names,
      team: {
        ...playArgs.team,
        members: team,
        elements: Object.fromEntries(
          team.map((m) => [m, getCharEle(m)])
        ) as never,
      },
      text: `${team[0]} N1`,
      opener,
      startingEmpty: 'first',
      stygianOpening: true,
      repeats: 1,
      keep: 'all',
    })!.sim!
  }
  const actionsOf = (sim: ReturnType<typeof written>) =>
    sim.actions.map((a) => `${a.characterKey} ${a.text}`)

  it('on the Stygian Onslaught page, leaves the Bursts of a written opener out too, and passes on to the next member', () => {
    const sim = written('Bennett E Q N1 -> Sucrose Q -> Bennett N1')
    expect(actionsOf(sim)).toEqual(['Bennett E', 'Bennett N1', 'Bennett N1'])
    // (nothing waited for)
    expect(sim.stalls ?? {}).toEqual({})
  })

  it('on the Stygian Onslaught page, does not go round a "while" that waits for a Burst', () => {
    const sim = written(
      'Bennett E -> {while !.bennett.burst.ready: Bennett N1} -> Bennett Q -> Sucrose N1'
    )
    expect(actionsOf(sim)).toEqual(['Bennett E', 'Sucrose N1'])
    expect(sim.warnings).toEqual([])
  })

  const estimate = (
    opener: string,
    fullEnergy: boolean,
    method?: 'average' | 'timed',
    text = 'Bennett E W6 E W2 Q W12 -> Sucrose N1'
  ) => {
    database.teams.set(teamId, { fightSettings: { fullEnergy } })
    const replay = teamRotationEnergy({
      ...playArgs,
      text,
      saved: { opener, timing: playArgs.timing, frameData: {} },
    })!
    const calculator = withRotationEnergy(
      {
        ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
        enemyParticles: 0,
        method,
      },
      MEMBERS,
      replay.energy
    )
    return calculateEnergyRecharge(MEMBERS, calculator, {})
  }

  it.each([
    'average',
    'timed',
  ] as const)('raises %s ER to the opener requirement for a custom enemy', (method) => {
    // (two Skills' particles before its Burst: 470.6%, which a build can have)
    const text = 'Bennett E W6 E W6 E W2 Q W12 -> Sucrose N1'
    const startFull = estimate('Bennett E W6 E W2 Q', true, method, text)
    const startEmpty = estimate('Bennett E W6 E W2 Q', false, method, text)
    expect(startFull.opening).toBeUndefined()
    expect(startEmpty.waiting).toBeUndefined()
    expect(startEmpty.opening?.Bennett?.castTime).toBeGreaterThan(2)
    expect(startEmpty.opening?.Bennett?.required).toBeGreaterThan(
      startFull.targets.Bennett!
    )
    expect(startEmpty.targets.Bennett).toBeGreaterThan(
      startFull.targets.Bennett!
    )
    // (one Skill's: more than any build has, so it waits and the ER is for the Bursts after it)
    const oneSkill = estimate('Bennett E W2 Q', false, method)
    expect(oneSkill.waiting?.Bennett?.castTime).toBeGreaterThan(2)
    expect(oneSkill.targets.Bennett).toBe(
      estimate('Bennett E W2 Q', true, method).targets.Bennett
    )
  })

  it.each([
    'average',
    'timed',
  ] as const)('has a Burst no particles reach in time wait for them, and supports the alternative action with %s ER', (method) => {
    // (its Skill's particles land after it: it waits for them, as a player would, and the ER is
    // for the Bursts after it)
    const tooEarly = estimate('Bennett E Q', false, method)
    expect(tooEarly.waiting?.Bennett?.castTime).toBeLessThan(1)
    expect(tooEarly.opening?.Bennett?.required).toBeCloseTo(313.7, 0)
    expect(tooEarly.targets.Bennett).toBe(470.6)
    expect(solverEnergyTargets(tooEarly).Bennett).toBe(470.6)
    const fallback = estimate('Bennett E Q/N1 W2', false, method)
    expect(fallback.targets.Bennett).toBeGreaterThanOrEqual(100)
  })

  it('has a Burst with no Energy on its way use the Skill again first on the timeline, not wait 30 s', async () => {
    // (a player report: Alyosha's first Q from 0 Energy stood idle 30 s on the timeline; a player
    // uses E again. Bennett's opener Q right after his E: 2.25 particles on their way)
    database.teams.set(teamId, { fightSettings: { fullEnergy: false } })
    const text = 'Bennett E W6 E W2 Q W12 -> Sucrose N1'
    const opener = 'Bennett E Q'
    const replay = teamRotationEnergy({
      ...playArgs,
      text,
      saved: { opener, timing: playArgs.timing, frameData: {} },
    })!
    const settings = withRotationEnergy(
      {
        ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
        enemyParticles: 0,
        method: 'timed',
      },
      MEMBERS,
      replay.energy
    )
    const timeline = (er: number) =>
      replayWithEnergy(
        { ...playArgs, text, opener },
        { settings, er: { Bennett: er, Sucrose: 1 }, empty: true },
        () => false
      )
    const played = (await timeline(3.5))!
    const actions = played.played.sim!.actions.filter(
      (a) => a.characterKey === 'Bennett'
    )
    const firstQ = actions.find((a) => a.text === 'Q')!
    const extra = actions.filter(
      (a) =>
        a.text === 'E' && a.index === undefined && a.openerIndex === undefined
    )
    // (22.3 Energy each at 350% ER with safe particle RNG: the one on its way and two more for 60)
    expect(extra.filter((a) => a.start < firstQ.start)).toHaveLength(2)
    expect(played.never).toEqual([])
    expect(played.played.sim!.notes).toContain(
      'Bennett used E again while Q waited for Energy.'
    )
  })

  it('plays a warm-up Burst before the counted rotations short at the Min ER, instead of holding the counted ones back', async () => {
    // (a player report: a build at its Min ER still showed Bursts waiting; the Skill's particles land
    // after the next Burst, so the first rotation's Burst has none and the counted ones one each)
    database.teams.set(teamId, { fightSettings: { fullEnergy: true } })
    const text = 'Bennett Q W14 -> Sucrose N1 -> Bennett E'
    const replay = teamRotationEnergy({
      ...playArgs,
      text,
      saved: { opener: '', timing: playArgs.timing, frameData: {} },
    })!
    const settings = withRotationEnergy(
      {
        ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
        enemyParticles: 0,
        method: 'timed',
      },
      MEMBERS,
      replay.energy
    )
    const target = calculateEnergyRecharge(MEMBERS, settings).targets.Bennett!
    expect(Number.isFinite(target)).toBe(true)
    const played = (await replayWithEnergy(
      { ...playArgs, text, opener: '' },
      { settings, er: { Bennett: target / 100, Sucrose: 1 }, empty: false },
      () => false
    ))!
    const casts = played.gauges.Bennett!.casts
    expect(played.waits).toEqual({})
    expect(casts[1].short).toBeGreaterThan(1)
    // (a source typed by hand puts the calculator on the rotation average: no timed Energy then)
    expect(energyUntimed(settings, MEMBERS)).toBeUndefined()
    const typed = {
      ...settings,
      members: {
        ...settings.members,
        Bennett: { ...settings.members.Bennett!, edited: ['skillUses'] },
      },
    } as typeof settings
    expect(energyUntimed(typed, MEMBERS)).toBe('editedSources')
    expect(casts.slice(2).every((c) => c.short < 0.05)).toBe(true)
  })

  it.each([
    2, 3,
  ])('checks and holds the Bursts of the same counted rotations with a Burst every %i rotations', async (n) => {
    // (the steady pace with a Burst every Nth rotation plays 4 written rotations, the last 2
    // counted; every 3rd or rarer, a whole cycle after the same 2: the ER trace and the energy
    // replay's held Bursts start at the first counted one, as the damage does)
    database.teams.set(teamId, { fightSettings: { fullEnergy: true } })
    const text = 'Bennett E Q W10 -> Sucrose E Q W10'
    const burstEvery = { Bennett: n, Sucrose: 1 }
    const counted = n >= 3 ? n : 2
    const replay = teamRotationEnergy({
      ...playArgs,
      text,
      burstEvery,
      saved: { opener: '', timing: playArgs.timing, frameData: {} },
    })!
    const settings = withRotationEnergy(
      {
        ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
        enemyParticles: 0,
        method: 'timed',
      },
      MEMBERS,
      replay.energy
    )
    const trace = settings.timeline!.rotation!
    const sucroseCounted = trace.events.filter(
      (e) =>
        e.kind === 'burst' &&
        e.character === 'Sucrose' &&
        e.frame >= trace.countedFrom!
    )
    expect(sucroseCounted).toHaveLength(counted)
    const targets = calculateEnergyRecharge(MEMBERS, settings).targets
    const er = (k: CharacterKey) =>
      Number.isFinite(targets[k]) ? (targets[k] ?? 100) / 100 : 5
    const played = (await replayWithEnergy(
      { ...playArgs, text, opener: '', burstEvery },
      {
        settings,
        er: { Bennett: er('Bennett'), Sucrose: er('Sucrose') },
        empty: false,
      },
      () => false
    ))!
    expect(played.waits).toEqual({})
    const starts = played.played.sim!.rotationStarts!
    expect(starts).toHaveLength(2 + counted)
  })

  it('checks an optional Burst every 2nd of the first 4 from no Energy where the counted play has it', () => {
    // (a player report: from no Energy, "First 4 rotations" left every optional Burst out of its
    // ER play, so a "Q?" every 2nd the damage counted in rotations 1 and 3 read 100% Min ER; only
    // the first rotation, played without its Bursts, can't afford one)
    database.teams.set(teamId, { fightSettings: { fullEnergy: false } })
    const text = 'Bennett E Q? W10 -> Sucrose E Q W10'
    const timing = { edits: {}, rotations: 4 }
    const replay = teamRotationEnergy({
      ...playArgs,
      text,
      burstEvery: { Bennett: 2, Sucrose: 1 },
      saved: { opener: '', timing, frameData: {} },
    })!
    const opening = replay.energy!.timeline!.opening!
    const bursts = (key: CharacterKey) =>
      opening.events.filter((e) => e.kind === 'burst' && e.character === key)
    // (rotation 1 without Bursts; Bennett's in rotation 3, Sucrose's in rotations 2–4)
    expect(bursts('Bennett')).toHaveLength(1)
    expect(bursts('Sucrose')).toHaveLength(3)
    expect(bursts('Bennett')[0].frame).toBeGreaterThan(
      bursts('Sucrose')[0].frame
    )
    const settings = withRotationEnergy(
      {
        ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
        enemyParticles: 0,
        method: 'timed',
      },
      MEMBERS,
      replay.energy
    )
    expect(
      calculateEnergyRecharge(MEMBERS, settings).targets.Bennett
    ).toBeGreaterThan(100)
  })

  it('counts the first rotation alone as one rotation with a Burst every 2nd, its Bursts paid by the full start', () => {
    // (a player report: "First rotation" still asked for ER: it played and counted the whole
    // 2-rotation loop, and the optional Burst's cadence read as undecided)
    database.teams.set(teamId, { fightSettings: { fullEnergy: true } })
    const text = 'Bennett E Q? -> Sucrose E Q'
    const timing = { edits: {}, rotations: 1 }
    const burstEvery = { Bennett: 2, Sucrose: 1 }
    const played = simulateWritten({
      ...playArgs,
      timing,
      text,
      opener: '',
      burstEvery,
    })!
    expect(played.fromStart).toBe(1)
    expect(
      played
        .sim!.actions.filter((a) => a.text === 'Q')
        .map((a) => a.characterKey)
    ).toEqual(['Sucrose'])
    const replay = teamRotationEnergy({
      ...playArgs,
      text,
      burstEvery,
      saved: { opener: '', timing, frameData: {} },
    })!
    const settings = withRotationEnergy(
      {
        ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
        enemyParticles: 0,
        method: 'timed',
      },
      MEMBERS,
      replay.energy
    )
    expect(timedEnergyStatus(MEMBERS, settings)).toBe('ready')
    expect(calculateEnergyRecharge(MEMBERS, settings).targets).toEqual({
      Bennett: 100,
      Sucrose: 100,
    })
  })

  it('plays a Burst every 2nd of the first 4 in every 2nd copy when the opener is one of them', () => {
    // (a player report: First 4 with the opener counted read Columbina's "Q?" as every 4th, one
    // Burst in the 3 copies, and her Min ER fell to 100%: the cadence counts the opener, the
    // copies don't)
    database.teams.set(teamId, { fightSettings: { fullEnergy: true } })
    const text = 'Bennett E Q? W16 -> Sucrose E Q'
    const opener = 'Bennett E W16 -> Sucrose E'
    const timing = { edits: {}, rotations: 4, countOpener: true }
    // (its cooldown allows it every rotation: every 2nd is set, as on its Burst chip)
    const replay = teamRotationEnergy({
      ...playArgs,
      text,
      burstEvery: { Bennett: 2, Sucrose: 1 },
      saved: { opener, timing, frameData: {} },
    })!
    const every = replay.energy!.members.Bennett!.burstEvery!
    expect(every).toBeGreaterThan(1.5)
    expect(every).toBeLessThan(3)
    const played = simulateWritten({
      ...playArgs,
      timing,
      text,
      opener,
      burstEvery: { Bennett: every, Sucrose: 1 },
    })!
    const bursts = (key: CharacterKey) =>
      played.sim!.actions.filter(
        (a) => /^Q\??$/.test(a.text) && a.characterKey === key
      ).length
    expect(bursts('Sucrose')).toBe(3)
    expect(bursts('Bennett')).toBe(2)
  })

  it('numbers the actions of every rotation a Burst every 2nd plays by their written step', () => {
    // (a player report: with a Burst every 2nd rotation, the second copy's actions showed as
    // automatic entries on the timeline: their numbers ran past the written rotation)
    const text = 'Bennett E Q? -> Sucrose E Q'
    for (const timing of [{ edits: {} }, { edits: {}, rotations: 2 }]) {
      const played = simulateWritten({
        ...playArgs,
        timing,
        text,
        opener: '',
        burstEvery: { Bennett: 2, Sucrose: 1 },
      })!
      const written = flatActions(played.rotation)
      // (the counted rotations: the steady pace's last 2, or the first 2)
      const sim = played.counted?.sim ?? played.sim!
      const own = sim.actions.filter((a) => a.index !== undefined)
      expect(own.length).toBeGreaterThan(written.length)
      for (const a of own) {
        expect(written[a.index!]?.characterKey).toBe(a.characterKey)
        expect(written[a.index!]?.action.text).toBe(a.text)
      }
    }
  })

  it('uses the KQM tab’s custom enemy and preserves the timed requirements in saved settings', () => {
    database.teams.set(teamId, { fightSettings: { fullEnergy: true } })
    const teamOpt = {
      ...initTeamOpt(),
      kqm: {
        ...defaultTeamOptKqm,
        enemy: { enemyOverride: {}, fightSettings: { fullEnergy: false } },
      },
    }
    const replay = writtenKqmReplay({
      ...playArgs,
      teamOpt,
      text: 'Bennett E W6 E W2 Q W12 -> Sucrose N1',
      opener: 'Bennett E W2 Q',
      frameData: {},
    })!({ constellations: {}, gear: {}, overrides: {} })
    const calculator = withRotationEnergy(
      {
        ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
        method: 'timed',
      },
      MEMBERS,
      replay.energy
    )
    const restored = validateTeamOpt({
      ...teamOpt,
      kqm: { ...teamOpt.kqm, energyCalculator: calculator },
    })
    expect(restored?.kqm?.energyCalculator?.method).toBe('timed')
    expect(restored?.kqm?.energyCalculator?.opening?.length).toBeGreaterThan(0)
    expect(
      restored?.kqm?.energyCalculator?.timeline?.opening?.events
    ).toContainEqual(
      expect.objectContaining({
        kind: 'burst',
        character: 'Bennett',
        amount: 60,
      })
    )
    expect(
      calculateEnergyRecharge(MEMBERS, restored!.kqm!.energyCalculator!, {})
        .opening?.Bennett?.required
    ).toBeGreaterThan(100)
  })

  it('includes an uncounted opener in a finite encounter starting at full Energy', () => {
    database.teams.set(teamId, { fightSettings: { fullEnergy: true } })
    const replay = teamRotationEnergy({
      ...playArgs,
      text: 'Bennett Q W15 -> Sucrose N1',
      saved: {
        opener: 'Bennett Q W16',
        timing: { edits: {}, rotations: 1 },
        frameData: {},
      },
    })!
    const rotation = replay.energy.timeline?.rotation
    expect(rotation?.repeat).toBe(false)
    expect(
      rotation?.events.filter((event) => event.kind === 'burst')
    ).toHaveLength(2)
    const config = withRotationEnergy(
      {
        ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
        method: 'timed',
        enemyParticles: 0,
      },
      MEMBERS,
      replay.energy
    )
    expect(
      calculateEnergyRecharge(MEMBERS, config).tracked?.Bennett?.required
    ).toBe(Number.POSITIVE_INFINITY)
  })

  it('waits for an optional Burst’s inferred cadence and tracks it played so; one set by hand is used', () => {
    database.teams.set(teamId, { fightSettings: { fullEnergy: true } })
    const options = {
      ...playArgs,
      text: 'Bennett E W3 Q? W16 -> Sucrose N1',
      saved: { opener: '', timing: playArgs.timing, frameData: {} },
    }
    const estimate = (
      burstEvery?: Partial<Record<CharacterKey, number>>,
      calculator = defaultEnergyCalculator(MEMBERS)
    ) => {
      const replay = teamRotationEnergy({ ...options, burstEvery })!
      return withRotationEnergy(
        { ...calculator, rotationTime: replay.rotationTime, method: 'timed' },
        MEMBERS,
        replay.energy
      )
    }
    const pending = estimate({})
    expect(pending.members.Bennett?.burstEvery).toBe(2)
    expect(timedEnergyStatus(MEMBERS, pending)).toBe('pendingCadence')
    const played = estimate({ Bennett: 2 })
    expect(timedEnergyStatus(MEMBERS, played)).toBe('ready')
    // (none given: played at the cadence it measures)
    const measured = estimate()
    expect(measured.members.Bennett?.burstEvery).toBe(2)
    expect(timedEnergyStatus(MEMBERS, measured)).toBe('ready')
    const required = (settings: typeof played) =>
      calculateEnergyRecharge(MEMBERS, settings).tracked?.Bennett?.required ?? 0
    expect(required(played)).toBeGreaterThan(100)
    // (its Burst chip set to Every: counted every rotation, for more Energy)
    const everyRotation = estimate(
      { Bennett: 1 },
      updateEnergyCalcMember(
        defaultEnergyCalculator(MEMBERS),
        MEMBERS,
        'Bennett',
        {
          burstEvery: 1,
          edited: ['burstEvery'],
        }
      )
    )
    expect(everyRotation.members.Bennett?.burstEvery).toBe(1)
    expect(required(everyRotation)).toBeGreaterThan(required(played))
  })

  describe("a Burst short of Energy at the build's ER", () => {
    // (a player report: the timeline waited 13.8 s for a "Q?", and a warm-up one cast at 27/60;
    // the writer's tip: "Q?" casts only when ready, skipping instead of waiting)
    const replayAt = async (text: string) => {
      database.teams.set(teamId, { fightSettings: { fullEnergy: true } })
      const burstEvery = { Bennett: 1, Sucrose: 1 }
      const replay = teamRotationEnergy({
        ...playArgs,
        text,
        burstEvery,
        saved: { opener: '', timing: playArgs.timing, frameData: {} },
      })!
      const settings = withRotationEnergy(
        {
          ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
          enemyParticles: 0,
          method: 'timed',
        },
        MEMBERS,
        replay.energy
      )
      const played = (await replayWithEnergy(
        { ...playArgs, text, opener: '', burstEvery },
        { settings, er: { Bennett: 1, Sucrose: 5 }, empty: false },
        () => false
      ))!
      const bennett = played.played.sim!.actions.filter(
        (a) => a.characterKey === 'Bennett'
      )
      return {
        played,
        texts: bennett.map((a) => a.text),
        waits: (played.waits.Bennett ?? []).filter((w) => w > 0),
        casts: played.gauges.Bennett?.casts ?? [],
      }
    }
    it.each([
      ['Bennett E Q? W4 -> Sucrose E Q W4', undefined],
      ['Bennett E Q?/N2 W4 -> Sucrose E Q W4', 'N2'],
      ['Bennett E [Q N1]?/[N2] W4 -> Sucrose E Q W4', 'N2'],
      ['Bennett E [Q? N1 : N2] W4 -> Sucrose E Q W4', 'N2'],
      ['Bennett EQ/E W4 -> Sucrose E Q W4', undefined],
    ])('%s: left out, its fallback played, never waited for', async (text, fallback) => {
      const { played, texts, waits, casts } = await replayAt(text)
      expect(waits).toEqual([])
      expect(played.skips.Bennett?.length).toBeGreaterThan(0)
      // (every Burst cast has its Energy: none plays short, warm-up ones included)
      expect(casts.length).toBeGreaterThan(0)
      expect(casts.every((c) => c.short < 0.05)).toBe(true)
      // (a warm-up one too: the 2nd rotation's, before the counted ones)
      expect(played.skips.Bennett).toContain(1)
      if (fallback) expect(texts).toContain(fallback)
    })
    it('a Burst played as a fallback ("E?/Q") is left out too: nothing in its place', async () => {
      const { played, waits, casts } = await replayAt(
        'Bennett E E?/Q W4 -> Sucrose E Q W4'
      )
      expect(waits).toEqual([])
      expect(played.skips.Bennett?.length).toBeGreaterThan(0)
      expect(casts.every((c) => c.short < 0.05)).toBe(true)
    })
    it('a written Burst still waits for its Energy (in the counted rotations)', async () => {
      const { played, waits } = await replayAt(
        'Bennett E Q W4 -> Sucrose E Q W4'
      )
      expect(waits.length).toBeGreaterThan(0)
      expect(played.skips).toEqual({})
    })
  })
})
