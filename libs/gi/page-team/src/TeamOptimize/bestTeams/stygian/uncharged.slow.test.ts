// juanlab: the three teams of Stygian Onslaught, teams whose real builds can't charge every Burst
import { optimizeTeamKqm } from '@genshin-optimizer/engine/optimizers/kqm'
import { kqmBurstEvery } from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { calculatorGameMode } from '../../../Enemy/gameMode'
import type { SearchSetting } from '../candidateTeam'
import { searchSnapshot } from '../candidateTeam'
import { rotationFor } from '../rotationFor'
import { loadRotationLibrary } from '../rotationLibrary'
import { saveBestTeam } from '../saveTeam'
import { createTeamRunner } from '../teamRunner'
import { testNames } from '../testTeams'
import { farShort } from '../uncharged'
import { neutralEnemy } from './season'
import { rowFightTeam, rowSeconds } from './teamFight'
import { type Gear, PLAIN, releaseRuns, teamCase } from './testFights'

afterAll(releaseRuns)

/** What each fight timed opens with */
const { openings } = vi.hoisted(() => ({
  openings: [] as (Partial<Record<string, { path: string[] }[]>> | undefined)[],
}))
vi.mock('../../fightTeam', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../fightTeam')>()
  return {
    ...original,
    playedApplications: async (
      ...args: Parameters<typeof original.playedApplications>
    ) => {
      const played = await original.playedApplications(...args)
      openings.push(played?.opening?.attacks)
      return played
    },
  }
})

const WEAPONS: Record<string, WeaponKey> = {
  sword: 'IronSting',
  claymore: 'SerpentSpine',
  polearm: 'BlackcliffPole',
  bow: 'TheStringless',
  catalyst: 'TheWidsith',
}
/** Around 180% to 220% Energy Recharge */
const gearOf = (k: CharacterKey, isMain: boolean): Gear => ({
  weapon: WEAPONS[getCharStat(k).weaponType]!,
  refinement: 5,
  set: 'EmblemOfSeveredFate',
  mains: [isMain ? 'atk_' : 'enerRech_', 'atk_', 'critRate_'],
})

/** The team on real builds, with every Burst and without those it has no Energy for */
async function both(
  members: CharacterKey[],
  weapons: Partial<Record<CharacterKey, WeaponKey>> = {}
) {
  const names = testNames()
  const { database } = teamCase(
    members,
    '',
    Object.fromEntries(
      members.map((k, i) => {
        const gear = gearOf(k, !i)
        return [k, { ...gear, weapon: weapons[k] ?? gear.weapon }]
      })
    )
  )
  const rotation = rotationFor({
    database,
    openTeamId: '',
    main: members[0]!,
    members,
    constellations: {},
    library: await loadRotationLibrary(),
    names,
  })!
  const run = async (skipUncharged: boolean) => {
    const snapshot = searchSnapshot(database, '', false)
    const setting: SearchSetting = {
      snapshot,
      work: snapshot.clone() as ArtCharDatabase,
      openTeamId: '',
      kqmTab: false,
      standard: kqmStandardOf({ rolls: 28 }),
      enemy: neutralEnemy('fearless', true),
      skipUncharged,
      gameMode: 'stygian',
      ...names,
    }
    const made = await createTeamRunner({
      run: optimizeTeamKqm,
      isCancelled: () => false,
      isOpen: () => false,
    }).calculate(setting, { members, score: 1, rotation }, 'estimate')
    if (made.kind !== 'row') throw new Error(`No row: ${made.kind}`)
    const { row, team } = made
    const fight = await rowFightTeam({ setting, team, row })
    const [seconds] = await rowSeconds({
      setting,
      team,
      row,
      bosses: [PLAIN],
      difficulty: 'fearless',
    })
    const opening = openings.at(-1)!
    /** Hits of its Burst before the steady pace */
    const bursts = (k: CharacterKey) =>
      (opening[k] ?? []).filter((a) => a.path[0] === 'burst').length
    return { row, team, fight: fight!, seconds: seconds!, bursts }
  }
  return { database, every: await run(false), skipping: await run(true) }
}

describe('a Burst with no Energy for it is left out', () => {
  it('every other rotation, by who cannot charge it, and saved so', async () => {
    const { database, every, skipping } = await both([
      'Nahida',
      'Beidou',
      'Xingqiu',
      'Yelan',
    ])
    expect(every.row.erShort).toContain('Beidou')
    expect(every.row.skipped).toBeUndefined()
    const { row, team } = skipping
    // (the others are short of a moment's wait)
    expect(row.erShort).toContain('Nahida')
    expect(row.skipped).toEqual({ every: { Beidou: 2 }, late: [] })
    expect(farShort(row)).toBe(false)
    expect(kqmBurstEvery(team.teamOpt.kqm)).toMatchObject({ Beidou: 2 })
    expect(row.dps).toBeLessThan(every.row.dps)
    expect(skipping.seconds).toBeGreaterThan(every.seconds)

    const teamId = await saveBestTeam(database, row, {
      ...testNames(),
      name: 'Saved',
      openTeamId: '',
      kqm: false,
      enemy: neutralEnemy('fearless', true),
      gameMode: 'stygian',
    })
    const saved = database.teams.get(teamId)!
    expect(kqmBurstEvery(saved.teamOpt!.kqm)).toMatchObject({ Beidou: 2 })
    expect(saved.description).toContain('skipEvery')
    // (its page counts no particles of the enemies' either)
    for (const { energyCalculator } of [saved.teamOpt!, saved.teamOpt!.kqm!])
      expect(calculatorGameMode(energyCalculator)).toBe('stygian')
  })

  it('only the first one, by who can charge the others', async () => {
    const { every, skipping } = await both(
      ['KamisatoAyaka', 'Bennett', 'Citlali', 'Escoffier'],
      { Escoffier: 'FavoniusLance' }
    )
    const { row, fight } = skipping
    expect(row.skipped).toEqual({ every: {}, late: ['Bennett'] })
    expect(farShort(row)).toBe(false)
    // (the fight opens with two rotations: his is out of both, the others' of the first alone)
    const second = fight.opening!.seconds - every.fight.opening!.seconds
    expect(second / row.seconds).toBeGreaterThan(0.85)
    expect(second / row.seconds).toBeLessThan(1.15)
    expect(skipping.bursts('Bennett')).toBe(0)
    expect(every.bursts('Escoffier')).toBe(0)
    expect(skipping.bursts('Escoffier')).toBeGreaterThan(0)
  })

  it('none, by who has most of the Energy', async () => {
    const { every, skipping } = await both([
      'Gaming',
      'Xianyun',
      'Bennett',
      'Furina',
    ])
    const { row } = skipping
    expect(row.erShort).toEqual(['Gaming', 'Xianyun', 'Bennett', 'Furina'])
    expect(row.skipped).toBeUndefined()
    expect(farShort(row)).toBe(false)
    expect(skipping.seconds).toBeCloseTo(every.seconds, 6)
  })
})
