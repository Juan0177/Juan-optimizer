/**
 * The steady pace with a Burst every Nth rotation: 4 written rotations played, the last 2 counted,
 * as without one (a player report: with a "Q?" every 2nd, Steady DPS played 8 rotations and
 * counted 5–8 under a "rot 3–4" label, and its Min ER differed from the first 4 rotations' for
 * the same play); a Burst every 3rd counted over a whole cycle of it after the same warm-up
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { SimulationResult } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { teamOptMembers } from '../../members'
import { simulateWrittenWithPlay } from '../../writtenPlay'
import type { WrittenOptions } from '../../writtenRotation'
import {
  parseFrameData,
  parseTiming,
  simTeamOf,
  simulateWritten,
} from '../../writtenRotation'

const members: CharacterKey[] = ['Bennett', 'Xiangling']
// (longer than Bennett's Burst cooldown: his Burst is never skipped as played)
const text = 'Bennett E Q -> Xiangling E Q -> Bennett N1 -> Xiangling N2 W8'

function playArgs(
  burstEvery: Partial<Record<CharacterKey, number>>,
  more: Partial<WrittenOptions> = {}
): WrittenOptions {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of members)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
  const teamId = database.teams.new({
    loadoutData: members.map((k) => ({
      teamCharId: database.teamChars.new(k),
    })) as LoadoutDatum[],
  })
  const teamMembers = teamOptMembers(database, teamId)
  return {
    text,
    opener: '',
    timing: parseTiming(null),
    frameData: parseFrameData(null),
    team: simTeamOf(teamMembers, database),
    names: members.map((characterKey) => ({
      characterKey,
      name: characterKey,
    })),
    members: teamMembers,
    database,
    teamId,
    gender: 'F',
    openerWarning: (w) => w,
    burstEvery,
    ...more,
  }
}

/** The rotations (1 based) Bennett's Burst plays in */
const bennettBursts = (sim: SimulationResult) => {
  const starts = sim.rotationStarts ?? []
  return sim.actions
    .filter((a) => a.characterKey === 'Bennett' && a.text === 'Q')
    .map((a) => starts.filter((s) => s <= a.start).length)
}

describe('the steady pace with a Burst every Nth rotation', () => {
  it('plays 4 written rotations and counts the last 2, a Burst every 2nd in rotations 1 and 3', () => {
    const whole = simulateWritten(playArgs({ Bennett: 2 }, { keep: 'play' }))!
    expect(whole.counted?.sim.rotationStarts).toHaveLength(4)
    expect(bennettBursts(whole.counted!.sim)).toEqual([1, 3])
    const steady = simulateWritten(playArgs({ Bennett: 2 }))!
    expect(steady.counted?.rotations).toBe(2)
    expect(steady.countedRotations).toBe(2)
    expect(steady.counted?.sim.rotationStarts).toHaveLength(2)
    expect(bennettBursts(steady.counted!.sim)).toEqual([1])
    // (the timeline's: the last of them, as with every Burst every rotation)
    expect(steady.sim?.rotationStarts).toHaveLength(1)
  })

  it('plays the same 4 rotations as "First 4 rotations" does', () => {
    const steady = simulateWritten(playArgs({ Bennett: 2 }, { keep: 'play' }))!
    const first4 = simulateWritten(
      playArgs({ Bennett: 2 }, { timing: { edits: {}, rotations: 4 } })
    )!
    expect(first4.fromStart).toBe(4)
    expect(steady.counted!.sim.frames).toBe(first4.sim!.frames)
    expect(bennettBursts(first4.sim!).length).toBe(2)
  })

  it('counts a Burst every 3rd over a whole cycle after the same 2 rotations: 5 played, 3–5', () => {
    const whole = simulateWritten(playArgs({ Bennett: 3 }, { keep: 'play' }))!
    expect(whole.counted?.sim.rotationStarts).toHaveLength(5)
    expect(bennettBursts(whole.counted!.sim)).toEqual([1, 4])
    const steady = simulateWritten(playArgs({ Bennett: 3 }))!
    expect(steady.counted?.rotations).toBe(3)
    expect(bennettBursts(steady.counted!.sim)).toEqual([2])
  })

  it('plays a written opener before them as a setup, then the same 4', () => {
    const whole = simulateWritten(
      playArgs(
        { Bennett: 2 },
        { keep: 'play', opener: 'Bennett E -> Xiangling E' }
      )
    )!
    const starts = whole.counted!.sim.rotationStarts!
    expect(starts).toHaveLength(4)
    expect(starts[0]).toBeGreaterThan(0)
    expect(bennettBursts(whole.counted!.sim)).toEqual([1, 3])
  })

  it('counts KQM’s play (4 in a row, the last 2) the same way', () => {
    const kqm = simulateWritten(
      playArgs({ Bennett: 2 }, { repeats: 4, keep: 'last2', samples: 32 })
    )!
    expect(kqm.countedRotations).toBe(2)
    expect(kqm.sim?.rotationStarts).toHaveLength(2)
    expect(bennettBursts(kqm.sim!)).toEqual([1])
  })

  it('plays once for its damage and its energy, as two plays do', () => {
    const args = playArgs(
      { Bennett: 2 },
      { repeats: 4, keep: 'last2', samples: 4 }
    )
    const { played, play } = simulateWrittenWithPlay(args)
    expect(play?.rotationStarts).toHaveLength(4)
    const { own: _a, ...once } = played!
    const { own: _b, ...apart } = simulateWritten(args)!
    expect(once).toEqual(apart)
  })

  it('leaves the play without a Burst every Nth rotation as it was: 4 repeats', () => {
    const whole = simulateWritten(playArgs({}, { keep: 'play' }))!
    expect(whole.counted?.sim.rotationStarts).toHaveLength(4)
    expect(bennettBursts(whole.counted!.sim)).toEqual([1, 2, 3, 4])
    expect(whole.loops).toBe(1)
  })
})

it('round-trips legacy character edits, per-swing hitlag and travel and ignores malformed overrides', () => {
  const data = {
    Anastasya: {
      normal1: { frames: 51, hitDelay: 4, framesInto: { dash: 34 } },
      'normal3@honor': { hitlag: { '0.0': 0, '1.1': 4 } },
    },
    Vodyanitsa: {
      'charged@afterE': { travel: 5 },
      particles: { travel: 77 },
    },
  }
  expect(parseFrameData(JSON.stringify(data))).toEqual(data)
  expect(
    parseFrameData(
      JSON.stringify({
        Anastasya: {
          normal1: {
            travel: -1,
            frames: 41,
            hitlag: { '0.0': 80, '3.0': '3', wrong: 1 },
          },
          particles: { frames: 20, travel: 601 },
        },
      })
    )
  ).toEqual({ Anastasya: { normal1: { frames: 41 } } })
})
