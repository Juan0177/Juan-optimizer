/** "Main stats at +20": a lower artifact is chosen, and counted, by the main stat it will have */
import type { MainStatKey } from '@genshin-optimizer/gi/consts'
import { expect, it } from 'vitest'
import { optimizeTeam } from '../solve'
import { energyWeaponTeam } from './energyWeaponTeam'
import { localSolve } from './teamOptCertificate'

/** Hu Tao with a +20 circlet of little use to her, and a +0 one with a good main stat */
function teamWithLowCirclet(rarity: 4 | 5 = 5) {
  const { database, teamId, teamOpt } = energyWeaponTeam(3, { HuTao: 1 })
  for (const { id, slotKey } of database.arts.values)
    if (slotKey === 'circlet') database.arts.remove(id)
  const circlet = (mainStatKey: MainStatKey, level: number, of: 4 | 5 = 5) =>
    database.arts.new({
      setKey: 'GladiatorsFinale',
      slotKey: 'circlet',
      rarity: of,
      level,
      mainStatKey,
      substats: [],
      location: '',
      lock: false,
    })
  const full = circlet('def_', 20)
  const low = circlet('critDMG_', 0, rarity)
  const run = async (assumeMaxMain: boolean, levelLow = 0) => {
    const found = await optimizeTeam({
      database,
      teamId,
      gender: 'F',
      teamOpt: {
        ...teamOpt,
        optimizeWeapons: false,
        keep: ['Yelan', 'Xingqiu', 'Zhongli'],
        levelLow,
        levelHigh: 20,
        assumeMaxMain,
      },
      solve: localSolve,
      maxRounds: 1,
    } as never)
    return {
      circlet: found!.builds.HuTao!.circlet,
      total: found!.after.total,
    }
  }
  return { database, full, low, run }
}

it.each([
  5, 4,
] as const)('counts a %i★ +0 artifact as at its last level', async (rarity) => {
  const { database, low, run } = teamWithLowCirclet(rarity)
  const asIs = await run(false)
  const assumed = await run(true)
  expect(assumed.circlet).toBe(low)
  expect(assumed.total).toBeGreaterThan(asIs.total)
  // (what it does once it is leveled, its substats as they are)
  database.arts.set(low, { level: rarity * 4 })
  const leveled = await run(false)
  expect(leveled.circlet).toBe(low)
  expect(assumed.total).toBeCloseTo(leveled.total, 3)
})

it('leaves the artifact levels a run allows as they are', async () => {
  const { full, run } = teamWithLowCirclet()
  expect((await run(true, 20)).circlet).toBe(full)
})
