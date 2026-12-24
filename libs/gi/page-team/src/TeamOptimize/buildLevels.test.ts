import { SandboxStorage } from '@genshin-optimizer/common/database'
import { calibrateDirectStats } from '@genshin-optimizer/engine/team'
import {
  ArtCharDatabase,
  initCharTC,
  type LoadoutDatum,
} from '@genshin-optimizer/gi/db'
import { getTeamDataCalc } from '@genshin-optimizer/gi/ui'
import { uiInput } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { buildAtLevels, levelsChoice } from './buildLevels'

/** Stats entered while the character was C0 at talents 6, the page since raised to C1 and 9 */
function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const characterKey = 'Zhongli'
  const page = {
    level: 90,
    ascension: 6 as const,
    constellation: 1,
    talent: { auto: 9, skill: 9, burst: 9 },
  }
  database.chars.set(characterKey, { key: characterKey, ...page })
  const teamCharId = database.teamChars.new(characterKey)
  const teamId = database.teams.new({
    loadoutData: [{ teamCharId }] as LoadoutDatum[],
  })
  const build = initCharTC(characterKey, 'StaffOfHoma')
  build.weapon = { key: 'StaffOfHoma', level: 90, ascension: 6, refinement: 1 }
  build.character = {
    level: 90,
    ascension: 6,
    constellation: 0,
    talent: { auto: 6, skill: 6, burst: 6 },
  }
  const totals = { hp: 31_497, atk: 1_823, critRate_: 72.5, critDMG_: 190 }
  const directStats = calibrateDirectStats(database, build, totals)!
  const buildTcId = database.buildTcs.new({ ...build, directStats })
  database.teams.setLoadoutDatum(teamId, teamCharId, {
    buildType: 'tc',
    buildTcId,
  })
  return { database, characterKey, page, teamId, buildTcId, totals }
}

describe('whose levels a theorycraft build is played at (player report: Alyosha C6 played at C0)', () => {
  const dataOf = (database: ArtCharDatabase, teamId: string) =>
    getTeamDataCalc(database, teamId, 'F', '')!.Zhongli!.target

  it('is a choice while the build and the character differ', () => {
    const { database, page, buildTcId } = setup()
    expect(levelsChoice(database.buildTcs.get(buildTcId), page)).toMatchObject({
      at: 'build',
      build: { constellation: 0 },
      character: { constellation: 1 },
      differs: { level: false, constellation: true, talents: true },
    })
    expect(levelsChoice({ character: page }, page)).toBeUndefined()
    expect(levelsChoice({}, page)).toBeUndefined()
    expect(
      levelsChoice({ character: { ...page, level: 80 } }, page)?.differs
    ).toEqual({ level: true, constellation: false, talents: false })
  })

  it('plays the character’s, follows it, and goes back to its own', () => {
    const { database, characterKey, page, teamId, buildTcId } = setup()
    const { directStats: _, ...plain } = database.buildTcs.get(buildTcId)!
    const own = plain.character
    const id = database.buildTcs.new(plain)
    database.teams.setLoadoutDatum(
      teamId,
      database.teams.get(teamId)!.loadoutData[0]!.teamCharId,
      { buildType: 'tc', buildTcId: id }
    )
    const play = (at: 'build' | 'character') =>
      database.buildTcs.set(
        id,
        buildAtLevels(database, database.buildTcs.get(id)!, at)!
      )
    expect(dataOf(database, teamId).get(uiInput.constellation).value).toBe(0)

    play('character')
    expect(database.buildTcs.get(id)?.character).toBeUndefined()
    expect(levelsChoice(database.buildTcs.get(id), page)?.at).toBe('character')
    expect(dataOf(database, teamId).get(uiInput.constellation).value).toBe(1)
    database.chars.set(characterKey, { constellation: 2 })
    expect(dataOf(database, teamId).get(uiInput.constellation).value).toBe(2)

    play('build')
    expect(database.buildTcs.get(id)?.character).toEqual(own)
    expect(database.buildTcs.get(id)?.keptCharacter).toBeUndefined()
    expect(dataOf(database, teamId).get(uiInput.constellation).value).toBe(0)
  })

  it('matches entered stats to their totals again, both ways', () => {
    const { database, teamId, buildTcId, totals } = setup()
    for (const [at, constellation] of [
      ['character', 1],
      ['build', 0],
    ] as const) {
      const next = buildAtLevels(
        database,
        database.buildTcs.get(buildTcId)!,
        at
      )!
      const { directStats: _, ...levels } = next
      expect(next.directStats).toEqual(
        calibrateDirectStats(database, levels, totals)
      )
      database.buildTcs.set(buildTcId, next)
      const data = dataOf(database, teamId)
      expect(data.get(uiInput.constellation).value).toBe(constellation)
      expect(data.get(uiInput.total.hp).value).toBeCloseTo(totals.hp)
      expect(data.get(uiInput.total.atk).value).toBeCloseTo(totals.atk)
      expect(data.get(uiInput.total.critRate_).value).toBeCloseTo(
        totals.critRate_ / 100
      )
    }
  })
})
