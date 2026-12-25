// juanlab: find the best teams, tests of the saved TC builds

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, BuildTc } from '@genshin-optimizer/gi/db'
import { initCharTC } from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it } from 'vitest'
import { candidateSettings } from './candidateTeam'
import { dataStamp } from './keptResult'
import { memberConstellation, memberSource, teamSources } from './memberSource'
import { savedLoadout } from './savedLoadout'
import { autoTcName, savedTc } from './savedTc'
import { built } from './testRuns'
import { testDatabase } from './testTeams'

let database: ArtCharDatabase
let team: (members: CharacterKey[]) => string
beforeEach(() => {
  localStorage.clear()
  ;({ database, team } = testDatabase())
})

const tc = (key: CharacterKey, over: Partial<BuildTc> = {}, rolls = 30) => {
  const build = initCharTC(
    key,
    key === 'HuTao' ? 'DragonsBane' : 'FavoniusSword'
  )
  build.artifact.substats.stats.critRate_ = rolls
  return database.buildTcs.new({ ...build, name: 'mine', ...over })
}
const choose = (teamId: string, buildTcId: string, lastEdit: number) =>
  database.teams.set(teamId, (t) => {
    t.loadoutData[0]!.buildType = 'tc'
    t.loadoutData[0]!.buildTcId = buildTcId
    t.lastEdit = lastEdit
  })

describe('savedTc', () => {
  it('takes the open team’s, else that of the team edited last, else the last made', () => {
    const [a, b, c] = [tc('HuTao'), tc('HuTao'), tc('HuTao')]
    expect(savedTc(database, 'HuTao')).toBe(c)
    const [one, two] = [team(['HuTao']), team(['HuTao'])]
    choose(one, a, 100)
    choose(two, b, 200)
    expect(savedTc(database, 'HuTao')).toBe(b)
    expect(savedTc(database, 'HuTao', one)).toBe(a)
    expect(savedTc(database, 'Xingqiu')).toBeUndefined()
  })

  it('leaves out an empty one, one of another weapon type and those a save of a search made', () => {
    tc('HuTao', {}, 0)
    tc('HuTao', { weapon: initCharTC('HuTao', 'FavoniusSword').weapon })
    const auto = tc('HuTao', { origin: 'kqm', name: autoTcName('Team', 28) })
    expect(savedTc(database, 'HuTao')).toBeUndefined()
    // (renamed, it is the user's)
    database.buildTcs.set(auto, { name: 'Hu Tao, mine' })
    expect(savedTc(database, 'HuTao')).toBe(auto)
  })

  it('takes an imported one only without any other', () => {
    const own = tc('HuTao')
    const imported = tc('HuTao', { origin: 'import' })
    expect(savedTc(database, 'HuTao')).toBe(own)
    database.buildTcs.remove(own)
    expect(savedTc(database, 'HuTao')).toBe(imported)
  })
})

describe('a member with a saved TC build', () => {
  const character = {
    level: 90,
    ascension: 6,
    constellation: 3,
    talent: { auto: 10, skill: 10, burst: 10 },
  } as const

  it('plays with it, at its constellation whatever is chosen, two of them sharing nothing', () => {
    const [a, b] = [tc('HuTao', { character }), tc('Xingqiu')]
    const sources = teamSources(database, ['HuTao', 'Xingqiu', 'Zhongli'], '', {
      HuTao: 6,
    })!
    expect(sources.HuTao).toMatchObject({
      kind: 'own',
      from: 'tc',
      buildTcId: a,
    })
    expect(sources.Xingqiu).toMatchObject({ from: 'tc', buildTcId: b })
    expect(sources.Zhongli?.kind).toBe('tc')
    expect(memberConstellation(database, 'HuTao')).toBe(3)
    const { kqm } = candidateSettings(
      { snapshot: database, openTeamId: '', kqmTab: false, standard: 'good' },
      sources,
      'HuTao',
      false
    )
    expect(kqm!.constellations!.HuTao).toBe(3)
  })

  it('has the switches of a loadout on it; the search is out of date once it changes', () => {
    const id = tc('HuTao')
    const [plain, on] = [team(['HuTao']), team(['HuTao'])]
    choose(on, id, 1)
    database.teams.set(plain, { lastEdit: 500 })
    const used = database.teams.get(on)!.loadoutData[0]!.teamCharId
    expect(savedLoadout(database, 'HuTao', '', id)?.teamChar).toBe(
      database.teamChars.get(used)
    )
    const before = dataStamp(database, '')
    database.buildTcs.set(id, (b) => {
      b.artifact.substats.stats.critRate_ = 12
    })
    expect(dataStamp(database, '')).not.toBe(before)
  })

  it('a real build comes first', () => {
    tc('HuTao')
    expect(memberSource(database, 'HuTao')).toMatchObject({ from: 'tc' })
    built(database, 'HuTao')
    expect(memberSource(database, 'HuTao')).toMatchObject({ from: 'equipped' })
  })
})
