import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { runInvestmentJob } from '../investment'
import { investmentKqm, investmentWeapon } from '../investmentWeapon'
import { kqmLockedWeapons, kqmWeapons } from '../kqmWeapons'

function furinaTeam() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  database.chars.set('Furina', {
    key: 'Furina',
    level: 90,
    ascension: 6,
    talent: { auto: 10, skill: 10, burst: 10 },
    constellation: 0,
  })
  const weapon = (
    key: 'FavoniusSword' | 'MistsplitterReforged',
    location: '' | 'Furina'
  ) =>
    database.weapons.new({
      key,
      level: 90,
      ascension: 6,
      refinement: key === 'FavoniusSword' ? 5 : 2,
      location,
      lock: false,
    })
  const favonius = weapon('FavoniusSword', 'Furina')
  const mistsplitter = weapon('MistsplitterReforged', '')
  const teamId = database.teams.new({
    name: 'Pull weapon',
    loadoutData: [
      { teamCharId: database.teamChars.new('Furina') } as LoadoutDatum,
    ],
  })
  const teamOpt: TeamOpt = {
    ...initTeamOpt(),
    attacks: {
      Furina: [{ path: ['skill', 'crabDmg'], hits: 4, hitMode: 'avgHit' }],
    },
  }
  return { database, teamId, teamOpt, favonius, mistsplitter }
}

describe('another 5★ pulled in place of the signature', () => {
  it('refines the chosen weapon in Inventory mode, as if it were owned', async () => {
    const { database, teamId, teamOpt, favonius, mistsplitter } = furinaTeam()
    const job = (weapon: string) =>
      ({
        mode: 'inventory',
        teamId,
        gender: 'F',
        teamOpt,
        result: { builds: {}, weapons: { Furina: weapon } },
        cons: {},
      }) as const
    const owned = await runInvestmentJob(database, job(mistsplitter))
    const pulled = await runInvestmentJob(database, {
      ...job(favonius),
      signatures: { Furina: 2 },
      pullWeapons: { Furina: 'MistsplitterReforged' },
    })
    const signature = await runInvestmentJob(database, {
      ...job(favonius),
      signatures: { Furina: 2 },
    })
    expect(pulled!.team).toBeCloseTo(owned!.team, 6)
    expect(pulled!.team).not.toBeCloseTo(signature!.team, 0)
  })

  it('locks a KQM member to the chosen weapon at its refinement, its signature left as set', () => {
    expect(investmentWeapon('Furina')).toBe('SplendorOfTranquilWaters')
    expect(investmentWeapon('Furina', { Furina: 'MistsplitterReforged' })).toBe(
      'MistsplitterReforged'
    )
    const kqm = { refinement5: 1, refinement4: 5, signature: { Furina: 0 } }
    const pulled = investmentKqm(
      kqm as never,
      { Furina: 3 },
      { Furina: 'MistsplitterReforged' }
    )
    expect(kqmLockedWeapons('Furina', pulled)).toEqual([
      { key: 'MistsplitterReforged', refinement: 3 },
    ])
    expect(kqmWeapons('Furina', pulled)).toEqual([
      { key: 'MistsplitterReforged', refinement: 3 },
    ])
    // (its own signature: as before, and nothing changed without a pull)
    expect(investmentKqm(kqm as never, { Furina: 2 })).toEqual({
      ...kqm,
      signature: { Furina: 2 },
    })
    expect(
      investmentKqm(kqm as never, undefined, { Furina: 'MistsplitterReforged' })
    ).toBe(kqm)
  })
})
