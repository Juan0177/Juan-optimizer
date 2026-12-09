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
import { buildCharacterGap, withPageCharacter } from './buildCharacter'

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
  database.chars.set(characterKey, page)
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

describe('a member’s own build against the character page (player report: Alyosha C6 played at C0)', () => {
  it('finds a constellation and talents the build keeps from before', () => {
    const { database, page, buildTcId } = setup()
    const gap = buildCharacterGap(database.buildTcs.get(buildTcId), page)
    expect(gap).toMatchObject({
      constellation: true,
      talents: true,
      build: { constellation: 0 },
      page: { constellation: 1 },
    })
    expect(
      buildCharacterGap(
        { character: { ...page, ascension: 6 } },
        { constellation: 1, talent: { auto: 9, skill: 9, burst: 9 } }
      )
    ).toBeUndefined()
  })

  it('takes the page’s, the entered totals matched again', () => {
    const { database, characterKey, page, teamId, buildTcId, totals } = setup()
    const next = withPageCharacter(
      database,
      database.buildTcs.get(buildTcId)!,
      page
    )!
    expect(next.character).toMatchObject({
      constellation: 1,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
    // (matched at the new levels, not the old match kept)
    const { directStats: _, ...levels } = next
    expect(next.directStats).toEqual(
      calibrateDirectStats(database, levels, totals)
    )
    database.buildTcs.set(buildTcId, next)
    expect(
      buildCharacterGap(database.buildTcs.get(buildTcId), page)
    ).toBeUndefined()
    const data = getTeamDataCalc(database, teamId, 'F', '')![characterKey]!
      .target
    expect(data.get(uiInput.constellation).value).toBe(1)
    expect(data.get(uiInput.total.hp).value).toBeCloseTo(totals.hp)
    expect(data.get(uiInput.total.atk).value).toBeCloseTo(totals.atk)
    expect(data.get(uiInput.total.critRate_).value).toBeCloseTo(
      totals.critRate_ / 100
    )
  })

  it('takes the page’s for a build without entered stats (a team link’s)', () => {
    const { database, page, buildTcId } = setup()
    const { directStats: _, ...plain } = database.buildTcs.get(buildTcId)!
    expect(withPageCharacter(database, plain, page)?.character).toMatchObject({
      constellation: 1,
      level: 90,
    })
  })
})
