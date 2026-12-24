import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initCharTC } from '@genshin-optimizer/gi/db'
import type { ICharacter } from '@genshin-optimizer/gi/good'
import { describe, expect, it } from 'vitest'
import { teamOptMembers } from '../../members'
import { rotationTalents } from '../../rotationCalculation'
import { simTeamOf } from '../../writtenRotation'

/** A team of one on a theorycraft build, with levels of its own at C`own` when given */
function onBuildTc(
  key: 'Bennett' | 'Durin',
  character: Partial<ICharacter>,
  own?: number
) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  database.chars.set(key, { key, ...character })
  const buildTcId = database.buildTcs.new({
    ...initCharTC(key, key === 'Durin' ? 'TheFlute' : 'SapwoodBlade'),
    ...(own !== undefined && {
      character: {
        level: 90,
        ascension: 6,
        constellation: own,
        talent: { auto: 9, skill: 9, burst: 9 },
      },
    }),
  })
  const teamId = database.teams.new({
    loadoutData: [
      {
        teamCharId: database.teamChars.new(key),
        buildType: 'tc',
        buildTcId,
      } as LoadoutDatum,
    ],
  })
  return { database, teamId, members: teamOptMembers(database, teamId) }
}

describe('the constellation a rotation is played at', () => {
  const setup = (own?: number) => {
    const { database, members } = onBuildTc(
      'Bennett',
      { constellation: 5 },
      own
    )
    return simTeamOf(members, database).constellations
  }

  it('is a theorycraft build’s own, where it has levels', () => {
    expect(setup(1)).toEqual({ Bennett: 1 })
    expect(setup(0)).toEqual({ Bennett: 0 })
  })

  it('is the character’s for a theorycraft build without', () => {
    expect(setup()).toEqual({ Bennett: 5 })
  })
})

describe('the talent levels a rotation is played at', () => {
  it('follow the character for a theorycraft build without levels', () => {
    const talent = { auto: 1, skill: 6, burst: 1 }
    const { database, teamId, members } = onBuildTc('Durin', {
      level: 90,
      ascension: 6,
      talent,
    })
    // (an index: the level less one)
    const skill = () =>
      rotationTalents(database, teamId, 'F', members)!.Durin!.skill
    expect(skill()).toBe(5)
    database.chars.set('Durin', { talent: { ...talent, skill: 9 } })
    expect(skill()).toBe(8)
  })
})
