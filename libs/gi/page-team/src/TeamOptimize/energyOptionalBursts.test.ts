/**
 * The energy timeline at the builds' ER: a "Q?" short of Energy is left out (its fallback, a
 * ternary's ":" branch, played instead), never waited for; a written Burst waits. A Lunar team
 * from a player report, whose "Q?" waited 13.8 s and whose warm-up one cast at 27/60.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  defaultEnergyCalculator,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import {
  replayWithEnergy,
  teamBurstEvery,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { teamRotationEnergy } from './rotationReplay'

const MEMBERS: CharacterKey[] = ['Columbina', 'Linnea', 'Illuga', 'Zibai']
const ER = { Columbina: 1.44, Linnea: 1.3, Illuga: 2.095, Zibai: 1.1 }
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

describe('a Lunar team’s optional Bursts in the energy timeline', () => {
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
    members: teamOptMembers(database, teamId),
    database: database as never,
    teamId,
    gender: 'F' as const,
    openerWarning: (w: string) => w,
  }
  const replayAt = async (
    text: string,
    cadence: Partial<Record<CharacterKey, number>> = {},
    er: Partial<Record<CharacterKey, number>> = ER,
    timing: {
      edits: Record<string, never>
      rotations?: number
    } = playArgs.timing
  ) => {
    const replay = teamRotationEnergy({
      ...playArgs,
      timing,
      text,
      saved: { opener: '', timing, frameData: {} },
    })!
    const settings = withRotationEnergy(
      {
        ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
        method: 'timed',
      },
      MEMBERS,
      replay.energy
    )
    // (as the tab plays its saved calculator)
    const burstEvery = {
      ...teamBurstEvery({
        ...initTeamOpt(),
        energySource: 'calculator',
        energyCalculator: settings,
      }),
      ...cadence,
    }
    const played = (await replayWithEnergy(
      { ...playArgs, timing, text, opener: '', burstEvery },
      { settings, er: er as typeof ER, empty: false },
      () => false
    ))!
    const texts = (k: CharacterKey) =>
      played.played
        .sim!.actions.filter((a) => a.characterKey === k)
        .map((a) => a.text)
    return { played, texts }
  }

  it('infers a "Q?" and a "Q/tE" every 2nd and a written Q every rotation (a player report)', () => {
    const text =
      'Columbina E Q? -> Linnea Q/tE -> Illuga QE -> Zibai E 2[N4E] Q N1E N4E'
    // (no cadence given: played at the one it measures, as Automatic ER works it out)
    const replay = teamRotationEnergy({
      ...playArgs,
      text,
      saved: { opener: '', timing: playArgs.timing, frameData: {} },
    })!
    const settings = withRotationEnergy(
      {
        ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
        method: 'timed',
      },
      MEMBERS,
      replay.energy
    )
    expect(
      Object.fromEntries(
        MEMBERS.map((m) => [m, settings.members[m]?.burstEvery])
      )
    ).toEqual({ Columbina: 2, Linnea: 2, Illuga: 1, Zibai: 1 })
  }, 120_000)

  it('a "Q?" played every rotation is left out when short: no wait, every cast paid for', async () => {
    const { played } = await replayAt(
      'Columbina E Q? -> Linnea tE/Q -> Illuga QE -> Zibai E 2[N4E] [Q? N1 E : N4 E] N4E',
      { Columbina: 1 }
    )
    expect(played.waits.Columbina ?? []).toEqual([])
    expect(played.skips.Columbina?.length).toBeGreaterThan(0)
    for (const k of ['Columbina', 'Zibai'] as const)
      expect(played.gauges[k]!.casts.every((c) => c.short < 0.05)).toBe(true)
  }, 120_000)

  it('a ternary short of its Burst plays its ":" branch', async () => {
    const { played, texts } = await replayAt(
      'Columbina E Q? -> Linnea tE/Q -> Illuga QE -> Zibai E 2[N4E] [Q? N1 E : N4 E] N4E',
      { Zibai: 1 }
    )
    expect(played.waits.Zibai ?? []).toEqual([])
    expect(played.skips.Zibai?.length).toBeGreaterThan(0)
    // (the rotations without the Burst: its N4 E, not Q N1 E)
    const zibai = texts('Zibai').join(' ')
    expect(zibai).toContain('Q? N1 E')
    expect(zibai.split('Q?').length - 1).toBeLessThan(
      played.played.sim!.rotationStarts!.length
    )
  }, 120_000)

  it('a written "Q" short of Energy waits for it, in the counted rotations', async () => {
    const { played } = await replayAt(
      'Columbina E Q? -> Linnea tE/Q -> Illuga QE -> Zibai E 2[N4E] QN1E N4E'
    )
    expect((played.waits.Zibai ?? []).some((w) => w > 0)).toBe(true)
    expect(played.skips.Zibai).toBeUndefined()
  }, 120_000)

  it('a "Q?1" short of Energy waits for it up to that long, one it would not have in time is left out at once', async () => {
    const at = (wait: string) =>
      replayAt(
        `Columbina E Q? -> Linnea tE/Q -> Illuga QE -> Zibai E 2[N4E] [Q?${wait} N1 E : N4 E] N4E`,
        { Zibai: 1 }
      )
    const [long, short, none] = [await at('1'), await at('0.1'), await at('')]
    const waits = (run: typeof long) =>
      (run.played.waits.Zibai ?? []).filter((w) => w > 0)
    expect(waits(long).length).toBeGreaterThan(0)
    expect(Math.max(...waits(long))).toBeLessThanOrEqual(60)
    expect(long.played.skips.Zibai ?? []).toEqual([])
    expect(long.played.gauges.Zibai!.casts.every((c) => c.short < 0.05)).toBe(
      true
    )
    expect(waits(short)).toEqual([])
    expect(short.played.skips.Zibai?.length).toBeGreaterThan(0)
    expect(waits(none)).toEqual([])
    expect(none.played.skips.Zibai?.length).toBeGreaterThan(0)
  }, 240_000)

  it('a "[Q? N1:N4]" is inferred every 2nd; set to Every on its chip, it plays every rotation with Energy for it, the first 6 counted (a player report)', async () => {
    const text =
      'Columbina E Q? -> Linnea tE/Q -> Illuga QE -> Zibai E 2[N4E] [Q? N1:N4] E N4E'
    const at = (cadence: Partial<Record<CharacterKey, number>>) =>
      replayAt(
        text,
        cadence,
        { ...ER, Zibai: 1.7 },
        { edits: {}, rotations: 6 }
      )
    const bursts = (run: Awaited<ReturnType<typeof at>>) =>
      run.texts('Zibai').filter((t) => t === 'Q?').length
    // (6 rotations counted: forced, the Burst in each; inferred, in every other, N4 in the rest)
    const forced = await at({ Zibai: 1 })
    expect(forced.played.skips.Zibai ?? []).toEqual([])
    expect(bursts(forced)).toBe(6)
    const inferred = await at({})
    expect(bursts(inferred)).toBe(3)
  }, 240_000)
})
