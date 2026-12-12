/**
 * The writer's Burst chips say a cadence in the written rotation's copies. The ER calculator counts
 * it per counted rotation, and an opener counted from the start is one of them: an opener with no
 * Burst made a Burst written in every rotation read "Every 2nd" (a player report).
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  automaticEnergyCalculator,
  calculateEnergyRecharge,
  defaultEnergyCalculator,
  timedEnergyStatus,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import {
  replayWithEnergy,
  simulateWritten,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { teamRotationEnergy } from './rotationReplay'

const MEMBERS: CharacterKey[] = ['Mitya', 'Danica', 'Odette', 'Anastasya']
const TEXT =
  'Mitya E -> Danica Q -> Odette E E -> Anastasya hE N3D Q N5E N3E N3E'
const OPENER = 'Mitya E -> Danica E -> Odette E E -> Anastasya hE 3[N5 D] N5 N3'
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

describe('a Burst chip’s cadence, with the opener counted', () => {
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
  database.teams.set(teamId, { fightSettings: { fullEnergy: true } })
  const playArgs = {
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
    members: teamOptMembers(database, teamId),
    database: database as never,
    teamId,
    gender: 'F' as const,
    openerWarning: (w: string) => w,
  }
  /** Automatic ER's cadence for the first `rotations` (the opener one of them), as the chip says it */
  const chips = (rotations: number) => {
    const timing = { edits: {}, rotations, countOpener: true }
    const energy = teamRotationEnergy({
      ...playArgs,
      timing,
      text: TEXT,
      saved: { opener: OPENER, timing, frameData: {} },
    })!.energy
    const traceCadence =
      energy.timeline?.rotation?.cadence ?? energy.timeline?.opening?.cadence
    return Object.fromEntries(
      (['Danica', 'Anastasya'] as const).map((k) => [
        k,
        {
          counted: energy.members[k]!.burstEvery!,
          chip: Math.round(traceCadence?.[k] ?? energy.members[k]!.burstEvery!),
        },
      ])
    )
  }

  it('reads a Burst written in every rotation as Every, the opener without it one of the counted (a player report)', () => {
    const first2 = chips(2)
    // (the calculator's: one Burst in the 2 counted rotations, the Energy of both for it)
    expect(first2.Danica.counted).toBe(2)
    expect(first2.Anastasya.counted).toBe(2)
    expect(first2.Danica.chip).toBe(1)
    expect(first2.Anastasya.chip).toBe(1)
    const first4 = chips(4)
    expect(first4.Danica.chip).toBe(1)
    expect(first4.Anastasya.chip).toBe(1)
  }, 120_000)

  it('plays a cadence set on the chip in the written rotation’s copies', () => {
    const timing = { edits: {}, rotations: 4, countOpener: true }
    // ("Every 2nd" on Danica's chip: stored as the cadence in the written rotation's copies)
    const played = simulateWritten({
      ...playArgs,
      timing,
      text: TEXT,
      opener: OPENER,
      burstEvery: { Danica: 2 },
    })!
    const bursts = (key: CharacterKey) =>
      played.sim!.actions.filter(
        (a) => a.text === 'Q' && a.characterKey === key
      ).length
    // (the opener has none; the 3 copies: Danica's in the 1st and 3rd, Anastasya's in each)
    expect(bursts('Danica')).toBe(2)
    expect(bursts('Anastasya')).toBe(3)
  }, 120_000)

  it('plays a chip’s cadence when the tab works out Automatic ER, so Timed ER can check it (a sweep finding)', () => {
    const timing = { edits: {}, rotations: 4 }
    const play = (fixed?: { Danica: number }) =>
      teamRotationEnergy({
        ...playArgs,
        timing,
        text: TEXT,
        saved: { opener: '', timing, frameData: {} },
        fixed,
      })!
    expect(play().energy.members.Danica!.burstEvery).toBe(1)
    const { energy, rotationTime } = play({ Danica: 2 })
    expect(energy.members.Danica!.burstEvery).toBe(2)
    expect(energy.timeline?.rotation?.cadence?.Danica).toBe(2)
    // (the chip's cadence, set by hand: the calculator times it, not the rotation average)
    const saved = defaultEnergyCalculator(MEMBERS, rotationTime)
    saved.members.Danica = {
      ...saved.members.Danica!,
      burstEvery: 2,
      edited: ['burstEvery'],
    }
    const calculator = automaticEnergyCalculator(
      MEMBERS,
      saved,
      rotationTime,
      'Mitya',
      {},
      energy
    )
    expect(timedEnergyStatus(MEMBERS, calculator)).toBe('ready')
  }, 120_000)
})

