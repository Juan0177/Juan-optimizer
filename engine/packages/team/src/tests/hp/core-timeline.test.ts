import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  type CharacterKey,
  charKeyToLocCharKey,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamFightSettings } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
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

/** The timeline's HP and Bond of Life rows of a written rotation, as the writer plays it */
function rows(
  members: CharacterKey[],
  text: string,
  fightSettings?: TeamFightSettings
) {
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
  const sim = simulateWritten(args)!.sim!
  return [
    ...new Set(
      (sim.resources ?? [])
        .filter((w) => w.name === 'HP' || w.name === 'Bond of Life')
        .map((w) => `${w.owner} ${w.name}`)
    ),
  ].sort()
}

describe('HP on the rotation timeline, only for teams whose HP matters', () => {
  it('a team that drains HP: the members whose HP moves', () => {
    expect(
      rows(
        ['Furina', 'Xingqiu', 'Yelan', 'Bennett'],
        'Furina E Q -> Xingqiu E Q -> Yelan E Q -> Bennett Q E W3'
      )
    ).toEqual(['Bennett HP', 'Furina HP', 'Xingqiu HP', 'Yelan HP'])
  })

  it('a team where nothing moves HP: none; with a starting HP set, that member’s', () => {
    const plain = ['Bennett', 'Xingqiu', 'Yelan', 'KaedeharaKazuha'] as const
    const text =
      'Xingqiu E Q -> Bennett Q E -> Yelan E Q -> KaedeharaKazuha E Q'
    expect(rows([...plain], text)).toEqual([])
    expect(rows([...plain], text, { startHp: { Xingqiu: 40 } })).toEqual([
      'Xingqiu HP',
    ])
  })

  it('Bond of Life without HP tracking (Arlecchino): its row alone', () => {
    expect(
      rows(
        ['Arlecchino', 'Xingqiu', 'Yelan', 'Bennett'],
        'Arlecchino E N4 CA N4 CA Q -> Xingqiu E Q -> Bennett Q E'
      )
    ).toEqual(['Arlecchino Bond of Life'])
  })
})
