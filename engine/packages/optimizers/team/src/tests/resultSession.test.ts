import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  type ArtifactSetKey,
  allArtifactSlotKeys,
  type CharacterKey,
  charKeyToLocCharKey,
  type RefinementKey,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { preprocess, solveLocal } from '@genshin-optimizer/gi/solver'
import { compactArtifacts } from '@genshin-optimizer/gi/solver-tc'
import { afterEach, describe, expect, it } from 'vitest'
import { recalculateTeamOpt, teamOptResultSession } from '../runTeam'
import { clearTeamOptSolveMemo } from '../solveMemo'
import type { TeamOptSolver } from '../solveTypes'

const localSolve: TeamOptSolver = async ({
  arts,
  objective,
  constraints,
  exclusion,
  mainStatAssumptionLevel,
}) => {
  const [best] = solveLocal(
    preprocess({
      arts: compactArtifacts(arts, mainStatAssumptionLevel, false),
      optimizationTarget: objective,
      constraints,
      exclusion,
      topN: 1,
    }),
    exclusion
  ).builds
  return best && { value: best.value, artifactIds: best.artifactIds }
}

const SETS: ArtifactSetKey[] = [
  'GladiatorsFinale',
  'TenacityOfTheMillelith',
  'NoblesseOblige',
  'ViridescentVenerer',
]
const MAIN = {
  flower: 'hp',
  plume: 'atk',
  sands: 'atk_',
  goblet: 'atk_',
  circlet: 'critRate_',
} as const

/**
 * Vesna, Faruzan and Anastasya, Anastasya on Breezeborne Refrain (its party buff switched on, as
 * players do) and a Skyward Harp spare: one piece of each set per slot
 */
function stellarTeam() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const roster: [CharacterKey, WeaponKey, RefinementKey][] = [
    ['Vesna', 'FavoniusSword', 1],
    ['Faruzan', 'FavoniusWarbow', 5],
    ['Anastasya', 'BreezeborneRefrain', 2],
  ]
  const addWeapon = (
    key: WeaponKey,
    refinement: RefinementKey,
    owner?: CharacterKey
  ) =>
    database.weapons.new({
      key,
      location: owner ? charKeyToLocCharKey(owner) : '',
      level: 90,
      ascension: 6,
      refinement,
      lock: false,
    })
  const loadoutData = roster.map(([key, weapon, refinement]) => {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
    addWeapon(weapon, refinement, key)
    const teamCharId = database.teamChars.new(key)
    if (key !== 'Vesna')
      database.teamChars.set(teamCharId, {
        conditional: { BreezeborneRefrain: { viper: 'on' } } as never,
      })
    return { teamCharId }
  })
  const teamId = database.teams.new({
    loadoutData: loadoutData as LoadoutDatum[],
  })
  const harp = database.weapons.get(addWeapon('SkywardHarp', 1))!
  const builds: Partial<Record<CharacterKey, Record<string, string>>> = {}
  for (const [i, setKey] of SETS.entries())
    for (const [j, slotKey] of allArtifactSlotKeys.entries()) {
      const id = database.arts.new({
        setKey,
        slotKey,
        mainStatKey: MAIN[slotKey],
        rarity: 5,
        level: 20,
        location: '',
        lock: false,
        substats: [
          { key: 'critDMG_', value: 14 + i + j },
          { key: 'hp_', value: 10 - i },
          { key: 'enerRech_', value: 6 + j },
          { key: 'eleMas', value: 20 + 2 * i },
        ],
      })
      const owner = roster[i]?.[0]
      if (owner) builds[owner] = { ...builds[owner], [slotKey]: id }
    }
  const job = {
    teamId,
    gender: 'F' as const,
    teamOpt: { ...initTeamOpt(), optimizeWeapons: true },
    maxWorkers: 1,
    lowImpact: true,
    rotation: {
      names: roster.map(([characterKey]) => ({
        characterKey,
        name: characterKey,
      })),
      text: 'Faruzan E Q -> Anastasya E Q -> Vesna E N1 C E Q E N1 C E N1 C E N1 C E',
      opener: '',
      timing: { edits: {} },
      frameData: {},
    },
  }
  const breezeborne = database.weapons.values.find(
    (w) => w.key === 'BreezeborneRefrain'
  )!
  return { database, job, builds, harp, breezeborne }
}

describe("a saved result's session", () => {
  afterEach(() => clearTeamOptSolveMemo())

  it('ranks a weapon a teammate gave up by its own play: the row is what picking it gives', async () => {
    const { database, job, builds, harp, breezeborne } = stellarTeam()
    const result = recalculateTeamOpt(database, job, {
      builds,
      weapons: {},
      optimized: ['Vesna', 'Faruzan', 'Anastasya'],
    })
    const session = (await teamOptResultSession(
      database,
      job,
      result,
      localSolve
    ))!
    const traded = { Anastasya: { weaponId: harp.id } }
    const ranked = (await session.pick(traded, 'Faruzan'))!.rankings
    const row = ranked.weapons.find((o) => o.weaponId === breezeborne.id)!
    const estimate = (row.value / ranked.best) * result.after.total
    const picked = (await session.pick(
      { ...traded, Faruzan: { weaponId: breezeborne.id } },
      'Faruzan'
    ))!
    expect(picked.weapons.Faruzan).toBe(breezeborne.id)
    // (before, its party buff counted as always on: the result's replay has no window for it)
    expect(Math.abs(estimate / picked.after.total - 1)).toBeLessThan(0.01)
  })
})
