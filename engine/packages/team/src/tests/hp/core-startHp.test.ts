import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamFightSettings } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { teamOptMembers } from '../../members'
import type { WrittenOptions } from '../../writtenRotation'
import {
  parseFrameData,
  parseTiming,
  simTeamOf,
  simulateWritten,
} from '../../writtenRotation'

const WEAPONS: Partial<Record<CharacterKey, WeaponKey>> = {
  HuTao: 'DragonsBane',
  Xingqiu: 'SacrificialSword',
}

/** Hu Tao and Xingqiu at level 90, the team's fight settings as given, the rotation played */
function play(text: string, fightSettings?: TeamFightSettings) {
  const members = ['HuTao', 'Xingqiu'] as const
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of members) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.weapons.new({
      key: WEAPONS[key]!,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: key,
      lock: false,
    })
  }
  const teamId = database.teams.new({
    loadoutData: members.map((k) => ({
      teamCharId: database.teamChars.new(k),
    })) as LoadoutDatum[],
    ...(fightSettings && { fightSettings }),
  })
  const teamMembers = teamOptMembers(database, teamId)
  const args: WrittenOptions = {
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
  }
  return simulateWritten(args)!.sim!
}

const huTaoDrains = (sim: ReturnType<typeof play>) =>
  sim.hits.flatMap((h) =>
    h.path.join('.') === '_marker.hpChange.drain' && h.characterKey === 'HuTao'
      ? [{ t: h.t, ...h.hpChange! }]
      : []
  )

describe('HP at the start, from the team’s fight settings', () => {
  it('starts a member at their set share of Max HP: each Skill of Hu Tao’s costs 30% of what she has', () => {
    const full = huTaoDrains(play('HuTao E N1'))
    const low = huTaoDrains(play('HuTao E N1', { startHp: { HuTao: 40 } }))
    expect(full.length).toBeGreaterThan(0)
    expect(low.map((d) => d.t)).toEqual(full.map((d) => d.t))
    for (const [i, drain] of full.entries()) {
      // (the same cast in both: 0.7 of her HP left by each one before it)
      const casts = Math.round(Math.log(drain.before) / Math.log(0.7))
      expect(drain.before).toBeCloseTo(0.7 ** casts, 9)
      expect(drain.ratio).toBeCloseTo(0.3 * drain.before, 9)
      expect(low[i].before).toBeCloseTo(0.4 * 0.7 ** casts, 9)
      expect(low[i].ratio).toBeCloseTo(0.3 * low[i].before, 9)
    }
  })
})
