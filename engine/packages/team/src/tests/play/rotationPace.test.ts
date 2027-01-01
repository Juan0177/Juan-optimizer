/**
 * The rotations counted from a fight's start: the first waits for no cooldown, so the average of
 * all is no rotation anyone plays (a player report: Hu Tao with Yelan at less than Yelan's Burst
 * cooldown)
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { RotationTimingSettings } from '@genshin-optimizer/engine/sim'
import { rotationWaits } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { joinedKqmPlay, kqmPlayParts } from '../../kqmPlayed'
import { writtenKqmReplay } from '../../kqmReplay'
import { teamOptMembers } from '../../members'
import { rotationPace, writtenPace } from '../../rotationPace'
import { writtenTeamReplay } from '../../teamReplay'
import {
  parseFrameData,
  parseTiming,
  simTeamOf,
  simulateWritten,
  writtenWaits,
} from '../../writtenRotation'

const members: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
const text =
  'Yelan E Q N1 -> Xingqiu E Q N1 -> Zhongli hE -> HuTao E N1CJ N1CJ N1CJ N1CJ N1CJ N1CJ N1CJ N1CJ Q'
const hutao = { members, text }
const first6: RotationTimingSettings = { ...parseTiming(null), rotations: 6 }
const sum = (field: Partial<Record<CharacterKey, number>> = {}) =>
  Object.values(field).reduce((n, v) => n + v, 0)

function setup(
  timing: RotationTimingSettings,
  opener = '',
  { members, text }: { members: CharacterKey[]; text: string } = hutao
) {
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
  const names = members.map((characterKey) => ({
    characterKey,
    name: characterKey,
  }))
  const teamOpt: TeamOpt = initTeamOpt()
  return {
    database,
    teamId,
    members: teamMembers,
    names,
    teamOpt,
    gender: 'F' as const,
    text,
    opener,
    timing,
    frameData: parseFrameData(null),
  }
}
function play(timing: RotationTimingSettings, opener?: string) {
  const s = setup(timing, opener)
  return simulateWritten({
    ...s,
    team: simTeamOf(s.members, s.database),
    openerWarning: (w) => w,
  })!
}

describe('how long the rotations counted from the start take', () => {
  it('the first and the ones after it, which their average hides', () => {
    const played = play(first6)
    const { sim, rotations } = played.counted!
    const { first, loop, field } = rotationPace(sim, rotations, members)!
    const average = sim.frames / 60 / 6
    // (Yelan's Burst is back 18 s after it was used)
    expect(loop).toBeGreaterThan(18)
    expect(first).toBeLessThan(loop - 2)
    expect(average).toBeLessThan(loop)
    expect((first + 5 * loop) / 6).toBeCloseTo(average, 6)
    expect(sum(field)).toBeCloseTo(loop, 6)
    expect(writtenPace(played)).toMatchObject({ first, loop })
  })
  it('with what those wait for, which the first does not', () => {
    const played = play(first6)
    const { sim, rotations } = played.counted!
    const waited = (n = 0, w: { seconds: number }) => n + w.seconds
    const average = rotationWaits(sim, rotations).reduce(waited, 0)
    const { first, loop, waits } = writtenPace(played)!
    // (the same actions: only the waits make them longer)
    expect(waits.reduce(waited, 0)).toBeCloseTo((average * 6) / 5, 6)
    expect(writtenWaits(played)!.seconds).toBeCloseTo(loop - first, 0)
    expect(writtenWaits(played)!.waits.map((w) => w.characterKey)).toContain(
      'Yelan'
    )
  })
  it('as long as the steady pace, once the first is out', () => {
    const steady = play(parseTiming(null))
    expect(writtenPace(steady)).toBeUndefined()
    const { sim, rotations } = steady.counted!
    expect(writtenPace(play(first6))!.loop).toBeCloseTo(
      sim.frames / 60 / rotations,
      1
    )
  })
  it('a counted opener is the first, one played before the start is not', () => {
    const opener = 'Zhongli hE N1'
    const setupOnly = play({ ...first6, rotations: 3 }, opener)
    const counted = play({ ...first6, rotations: 3, countOpener: true }, opener)
    expect(writtenPace(counted)!.first).toBeLessThan(5)
    expect(writtenPace(setupOnly)!.first).toBeGreaterThan(10)
  })
  it('one rotation alone has none', () => {
    expect(writtenPace(play({ ...first6, rotations: 1 }))).toBeUndefined()
  })

  it('the replays of both tabs tell it, their average time as before', () => {
    const s = setup(first6)
    const gear = simTeamOf(s.members, s.database).gear
    const team = writtenTeamReplay(s)!({ gear, overrides: {} })
    const kqm = writtenKqmReplay(s)!({
      constellations: {},
      gear,
      overrides: {},
    })
    for (const { pace, exactTime, rotationTime, fieldTime } of [team, kqm]) {
      expect(rotationTime).toBeLessThan(pace!.loop)
      expect((pace!.first + 5 * pace!.loop) / 6).toBeCloseTo(exactTime!, 6)
      expect(sum(pace!.field)).toBeCloseTo(pace!.loop, 6)
      expect(sum(fieldTime)).toBeCloseTo(exactTime!, 6)
    }
  })
  it('a play in parts tells the same', () => {
    // (Chasca's random bullets: only a random kit's play has parts)
    const members: CharacterKey[] = ['Furina', 'Bennett', 'Chasca']
    const text = 'Furina E Q -> Bennett E Q -> Chasca E CA CA CA N2'
    const s = setup(first6, '', { members, text })
    const gear = {
      ...simTeamOf(s.members, s.database).gear,
      Furina: { weapon: 'SacrificialSword' as const, refinement: 5, sets: {} },
    }
    const input = { constellations: {}, gear, overrides: {} }
    const replay = writtenKqmReplay(s)!
    const parts = kqmPlayParts(input, members).map((part) =>
      replay({ ...input, part })
    )
    expect(parts.length).toBeGreaterThan(1)
    const rounded = (pace: object | undefined) =>
      JSON.parse(
        JSON.stringify(pace, (_, v) =>
          typeof v === 'number' ? +v.toFixed(9) : v
        )
      )
    expect(rounded(joinedKqmPlay(parts).pace)).toEqual(
      rounded(replay(input).pace)
    )
  })
})
