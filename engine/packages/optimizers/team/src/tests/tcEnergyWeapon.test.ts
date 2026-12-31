/**
 * A member on a theorycraft build gives its team as much Energy as with the same weapon and
 * artifacts worn: the Energy Recharge the others need is the same.
 */
import { energyNeedsFromFilters } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { defLoadoutExportSetting } from '@genshin-optimizer/gi/db'
import { expect, it } from 'vitest'
import { teamOptCurrentSettings } from '../memberTarget'
import { recalculateTeamOpt } from '../runTeam'
import { optimizeTeam } from '../solve'
import { energyWeaponTeam } from './energyWeaponTeam'
import { localSolve } from './teamOptCertificate'

/** Zhongli holds the Favonius Lance; `onTc`: those on a theorycraft build of what they wear */
function teamWith(onTc: CharacterKey[]) {
  const { database, teamId, teamOpt, favonius } = energyWeaponTeam(1, {})
  database.weapons.set(favonius, { location: 'Zhongli' })
  teamOpt.energyCalculator!.members.Zhongli!.favoniusCatchBy = 'Xingqiu'
  const { loadoutData } = database.teams.get(teamId)!
  database.teams.set(teamId, (team) => {
    team.loadoutData = loadoutData.map((loadout) => {
      const { key } = database.teamChars.get(loadout!.teamCharId)!
      if (!onTc.includes(key)) return loadout
      const { buildTcs } = database.teamChars.export(loadout!.teamCharId, {
        ...defLoadoutExportSetting(),
        convertEquipped: true,
      }) as { buildTcs: object[] }
      const buildTcId = database.buildTcs.new(buildTcs[0] as never)
      return { ...loadout!, buildType: 'tc', buildTcId }
    }) as typeof loadoutData
  })
  const needs = () =>
    energyNeedsFromFilters(
      teamOptCurrentSettings(database, teamId, teamOpt).statFilters ?? {}
    )
  return { database, teamId, teamOpt, needs }
}

it('needs as much Energy Recharge beside a theorycraft build', async () => {
  const worn = teamWith([])
  const needs = worn.needs()
  expect(needs.Xingqiu!).toBeLessThan(teamWithout().Xingqiu!)
  const everyone: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
  for (const onTc of [[], ['Zhongli'], everyone] as CharacterKey[][]) {
    const { database, teamId, teamOpt, needs: ownNeeds } = teamWith(onTc)
    expect(ownNeeds(), onTc.join()).toEqual(needs)
    // (as it says of a build short of it: nobody wears an artifact)
    const job = { teamId, gender: 'F' as const, teamOpt }
    const from = { builds: {}, weapons: {}, optimized: [] }
    const calculated = recalculateTeamOpt(database, job as never, from)
    const found = await optimizeTeam({
      ...job,
      database,
      teamOpt: { ...teamOpt, optimizeWeapons: false, keep: everyone },
      solve: localSolve,
      maxRounds: 0,
      from: { ...calculated, ...from },
    })
    for (const { shortfalls } of [calculated.after, found!.after])
      expect(shortfalls?.Xingqiu?.[0].min, onTc.join()).toBeCloseTo(
        needs.Xingqiu! / 100
      )
  }
})

/** The needs with nobody holding a weapon for Energy */
function teamWithout() {
  const { database, needs } = teamWith([])
  for (const [id, { key }] of database.weapons.entries)
    if (key === 'FavoniusLance') database.weapons.set(id, { location: '' })
  database.weapons.new({
    key: 'BlackTassel',
    level: 90,
    ascension: 6,
    refinement: 1,
    location: 'Zhongli',
    lock: false,
  })
  return needs()
}
