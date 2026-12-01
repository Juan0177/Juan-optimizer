// @vitest-environment jsdom
/**
 * An automatic opener omits Bursts. A written opener can require a Burst at a particular time.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  calculateEnergyRecharge,
  defaultEnergyCalculator,
  solverEnergyTargets,
  timedEnergyStatus,
  UNREACHABLE_OPENING_ER,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import {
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

  const estimate = (
    opener: string,
    fullEnergy: boolean,
    method?: 'average' | 'timed'
  ) => {
    database.teams.set(teamId, { fightSettings: { fullEnergy } })
    const replay = teamRotationEnergy({
      ...playArgs,
      text: 'Bennett E W6 E W2 Q W12 -> Sucrose N1',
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
    const startFull = estimate('Bennett E W2 Q', true, method)
    const startEmpty = estimate('Bennett E W2 Q', false, method)
    expect(startFull.opening).toBeUndefined()
    expect(startEmpty.opening?.Bennett?.castTime).toBeGreaterThan(2)
    expect(startEmpty.opening?.Bennett?.required).toBeGreaterThan(
      startFull.targets.Bennett!
    )
    expect(startEmpty.targets.Bennett).toBeGreaterThan(
      startFull.targets.Bennett!
    )
  })

  it.each([
    'average',
    'timed',
  ] as const)('requires timely particles and supports the alternative action with %s ER', (method) => {
    const tooEarly = estimate('Bennett E Q', false, method)
    expect(tooEarly.opening?.Bennett?.required).toBe(Number.POSITIVE_INFINITY)
    expect(tooEarly.targets.Bennett).toBeUndefined()
    expect(solverEnergyTargets(tooEarly).Bennett).toBe(UNREACHABLE_OPENING_ER)
    const fallback = estimate('Bennett E Q/N1 W2', false, method)
    expect(fallback.targets.Bennett).toBeGreaterThanOrEqual(100)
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

  it('waits for an optional Burst’s inferred cadence and tracks it after replay', () => {
    database.teams.set(teamId, { fightSettings: { fullEnergy: true } })
    const options = {
      ...playArgs,
      text: 'Bennett E W3 Q? W16 -> Sucrose N1',
      saved: { opener: '', timing: playArgs.timing, frameData: {} },
    }
    const estimate = (burstEvery?: { Bennett: number }) => {
      const replay = teamRotationEnergy({ ...options, burstEvery })!
      return withRotationEnergy(
        {
          ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
          method: 'timed',
        },
        MEMBERS,
        replay.energy
      )
    }
    const pending = estimate()
    expect(pending.members.Bennett?.burstEvery).toBe(2)
    expect(timedEnergyStatus(MEMBERS, pending)).toBe('pendingCadence')
    const played = estimate({ Bennett: 2 })
    expect(timedEnergyStatus(MEMBERS, played)).toBe('ready')
    expect(
      calculateEnergyRecharge(MEMBERS, played).tracked?.Bennett?.required
    ).toBeGreaterThan(100)
  })
})
