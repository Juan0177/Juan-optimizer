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
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as fast from '../fastSearch'
import { initStatus } from '../runSolver'
import {
  recalculateTeamOpt,
  runTeamOpt,
  teamOptResultSession,
} from '../runTeam'
import { clearTeamOptSolveMemo } from '../solveMemo'
import type {
  TeamOptBuilds,
  TeamOptGearComparison,
  TeamOptResult,
  TeamOptSolver,
} from '../solveTypes'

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

  const energyMinimum = (value: number) => ({
    statFilters: {
      [JSON.stringify(['basic', 'enerRech_'])]: [{ value, disabled: false }],
    },
  })
  it.each([
    ['a minimum within reach', energyMinimum(215)],
    ['a minimum out of reach', energyMinimum(900)],
    ['set rules', { artSetExclusion: { [SETS[0]]: [2, 4] } }],
  ] as const)('tries gear on a team that misses %s set since the run', async (_, since) => {
    const { database, job, builds, harp } = stellarTeam()
    database.arts.new({
      setKey: SETS[0],
      slotKey: 'flower',
      mainStatKey: 'hp',
      rarity: 5,
      level: 20,
      location: '',
      lock: false,
      substats: [{ key: 'enerRech_', value: 32.4 }],
    })
    const result = recalculateTeamOpt(database, job, {
      builds,
      weapons: {},
      optimized: ['Vesna', 'Faruzan', 'Anastasya'],
    })
    const [vesna] = database.teams.get(job.teamId)!.loadoutData
    database.optConfigs.set(
      database.teamChars.get(vesna!.teamCharId)!.optConfigId,
      since as Parameters<typeof database.optConfigs.set>[1]
    )

    const session = await teamOptResultSession(
      database,
      job,
      result,
      localSolve
    )
    const picked = (await session!.pick(
      { Anastasya: { weaponId: harp.id } },
      'Anastasya'
    ))!
    expect(picked.weapons.Anastasya).toBe(harp.id)
    expect(picked.builds.Vesna).toEqual(result.builds.Vesna)
    expect(picked.after.total).toBeLessThan(result.after.total * 0.99)
    expect(picked.rankings.weapons.length).toBeGreaterThan(1)
    expect(!!picked.after.unmet.Vesna?.length).toBe('statFilters' in since)
  })

  it('lists a teammate taking the weapon a member gives up for another, worth what picking both gives', async () => {
    const { database, job, builds, harp, breezeborne } = stellarTeam()
    const optimized: CharacterKey[] = ['Vesna', 'Faruzan', 'Anastasya']
    let result: TeamOptResult | undefined
    let rows: TeamOptGearComparison[] = []
    await runTeamOpt(
      database,
      { ...job, rankFrom: { builds, weapons: {}, optimized } },
      initStatus(),
      {
        onResult: (found) => {
          result = found
        },
        onOptions: () => {},
        onGearComparisons: (found) => {
          rows = found
        },
      }
    )
    const session = (await teamOptResultSession(
      database,
      job,
      result!,
      localSolve
    ))!
    const traded = {
      Faruzan: { weaponId: breezeborne.id },
      Anastasya: { weaponId: harp.id },
    }
    const picked = (await session.pick(
      { Anastasya: traded.Anastasya, Faruzan: traded.Faruzan },
      'Faruzan'
    ))!
    const row = rows.find(({ weapons }) =>
      (['Faruzan', 'Anastasya'] as const).every(
        (ck) => weapons[ck] === traded[ck].weaponId
      )
    )!
    expect(row.changed).toEqual(
      expect.arrayContaining(['Faruzan', 'Anastasya'])
    )
    expect(row.after.total / picked.after.total).toBeGreaterThan(0.998)
    const setsIn = (build: Record<string, string | undefined>) => {
      const worn = Object.values(build).map((id) => database.arts.get(id)!)
      return SETS.map((set) => worn.filter((a) => a.setKey === set).length)
        .map((count) => (count >= 4 ? 4 : count >= 2 ? 2 : 0))
        .join()
    }
    for (const { builds, weapons, changed } of rows) {
      for (const ck of optimized)
        if (!changed.includes(ck)) {
          expect(weapons[ck]).toBe(result!.weapons[ck])
          expect(setsIn(builds[ck]!)).toBe(setsIn(result!.builds[ck]!))
        }
      const pieces = Object.values(builds).flatMap((b) => Object.values(b!))
      expect(new Set(pieces).size).toBe(pieces.length)
      expect(new Set(Object.values(weapons)).size).toBe(optimized.length)
    }
    // (the best ones are as good as the same weapons and sets picked by hand, whoever is first)
    const best = Math.max(...rows.map(({ after }) => after.total))
    for (const { builds, weapons, changed, after } of rows) {
      if (after.total < best * 0.99) continue
      for (const order of [changed, [...changed].reverse()]) {
        const byHand = await session.pick(
          Object.fromEntries(
            order.map((ck) => {
              const counts = setsIn(builds[ck]!).split(',')
              const set = SETS[counts.indexOf('4')]
              const pair = SETS.filter((_, i) => counts[i] === '2')
              return [
                ck,
                {
                  weaponId: weapons[ck],
                  ...(set
                    ? { set }
                    : pair.length === 2 && {
                        setPair: pair as [ArtifactSetKey, ArtifactSetKey],
                      }),
                },
              ]
            })
          ),
          order.at(-1)!
        )
        if (byHand)
          expect(after.total / byHand.after.total).toBeGreaterThan(0.9995)
      }
    }
  })

  /** The team's session, with a second piece of Vesna's set in some slots */
  async function withSpares() {
    const { database, job, builds, breezeborne } = stellarTeam()
    const spares = (['flower', 'goblet', 'circlet'] as const).map(
      (slotKey, i) =>
        database.arts.new({
          setKey: SETS[0],
          slotKey,
          mainStatKey: MAIN[slotKey],
          rarity: 5,
          level: 20,
          location: '',
          lock: false,
          substats: [
            { key: 'critDMG_', value: 21 + i },
            { key: 'hp_', value: 5 },
            { key: 'enerRech_', value: 6 },
            { key: 'eleMas', value: 20 },
          ],
        })
    )
    const own = {
      weaponId: database.weapons.values.find((w) => w.key === 'FavoniusSword')!
        .id,
    }
    const sessionOf = async (builds: TeamOptBuilds) => {
      const result = recalculateTeamOpt(database, job, {
        builds,
        weapons: {},
        optimized: ['Vesna', 'Faruzan', 'Anastasya'],
      })
      const session = await teamOptResultSession(
        database,
        job,
        result,
        localSolve
      )
      return { result, session: session! }
    }
    // (as a run leaves her: in the best build of the set)
    const first = await sessionOf(builds as TeamOptBuilds)
    const best = await first.session.pick(
      { Vesna: { ...own, set: SETS[0] } },
      'Vesna'
    )
    const { result, session } = await sessionOf(best!.builds)
    const ranked = (await session.rankings(
      { builds: result.builds, weaponIds: result.weapons },
      'Vesna',
      own
    ))!
    return { database, job, result, session, own, ranked, spares, breezeborne }
  }

  it('ranks the builds in the sets a member has, its own among them', async () => {
    const { database, result, ranked, spares } = await withSpares()
    const same = ranked.sameSets!
    expect(same.length).toBeGreaterThan(3)
    const own = same.find(
      ({ artifactIds }) =>
        JSON.stringify(artifactIds) === JSON.stringify(result.builds.Vesna)
    )!
    expect(own.value / ranked.best).toBeCloseTo(1, 9)
    const used = new Set<string>()
    for (const [i, { artifactIds, value }] of same.entries()) {
      const ids = Object.values(artifactIds!) as string[]
      expect(ids.every(Boolean)).toBe(true)
      expect(
        ids.filter((id) => database.arts.get(id)!.setKey === SETS[0]).length
      ).toBeGreaterThanOrEqual(4)
      // (a teammate's piece is not one to swap in)
      for (const ck of ['Faruzan', 'Anastasya'] as const)
        for (const id of Object.values(result.builds[ck]!))
          expect(ids).not.toContain(id)
      // (two builds can be worth the same, up to a float's last digit)
      if (i) expect(value / same[i - 1].value).toBeLessThanOrEqual(1 + 1e-12)
      for (const id of ids) used.add(id)
    }
    expect(spares.some((id) => used.has(id))).toBe(true)
  })

  it('ranks a member’s own weapon no lower than the build it has', async () => {
    const { result, session, own, spares } = await withSpares()
    const ofOwn = async () => {
      clearTeamOptSolveMemo()
      const { best, weapons } = (await session.rankings(
        { builds: result.builds, weaponIds: result.weapons },
        'Vesna',
        own,
        undefined,
        'weapons'
      ))!
      const row = weapons.find(({ weaponId }) => weaponId === own.weaponId)!
      return row.value / best
    }
    const reached = await ofOwn()
    expect(reached).toBeGreaterThanOrEqual(1 - 1e-9)
    // (a search that falls short of it, as it sees none of the better pieces: a proof gives the row)
    const { fastSearch } = fast
    const spy = vi
      .spyOn(fast, 'fastSearch')
      .mockImplementation(async (problem, ...asked) => {
        const arts = problem.arts.filter(
          ({ id, setKey }) => setKey === SETS[0] && !spares.includes(id)
        )
        const found = await fastSearch({ ...problem, arts }, ...asked)
        expect(found!.feasible).toBe(true)
        return found
      })
    const proven = await ofOwn()
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
    expect(proven).toBeCloseTo(reached, 9)
  })

  it('leaves them out when only the weapons are ranked', async () => {
    const { result, session, own } = await withSpares()
    const ranked = await session.rankings(
      { builds: result.builds, weaponIds: result.weapons },
      'Vesna',
      own,
      undefined,
      'weapons'
    )
    expect(ranked!.sameSets).toBeUndefined()
  })

  it('shows the team with one of them picked: those very pieces, worth what its row says', async () => {
    const { result, session, own, ranked } = await withSpares()
    for (const { artifactIds, value } of ranked.sameSets!.slice(1)) {
      const picked = (await session.pick(
        { Vesna: { ...own, artifactIds } },
        'Vesna'
      ))!
      expect(picked.builds.Vesna).toEqual(artifactIds)
      expect(picked.builds.Faruzan).toEqual(result.builds.Faruzan)
      expect(picked.weapons.Vesna).toBe(own.weaponId)
      const estimate = (value / ranked.best) * result.after.total
      expect(Math.abs(estimate / picked.after.total - 1)).toBeLessThan(0.01)
      // (ranked again under it, builds worth the same: the way back is among them)
      const again = picked.rankings.sameSets!
      expect(again.map((o) => o.artifactIds)).toContainEqual(
        result.builds.Vesna
      )
      for (const [i, option] of again.entries())
        expect(option.value / ranked.sameSets![i].value).toBeCloseTo(1, 4)
    }
  })

  it('keeps them for a set picked, and adds up with a teammate’s pick', async () => {
    const { session, own, breezeborne } = await withSpares()
    const base = { ...own, set: SETS[0] }
    const { rankings } = (await session.pick({ Vesna: base }, 'Vesna'))!
    const { artifactIds } = rankings.sameSets![1]
    const both = (await session.pick(
      {
        Vesna: { ...base, artifactIds },
        Anastasya: { weaponId: breezeborne.id },
      },
      'Anastasya'
    ))!
    expect(both.builds.Vesna).toEqual(artifactIds)
    const ids = Object.values(both.builds).flatMap((b) => Object.values(b!))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('goes back to the best build when a piece of it is a teammate’s or gone', async () => {
    const { database, result, session, own, ranked } = await withSpares()
    const { artifactIds } = ranked.sameSets![1]
    for (const flower of [
      result.builds.Faruzan!.flower,
      'artifact_missing',
      undefined,
    ]) {
      const picked = (await session.pick(
        { Vesna: { ...own, artifactIds: { ...artifactIds!, flower } } },
        'Vesna'
      ))!
      expect(picked.builds.Vesna).toEqual(result.builds.Vesna)
    }
    expect(database.arts.get('artifact_missing')).toBeUndefined()
  })
})
