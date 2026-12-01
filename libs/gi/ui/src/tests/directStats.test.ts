import { SandboxStorage } from '@genshin-optimizer/common/database'
import { runInvestmentJob } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  initStatus,
  runTeamOpt,
  type TeamOptResult,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  calibrateDirectStats,
  getTeamDataWith,
} from '@genshin-optimizer/engine/team'
import {
  ArtCharDatabase,
  initCharTC,
  initTeamOpt,
  type LoadoutDatum,
} from '@genshin-optimizer/gi/db'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { uiInput } from '@genshin-optimizer/gi/wr'
import { expect, it } from 'vitest'
import { getTeamDataCalc } from '../'

function setup() {
  const storage = new SandboxStorage({})
  const database = new ArtCharDatabase(1, storage)
  const characterKey = 'Zhongli'
  database.chars.set(characterKey, {
    level: 90,
    ascension: 6,
    constellation: 1,
    talent: { auto: 9, skill: 9, burst: 9 },
  })
  const teamCharId = database.teamChars.new(characterKey)
  const teamId = database.teams.new({
    loadoutData: [{ teamCharId }] as LoadoutDatum[],
  })
  const build = initCharTC(characterKey, 'StaffOfHoma')
  build.weapon = { key: 'StaffOfHoma', level: 90, ascension: 6, refinement: 1 }
  build.artifact.sets = { GladiatorsFinale: 2 }
  const totals = {
    hp: 31_497,
    atk: 1_823,
    eleMas: 77,
    critRate_: 72.5,
    critDMG_: 190,
    geo_dmg_: 75.4,
  }
  const directStats = calibrateDirectStats(database, build, totals)!
  expect(directStats).toBeDefined()
  const buildTcId = database.buildTcs.new({ ...build, directStats })
  expect(buildTcId).toBeTruthy()
  database.teams.setLoadoutDatum(teamId, teamCharId, {
    buildType: 'tc',
    buildTcId,
  })
  return { storage, database, characterKey, teamId, buildTcId, totals }
}

it('matches a full sheet with a weapon and set, and retains base stats and battle buffs', () => {
  const { storage, characterKey, teamId, buildTcId, totals } = setup()
  const database = new ArtCharDatabase(
    1,
    new SandboxStorage(Object.fromEntries(storage.entries))
  )
  expect(database.buildTcs.get(buildTcId)?.directStats?.totals).toEqual(totals)
  expect(database.arts.values).toHaveLength(0)
  const base = getTeamDataCalc(database, teamId, 'F', '')![characterKey]!.target
  expect(base.get(uiInput.total.hp).value).toBeCloseTo(totals.hp)
  expect(base.get(uiInput.total.atk).value).toBeCloseTo(totals.atk)
  expect(base.get(uiInput.total.eleMas).value).toBeCloseTo(totals.eleMas)
  expect(base.get(uiInput.total.critRate_).value).toBeCloseTo(
    totals.critRate_ / 100
  )
  expect(base.get(uiInput.total.critDMG_).value).toBeCloseTo(
    totals.critDMG_ / 100
  )
  expect(base.get(uiInput.total.geo_dmg_).value).toBeCloseTo(
    totals.geo_dmg_ / 100
  )
  expect(base.get(uiInput.total.enerRech_).value).toBeCloseTo(1)
  expect(base.get(uiInput.artSet.GladiatorsFinale).value).toBe(2)

  const withBuff = getTeamDataWith(database, teamId, {
    bonusStats: { Zhongli: { atk_: 20 } },
  })!
  const buffed = uiDataForTeam(withBuff, 'F', characterKey)[characterKey]!
    .target
  expect(buffed.get(uiInput.total.atk).value).toBeCloseTo(
    totals.atk + base.get(uiInput.base.atk).value * 0.2
  )
})

it('evaluates a written rotation with a direct build and no artifact inventory', async () => {
  const { database, characterKey, teamId } = setup()
  const results: TeamOptResult[] = []
  await runTeamOpt(
    database,
    {
      teamId,
      gender: 'F',
      teamOpt: initTeamOpt(),
      rotation: {
        names: [{ characterKey, name: characterKey }],
        text: 'Zhongli hE Q W17',
        opener: '',
        timing: { edits: {} },
        frameData: {},
      },
      refreshFrom: { builds: {}, weapons: {}, optimized: [] },
      maxWorkers: 1,
      lowImpact: true,
    },
    initStatus(),
    { onResult: (result) => results.push(result), onOptions: () => {} }
  )
  expect(results).toHaveLength(1)
  expect(results[0].after.total).toBeGreaterThan(0)
  expect(results[0].rotationTime).toBeGreaterThan(17)
  expect(results[0].writtenRotation?.text).toBe('Zhongli hE Q W17')
  const investment = await runInvestmentJob(database, {
    mode: 'inventory',
    teamId,
    gender: 'F',
    teamOpt: { ...initTeamOpt(), attacks: results[0].attacks! },
    result: results[0],
    cons: { Zhongli: 2 },
  })
  expect(investment?.team).toBeGreaterThan(0)
})