describe('Every 2nd cadence after an opener (Columbina Lunar-Crystallize report)', () => {
  const LUNAR: CharacterKey[] = ['Columbina', 'Linnea', 'Zibai', 'Illuga']
  const ROTATION =
    'Linnea E -> Columbina E Q? -> Illuga Q E -> Zibai E N1 Q N4 E N4 E N4 E N4 E'
  const NO_Q_OPENER =
    'Linnea E -> Columbina E -> Illuga E -> Zibai E N1 Q N4 E N4 E N4 E N4 E'
  const WITH_Q_OPENER =
    'Linnea E -> Columbina E Q -> Illuga Q E -> Zibai E N1 Q N4 E N4 E N4 E N4 E'
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of LUNAR)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: key === 'Illuga' ? 6 : 0,
    })
  const ids = LUNAR.map((k) => database.teamChars.new(k))
  const teamId = database.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  const baseArgs = {
    frameData: {},
    team: {
      members: LUNAR,
      constellations: { Columbina: 0, Linnea: 0, Zibai: 0, Illuga: 6 },
      elements: Object.fromEntries(
        LUNAR.map((m) => [m, getCharEle(m)])
      ) as never,
      gear: {},
    },
    names: LUNAR.map((characterKey) => ({
      characterKey,
      name: characterKey,
    })),
    members: teamOptMembers(database, teamId),
    database: database as never,
    teamId,
    gender: 'F' as const,
    openerWarning: (w: string) => w,
  }
  const burstRotations = (
    sim: NonNullable<ReturnType<typeof simulateWritten>>['sim'],
    key: CharacterKey
  ) => {
    const starts = sim!.rotationStarts ?? []
    return sim!.actions
      .filter((a) => a.characterKey === key && a.frameKey?.startsWith('burst'))
      .map((a) => starts.filter((s) => s <= a.start).length)
  }

  it('waits 2 rotations from 0 Energy when a counted opener skips Columbina Q (First 6 rotations)', async () => {
    database.teams.set(teamId, { fightSettings: { fullEnergy: false } })
    const timing = { edits: {}, rotations: 6, countOpener: true }
    const { energy, rotationTime } = teamRotationEnergy({
      ...baseArgs,
      text: ROTATION,
      saved: { opener: NO_Q_OPENER, timing, frameData: {} },
    })!
    // Copy cadence stays Every 2nd (not Every 3rd from 6/2)
    expect(energy.timeline?.opening?.cadence?.Columbina).toBe(2)
    expect(energy.timeline?.opening?.cadence?.Illuga).toBe(1)
    expect(energy.timeline?.opening?.cadence?.Zibai).toBe(1)
    const calc = withRotationEnergy(
      {
        ...defaultEnergyCalculator(LUNAR, rotationTime),
        enemyParticles: 0,
        method: 'timed',
      },
      LUNAR,
      energy
    )
    expect(timedEnergyStatus(LUNAR, calc)).toBe('ready')
    const targets = calculateEnergyRecharge(LUNAR, calc, {}).targets
    // 2 full rotations of charging from 0 Energy (~157% ER, not ~333% from bursting in rot 2)
    expect(targets.Columbina).toBeLessThan(180)
    expect(targets.Columbina).toBeGreaterThan(130)
    const played = simulateWritten({
      ...baseArgs,
      timing,
      text: ROTATION,
      opener: NO_Q_OPENER,
      burstEvery: energy.timeline?.opening?.cadence,
    })!
    expect(played.sim!.rotationStarts).toHaveLength(6)
    expect(burstRotations(played.sim, 'Columbina')).toEqual([3, 5])
    const replayed = (await replayWithEnergy(
      {
        ...baseArgs,
        timing,
        text: ROTATION,
        opener: NO_Q_OPENER,
        burstEvery: energy.timeline?.opening?.cadence,
      },
      {
        settings: calc,
        er: Object.fromEntries(
          LUNAR.map((k) => [k, (targets[k] ?? 100) / 100])
        ),
        empty: true,
      },
      () => false
    ))!
    expect(replayed.waits.Columbina ?? []).toEqual([])
    expect(replayed.skips.Columbina ?? []).toEqual([])
    expect(burstRotations(replayed.played.sim, 'Columbina')).toEqual([3, 5])
  }, 120_000)

  it('does not burst in rotations 1 and 2 back-to-back when the opener already casts Columbina Q', () => {
    database.teams.set(teamId, { fightSettings: { fullEnergy: true } })
    for (const timing of [
      { edits: {}, rotations: 6, countOpener: true },
      { edits: {} },
    ]) {
      const { energy, rotationTime } = teamRotationEnergy({
        ...baseArgs,
        text: ROTATION,
        saved: { opener: WITH_Q_OPENER, timing, frameData: {} },
      })!
      const cadence = energy.timeline?.rotation?.cadence
      expect(cadence?.Columbina).toBe(2)
      const calc = withRotationEnergy(
        {
          ...defaultEnergyCalculator(LUNAR, rotationTime),
          enemyParticles: 0,
          method: 'timed',
        },
        LUNAR,
        energy
      )
      expect(timedEnergyStatus(LUNAR, calc)).toBe('ready')
      const targets = calculateEnergyRecharge(LUNAR, calc, {}).targets
      // 2 rotations between bursts (~144% ER, not ~298% from bursting in 1st and 2nd)
      expect(targets.Columbina).toBeLessThan(170)
      if (timing.rotations) {
        const played = simulateWritten({
          ...baseArgs,
          timing,
          text: ROTATION,
          opener: WITH_Q_OPENER,
          burstEvery: cadence,
        })!
        expect(played.sim!.rotationStarts).toHaveLength(6)
        expect(burstRotations(played.sim, 'Columbina')).toEqual([1, 3, 5])
      }
    }
  }, 120_000)

  it('still bursts in rotation 2 when starting at full Energy with an opener that skips Q', () => {
    database.teams.set(teamId, { fightSettings: { fullEnergy: true } })
    const timing = { edits: {}, rotations: 6, countOpener: true }
    const { energy, rotationTime } = teamRotationEnergy({
      ...baseArgs,
      text: ROTATION,
      saved: { opener: NO_Q_OPENER, timing, frameData: {} },
    })!
    const cadence = energy.timeline?.rotation?.cadence
    expect(cadence?.Columbina).toBe(2)
    const played = simulateWritten({
      ...baseArgs,
      timing,
      text: ROTATION,
      opener: NO_Q_OPENER,
      burstEvery: cadence,
    })!
    expect(burstRotations(played.sim, 'Columbina')).toEqual([2, 4, 6])
    const calc = withRotationEnergy(
      {
        ...defaultEnergyCalculator(LUNAR, rotationTime),
        enemyParticles: 0,
        method: 'timed',
      },
      LUNAR,
      energy
    )
    expect(
      calculateEnergyRecharge(LUNAR, calc, {}).targets.Columbina
    ).toBeLessThan(170)
  }, 120_000)
})
