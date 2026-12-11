/**
 * The writer's Burst chips say a cadence in the written rotation's copies. The ER calculator counts
 * it per counted rotation, and an opener counted from the start is one of them: an opener with no
 * Burst made a Burst written in every rotation read "Every 2nd" (a player report).
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  automaticEnergyCalculator,
  defaultEnergyCalculator,
  timedEnergyStatus,
} from '@genshin-optimizer/engine/energy'
import {
  simulateWritten,
  teamOptMembers,
  writtenCopyShare,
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
    const measured = teamRotationEnergy({
      ...playArgs,
      timing,
      text: TEXT,
      saved: { opener: OPENER, timing, frameData: {} },
    })!.energy.members
    const share = writtenCopyShare(timing, true)
    return Object.fromEntries(
      (['Danica', 'Anastasya'] as const).map((k) => [
        k,
        {
          counted: measured[k]!.burstEvery!,
          chip: Math.round(measured[k]!.burstEvery! * share),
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
    const share = writtenCopyShare(timing, true)
    // ("Every 2nd" on Danica's chip: stored per counted rotation, as the calculator counts it)
    const played = simulateWritten({
      ...playArgs,
      timing,
      text: TEXT,
      opener: OPENER,
      burstEvery: { Danica: 2 / share },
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
