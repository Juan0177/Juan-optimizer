import { SandboxStorage } from '@genshin-optimizer/common/database'
import { needsRotationCalculation } from '@genshin-optimizer/engine/sim'
import {
  type CharacterKey,
  charKeyToLocCharKey,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { allStats, getCharStat } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import type { TeamDataOverrides } from '../../data'
import { teamOptMembers } from '../../members'
import type { WrittenOptions } from '../../writtenRotation'
import {
  parseFrameData,
  parseTiming,
  simTeamOf,
  simulateWritten,
} from '../../writtenRotation'

const WEAPON_OF_TYPE: Record<string, WeaponKey> = {
  sword: 'TheFlute',
  claymore: 'Rainslasher',
  polearm: 'DragonsBane',
  bow: 'TheStringless',
  catalyst: 'TheWidsith',
}

/** Durin's Skill Energy as the written rotation plays it, his Skill at `skill` and C`constellation` */
function durinEnergy(
  members: CharacterKey[],
  skill: number,
  constellation = 0,
  calculation?: TeamDataOverrides
) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of members) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: key === 'Durin' ? skill : 9, burst: 9 },
      constellation: key === 'Durin' ? constellation : 0,
    })
    database.weapons.new({
      key: WEAPON_OF_TYPE[getCharStat(key).weaponType],
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
  }
  const teamId = database.teams.new({
    loadoutData: members.map((k) => ({
      teamCharId: database.teamChars.new(k),
    })) as LoadoutDatum[],
  })
  const teamMembers = teamOptMembers(database, teamId)
  const args: WrittenOptions = {
    text: 'Durin E E',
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
    ...(calculation && { calculation }),
  }
  const sim = simulateWritten(args)!.sim!
  return sim.hits.flatMap((h) =>
    h.path[1] === 'flatEnergy' && h.label === 'Binary Form: Energy'
      ? [Number(h.path[2])]
      : []
  )
}

const SKILL_ENERGY = allStats.char.skillParam.Durin.skill[4]
const UNTRACKED: CharacterKey[] = ['Durin', 'Xingqiu', 'Yelan', 'Bennett']
const TRACKED: CharacterKey[] = ['Durin', 'Xingqiu', 'Yelan', 'Furina']

describe('talent levels read without the team’s stats', () => {
  it('Durin’s Skill Energy follows his Skill level in a team played without stats, as with them', () => {
    expect(needsRotationCalculation(UNTRACKED)).toBe(false)
    expect(needsRotationCalculation(TRACKED)).toBe(true)
    for (const skill of [6, 10]) {
      const untracked = durinEnergy(UNTRACKED, skill)
      expect(untracked.length).toBeGreaterThan(0)
      expect(untracked[0]).toBe(SKILL_ENERGY[skill - 1])
      expect(untracked).toEqual(durinEnergy(TRACKED, skill))
    }
  })

  it('counts his constellation’s talent boost and KQM’s talent levels (the calculation’s overrides)', () => {
    // (C5: +3 Skill levels, game data)
    expect(durinEnergy(UNTRACKED, 9, 5)[0]).toBe(SKILL_ENERGY[11])
    expect(
      durinEnergy(UNTRACKED, 6, 0, {
        characters: { Durin: { talent: { auto: 10, skill: 10, burst: 10 } } },
      })[0]
    ).toBe(SKILL_ENERGY[9])
  })
})
