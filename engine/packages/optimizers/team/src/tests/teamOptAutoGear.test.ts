import { SandboxStorage } from '@genshin-optimizer/common/database'
import { teamRotationNodes } from '@genshin-optimizer/engine/team'
import {
  allArtifactSlotKeys,
  artSlotMainKeys,
  type CharacterKey,
  charKeyToLocCharKey,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact, LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { preprocess, solveLocal } from '@genshin-optimizer/gi/solver'
import { compactArtifacts } from '@genshin-optimizer/gi/solver-tc'
import { constant, dynRead, prod } from '@genshin-optimizer/gi/wr'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { evaluateTeamNodes } from '../evaluate'

import { initStatus } from '../runSolver'
import {
  recalculateTeamOpt,
  runTeamOpt,
  teamOptRotationForRun,
  withReplayedPicks,
} from '../runTeam'
import { optimizeTeam } from '../solve'
import { clearTeamOptSolveMemo, solveKey, solveMemo } from '../solveMemo'
import type { TeamOptResult, TeamOptSession } from '../solveTypes'
import { createTeamSetup } from '../teamSetup'
import { createTeamSteps } from '../teamSteps'
import { localSolve, optimizeAndCheck } from './teamOptCertificate'

const MEMBERS: CharacterKey[] = ['Mitya', 'Alyosha', 'Anastasya', 'Escoffier']

/** Escoffier with Deathmatch R1, her Deathmatch switch as given */
function setup(stack?: string) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of MEMBERS)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
  const ids = MEMBERS.map((k) => database.teamChars.new(k))
  const teamId = database.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  database.weapons.new({
    key: 'Deathmatch',
    level: 90,
    ascension: 6,
    refinement: 1,
    location: 'Escoffier',
    lock: false,
  })
  if (stack)
    database.teamChars.set(ids[3], {
      conditional: { Deathmatch: { stack } } as never,
    })
  return { database, teamId }
}
/** A Frosty Parfait hit while Mitya is on the field */
const parfait = (database: ArtCharDatabase, teamId: string, own = true) => {
  const attacks = {
    Escoffier: [
      {
        path: ['skill', 'parfaitDmg'],
        hits: 1,
        hitMode: 'avgHit' as const,
        onField: 'Mitya' as CharacterKey,
      },
    ],
  }
  const nodes = teamRotationNodes(database, teamId, 'F', {
    arts: {},
    attacks,
    ...(own ? {} : { ownBuild: false }),
  })!
  return evaluateTeamNodes(database, teamId, attacks, nodes).total
}

describe('Team optimize decides the gear effects nobody set', () => {
  it('counts Deathmatch off the field by rule (one target: fewer than 2 opponents)', () => {
    const auto = setup()
    const set = setup('oneOrNone')
    expect(parfait(auto.database, auto.teamId)).toBeCloseTo(
      parfait(set.database, set.teamId),
      6
    )
    // (the ATK bonus: without the rule it is lower)
    expect(parfait(auto.database, auto.teamId)).toBeGreaterThan(
      parfait(auto.database, auto.teamId, false) * 1.1
    )
  })

  it('keeps a switch set by hand', () => {
    const auto = setup()
    const two = setup('moreThanOne')
    expect(parfait(two.database, two.teamId)).toBeLessThan(
      parfait(auto.database, auto.teamId)
    )
  })
})

function inventory(roster: [CharacterKey, WeaponKey][], spare: WeaponKey) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const add = (key: WeaponKey, owner?: CharacterKey) =>
    database.weapons.new({
      key,
      location: owner ? charKeyToLocCharKey(owner) : '',
      level: 90,
      ascension: 6,
      refinement:
        key === 'SacrificialSword' || key === 'HarbingerOfDawn' ? 5 : 1,
      lock: false,
    })
  const loadoutData = roster.map(([key, weapon]) => {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
    add(weapon, key)
    return { teamCharId: database.teamChars.new(key) }
  })
  const teamId = database.teams.new({
    loadoutData: loadoutData as LoadoutDatum[],
  })
  const id = add(spare)
  const teamOpt = {
    ...initTeamOpt(),
    optimizeWeapons: true,
    includedWeapons: [id],
  }
  const job = {
    teamId,
    gender: 'F' as const,
    teamOpt,
    maxWorkers: 1,
    lowImpact: true,
    rotation: {
      names: roster.map(([characterKey]) => ({
        characterKey,
        name: characterKey,
      })),
      text: 'Xingqiu E E?',
      opener: '',
      timing: { rotations: 1, edits: {} },
      frameData: {},
    },
  }
  return { database, teamId, job, weapon: database.weapons.get(id)! }
}

function poolPerSlot(count: number) {
  return allArtifactSlotKeys.flatMap((slotKey) =>
    Array.from(
      { length: count },
      (_, i): ICachedArtifact => ({
        id: slotKey + i,
        setKey: 'GladiatorsFinale',
        slotKey,
        rarity: 5,
        level: 0,
        mainStatKey: artSlotMainKeys[slotKey][0],
        mainStatVal: 0,
        location: '',
        lock: false,
        substats: [],
        unactivatedSubstats: undefined,
      })
    )
  )
}

/**
 * Furina optimized, Neuvillette kept: as Pneuma's Singer she heals him while his Charged Attacks
 * drain his HP, so her Max HP sets how much HP his A4 and Fanfare read in the play. Her pieces: an
 * HP% or a CRIT Rate circlet.
 */
function healerTeam() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const roster: [CharacterKey, WeaponKey][] = [
    ['Furina', 'FavoniusSword'],
    ['Neuvillette', 'SacrificialJade'],
  ]
  const loadoutData = roster.map(([key, weapon]) => {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
    database.weapons.new({
      key: weapon,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
    return { teamCharId: database.teamChars.new(key) }
  })
  const teamId = database.teams.new({
    loadoutData: loadoutData as LoadoutDatum[],
  })
  const pieces: [ICachedArtifact['slotKey'], string, string, number][] = [
    ['flower', 'hp', 'critDMG_', 20],
    ['plume', 'atk', 'critDMG_', 20],
    ['sands', 'hp_', 'critDMG_', 10],
    ['goblet', 'hydro_dmg_', 'critDMG_', 10],
    ['circlet', 'hp_', 'critRate_', 10],
    ['circlet', 'critRate_', 'critDMG_', 10],
  ]
  for (const [slotKey, mainStatKey, key, value] of pieces)
    database.arts.new({
      setKey: 'GladiatorsFinale',
      slotKey,
      rarity: 5,
      level: 20,
      mainStatKey: mainStatKey as never,
      location: '',
      lock: false,
      substats: [{ key: key as never, value }],
    })
  const job = {
    teamId,
    gender: 'F' as const,
    teamOpt: { ...initTeamOpt(), keep: ['Neuvillette' as const] },
    maxWorkers: 1,
    lowImpact: true,
    rotation: {
      names: roster.map(([characterKey]) => ({
        characterKey,
        name: characterKey,
      })),
      text: 'Furina CA E Q -> Neuvillette E Q CA CA CA CA',
      opener: '',
      timing: { edits: {} },
      frameData: {},
    },
  }
  return { database, job }
}

describe('gear-dependent team objectives across runs', () => {
  afterEach(() => {
    clearTeamOptSolveMemo()
    vi.unstubAllGlobals()
  })

  it('skips stale inspector work and shares a pending pick with the live view', async () => {
    const { database, job, weapon } = inventory(
      [['Xingqiu', 'SacrificialSword']],
      'MistsplitterReforged'
    )
    const solve = vi.fn(async () => ({ value: 20, artifactIds: [] }))
    let session: TeamOptSession | undefined
    await optimizeTeam({
      ...job,
      database,
      teamOpt: {
        ...job.teamOpt,
        attacks: teamOptRotationForRun(database, job)!.base.attacks,
      },
      solve,
      maxRounds: 0,
      onSession: (s) => {
        session = s
      },
    })
    const picks = { Xingqiu: { weaponId: weapon.id } }
    const stale = vi.fn()
    const live = vi.fn()
    const stopped = { isCancelled: () => true, onFigures: stale }
    await session!.pick(picks, 'Xingqiu', stopped)
    expect(solve).not.toHaveBeenCalled()
    let cancelled = false
    const old = session!.pick(picks, 'Xingqiu', {
      isCancelled: () => cancelled,
      onFigures: stale,
    })
    cancelled = true
    let done = false
    const current = session!.pick(picks, 'Xingqiu', {
      isCancelled: () => done,
      onFigures: (view) => {
        live(view.weapons)
        done = true
      },
    })
    await Promise.all([old, current])
    expect(stale).not.toHaveBeenCalled()
    expect(live).toHaveBeenCalledWith({ Xingqiu: weapon.id })
    expect(solve).toHaveBeenCalledTimes(1)
  })

  it('counts a missing stat as zero only in slots with a piece missing it', () => {
    const { database, job } = inventory(
      [['Xingqiu', 'SacrificialSword']],
      'MistsplitterReforged'
    )
    const settings = {
      ...job,
      database,
      teamOpt: {
        ...job.teamOpt,
        attacks: teamOptRotationForRun(database, job)!.base.attacks,
      },
      maxRounds: 1,
      solve: async () => undefined,
      isCancelled: () => false,
      onStep: undefined,
    }
    const { ceilingsIn } = createTeamSteps(createTeamSetup(settings)!, settings)
    const arts = poolPerSlot(2)
    arts[0] = { ...arts[0], setKey: 'WanderersTroupe' }
    const pieces = dynRead('GladiatorsFinale')
    const negative = prod(-1, pieces)
    expect(ceilingsIn([{ value: pieces, min: 5 }], arts)).toEqual({
      most: [5],
      reachable: true,
    })
    expect(ceilingsIn([{ value: negative, min: -4 }], arts)).toEqual({
      most: [-4],
      reachable: true,
    })
    expect(ceilingsIn([{ value: negative, min: -3 }], arts).reachable).toBe(
      false
    )
  })

  it('recovers the only legal two-pair build when both pairs fall outside the Quick shortlist', async () => {
    vi.stubGlobal('navigator', {})
    const { database, job } = inventory(
      [['Xingqiu', 'SacrificialSword']],
      'MistsplitterReforged'
    )
    const singles = [
      'WanderersTroupe',
      'NoblesseOblige',
      'BlizzardStrayer',
      'ThunderingFury',
      'ViridescentVenerer',
    ] as const
    const arts = poolPerSlot(41)
    for (const [i, art] of arts.entries()) {
      const slot = Math.floor(i / 41)
      art.setKey =
        i % 41 !== 40 || slot === 4
          ? singles[slot]
          : slot < 2
            ? 'GladiatorsFinale'
            : 'EmblemOfSeveredFate'
    }
    const sizes: number[] = []
    const setup = createTeamSetup({
      ...job,
      database,
      maxRounds: 1,
      teamOpt: {
        ...job.teamOpt,
        attacks: teamOptRotationForRun(database, job)!.base.attacks,
      },
      solve: async ({ arts, objective, constraints, exclusion }) => {
        sizes.push(arts.length)
        return solveLocal(
          preprocess({
            arts: compactArtifacts(arts, 0, false),
            optimizationTarget: objective,
            constraints,
            exclusion,
            topN: 1,
          }),
          exclusion
        ).builds[0]
      },
    })!
    const input = {
      characterKey: 'Xingqiu' as const,
      arts,
      objective: constant(10),
      constraints: [],
      mainStatAssumptionLevel: 0,
      exclusion: { rainbow: [2, 4] as (2 | 4)[] },
    }
    const found = await setup.solve(input, true)
    expect(found?.artifactIds).toEqual(
      expect.arrayContaining(
        allArtifactSlotKeys.slice(0, 4).map((slot) => `${slot}40`)
      )
    )
    expect(found?.value).toBe(10)
    expect(sizes[0]).toBeLessThan(arts.length)
    expect(sizes[1]).toBe(arts.length)
    expect(await setup.solve(input, false)).toEqual(found)
    expect(sizes).toHaveLength(2)
  })

  it('ignores a reduced-pool miss when Quick can search the whole inventory', async () => {
    const { database, job } = inventory(
      [['Xingqiu', 'SacrificialSword']],
      'MistsplitterReforged'
    )
    const best = { value: 10, artifactIds: ['flower0'] }
    const solve = vi.fn(async () => best)
    const setup = createTeamSetup({
      ...job,
      database,
      teamOpt: {
        ...job.teamOpt,
        attacks: teamOptRotationForRun(database, job)!.base.attacks,
      },
      maxRounds: 1,
      solve,
    })!
    // 41^5 fits the GPU background limit but exceeds the CPU limit.
    const input = {
      characterKey: 'Xingqiu' as const,
      arts: poolPerSlot(41),
      objective: constant(10),
      constraints: [],
      mainStatAssumptionLevel: 0,
      exclusion: {},
      background: true,
    }
    const { key } = solveKey(input)
    solveMemo.set(`${key}|quick`, { below: Number.NEGATIVE_INFINITY })
    vi.stubGlobal('navigator', { gpu: {} })
    expect(await setup.solve(input, true)).toEqual(best)
    vi.stubGlobal('navigator', {})
    expect(await setup.solve(input, true)).toEqual(best)
    expect(await setup.solve(input, false)).toEqual(best)
    expect(solve).toHaveBeenCalledTimes(1)
  })

  it('compiles the Full proc timeline even when Quick already replayed a Sacrificial teammate', () => {
    const { database, job, weapon } = inventory(
      [
        ['Fischl', 'TheStringless'],
        ['Xingqiu', 'SacrificialSword'],
      ],
      'SkywardHarp'
    )
    job.rotation.text += '\nFischl N5 N5 N5 N5'
    const score = (fullSearch: boolean) => {
      const teamOpt = { ...job.teamOpt, fullSearch }
      const rotation = teamOptRotationForRun(database, { ...job, teamOpt })!
      const setup = createTeamSetup({
        ...job,
        database,
        teamOpt: { ...teamOpt, attacks: rotation.base.attacks },
        rotationForWeapons: rotation.forWeapons,
        rotationKey: rotation.key,
        maxRounds: 4,
        solve: async () => undefined,
      })!
      const { state } = setup
      const problem = setup.problemIn(state, 'Fischl', weapon)!
      const selected = {
        ...state,
        weaponIds: { ...state.weaponIds, Fischl: weapon.id },
      }
      const expected = setup.evaluateIn(selected)!.total
      expect(setup.currentIn(state, 'Fischl', problem).value).toBeCloseTo(
        expected,
        6
      )
      return expected
    }
    const quick = score(false)
    const full = score(true)
    expect(full).toBeGreaterThan(quick)
    clearTeamOptSolveMemo()
    expect(score(true)).toBeCloseTo(full, 6)
    expect(score(false)).toBeCloseTo(quick, 6)
  })

  it('shows the Quick finalist with its own weapon proc, matching Recalculate', async () => {
    const { database, job, weapon } = inventory(
      [['Fischl', 'TheStringless']],
      'SkywardHarp'
    )
    job.rotation.text = 'Fischl N5 N5 N5 N5'
    const rankFrom = {
      builds: {},
      weapons: { Fischl: weapon.id },
      optimized: ['Fischl' as const],
    }
    const refreshed = recalculateTeamOpt(database, job, rankFrom)
    let result: TeamOptResult | undefined
    await runTeamOpt(
      database,
      { ...job, rankFrom, ranking: false },
      initStatus(),
      {
        onResult: (r) => {
          result = r
        },
        onOptions: () => {},
      }
    )
    expect(result?.after.total).toBeCloseTo(refreshed.after.total, 6)
    expect(
      result?.attacks?.Fischl?.filter((a) => a.path[0] === 'weapon:SkywardHarp')
    ).toHaveLength(1)
    expect(result?.before.total).toBeCloseTo(refreshed.after.total, 6)
  })

  it("shows a pick's figures with its own replay, as the run's result: a Quick candidate's proc counts once picked", async () => {
    const { database, job, weapon } = inventory(
      [['Fischl', 'TheStringless']],
      'SkywardHarp'
    )
    job.rotation.text = 'Fischl N5 N5 N5 N5'
    const rankFrom = {
      builds: {},
      weapons: {},
      optimized: ['Fischl' as const],
    }
    let result: TeamOptResult | undefined
    await runTeamOpt(
      database,
      { ...job, rankFrom, ranking: false },
      initStatus(),
      {
        onResult: (r) => {
          result = r
        },
        onOptions: () => {},
      }
    )
    let session: TeamOptSession | undefined
    await optimizeTeam({
      ...job,
      database,
      teamOpt: { ...job.teamOpt, attacks: result!.attacks! },
      solve: async () => ({ value: 1, artifactIds: [] }),
      maxRounds: 0,
      from: result,
      onSession: (s) => {
        session = s
      },
    })
    const picks = { Fischl: { weaponId: weapon.id } }
    const own = await session!.pick(picks, 'Fischl')
    const figures = vi.fn()
    const shown = await withReplayedPicks(database, job, session!).pick(
      picks,
      'Fischl',
      { onFigures: figures }
    )
    const replayed = recalculateTeamOpt(database, job, {
      builds: shown!.builds,
      weapons: shown!.weapons,
      optimized: ['Fischl'],
    })
    expect(shown!.weapons.Fischl).toBe(weapon.id)
    expect(shown!.after.total).toBeCloseTo(replayed.after.total, 6)
    expect(shown!.rotationTime).toBe(replayed.rotationTime)
    expect(
      shown!.attacks?.Fischl?.filter((a) => a.path[0] === 'weapon:SkywardHarp')
    ).toHaveLength(1)
    expect(figures).toHaveBeenCalledWith(
      expect.objectContaining({ after: shown!.after })
    )
    expect(shown!.rankings.weapons.map((o) => o.weaponId)).toEqual(
      own!.rankings.weapons.map((o) => o.weaponId)
    )
    // (the session's own figure: the run's shared play, without the proc)
    expect(own!.after.total).toBeLessThan(shown!.after.total * 0.99)
  })

  it('publishes only the chosen set effects on a Full Mizuki rotation', async () => {
    const { database, job } = inventory(
      [
        ['YumemizukiMizuki', 'TheWidsith'],
        ['TravelerCryo', 'FavoniusSword'],
      ],
      'UrakuMisugiri'
    )
    job.rotation.text = 'TravelerCryo E CA Q -> YumemizukiMizuki E W3'
    // Golden Troupe splits attacks into buff windows even when the build leaves it out.
    for (const slotKey of allArtifactSlotKeys.slice(0, 4))
      database.arts.new({
        setKey: 'GoldenTroupe',
        slotKey,
        mainStatKey:
          slotKey === 'flower' ? 'hp' : slotKey === 'plume' ? 'atk' : 'atk_',
        rarity: 5,
        level: 20,
        location: '',
        lock: false,
        substats: [
          { key: 'eleMas', value: 42 },
          { key: 'critRate_', value: 7 },
          { key: 'critDMG_', value: 14 },
          { key: 'enerRech_', value: 11.7 },
        ],
      })
    const rankFrom = {
      builds: {},
      weapons: {},
      optimized: job.rotation.names.map((m) => m.characterKey),
    }
    const request = {
      ...job,
      teamOpt: { ...job.teamOpt, fullSearch: true, optimizeWeapons: false },
      rankFrom,
      ranking: false,
    }
    let result: TeamOptResult | undefined
    await runTeamOpt(database, request, initStatus(), {
      onResult: (r) => {
        result = r
      },
      onOptions: () => {},
    })
    const exact = recalculateTeamOpt(database, request, rankFrom)
    expect(result?.attacks?.YumemizukiMizuki).toHaveLength(
      exact.attacks!.YumemizukiMizuki!.length
    )
    expect(result?.attacks).toEqual(exact.attacks)
    expect(result?.after).toEqual(exact.after)
  })

  it('updates Harbinger of Dawn when Ayaka starts above its HP threshold', () => {
    const { database, teamId, job, weapon } = inventory(
      [['KamisatoAyaka', 'AmenomaKageuchi']],
      'HarbingerOfDawn'
    )
    const teamOpt = { ...job.teamOpt, fullSearch: true }
    teamOpt.attacks = {
      KamisatoAyaka: [
        { path: ['burst', 'cutting'], hits: 19, hitMode: 'avgHit' },
      ],
    }
    const score = (hp: number) => {
      database.teams.set(teamId, {
        teamOpt,
        fightSettings: { startHp: { KamisatoAyaka: hp } },
      })
      const setup = createTeamSetup({
        ...job,
        database,
        teamOpt,
        maxRounds: 4,
        solve: async () => undefined,
      })!
      const problem = setup.problemIn(setup.state, 'KamisatoAyaka', weapon)!
      const expected = setup.evaluateIn({
        ...setup.state,
        weaponIds: { KamisatoAyaka: weapon.id },
      })!.total
      expect(
        setup.currentIn(setup.state, 'KamisatoAyaka', problem).value
      ).toBeCloseTo(expected, 6)
      return expected
    }
    const low = score(50)
    expect(score(100)).toBeGreaterThan(low)
    expect(score(50)).toBeCloseTo(low, 6)
  })

  it('keeps the reference time from the actual starting gear, including a warm start', async () => {
    const { database, job, weapon } = inventory(
      [['Xingqiu', 'SacrificialSword']],
      'MistsplitterReforged'
    )
    const rotation = teamOptRotationForRun(database, job)!
    const run = (warm: boolean) =>
      optimizeTeam({
        ...job,
        database,
        teamOpt: { ...job.teamOpt, attacks: rotation.base.attacks },
        rotationKey: rotation.key,
        rotationForWeapons: rotation.forWeapons,
        solve: async () => undefined,
        maxRounds: 0,
        from: warm
          ? { builds: {}, weapons: { Xingqiu: weapon.id } }
          : undefined,
      })
    const [own, warm] = [await run(false), await run(true)]
    const selected = rotation.forWeapons!({ Xingqiu: weapon })!
    expect(own!.beforeRotationTime).toBe(rotation.base.rotationTime)
    expect(warm!.beforeRotationTime).toBe(selected.rotationTime)
    expect(own!.beforeRotationTime).toBeGreaterThan(warm!.beforeRotationTime!)
  })

  it("scores the builds found with their own stat-driven effects, as their replay: a healer's Max HP", async () => {
    const { database, job } = healerTeam()
    const rotation = teamOptRotationForRun(database, job)!
    let session: TeamOptSession | undefined
    const result = (await optimizeAndCheck({
      ...job,
      database,
      teamOpt: { ...job.teamOpt, attacks: rotation.base.attacks },
      rotationForWeapons: rotation.forWeapons,
      rotationKey: rotation.key,
      solve: localSolve,
      onSession: (s) => {
        session = s
      },
    }))!
    const replayed = recalculateTeamOpt(database, job, result).after.total
    // (before, the run read Furina's stats from her saved build, no artifacts: 0.33% over)
    expect(Math.abs(result.after.total / replayed - 1)).toBeLessThan(1e-9)
    expect(Math.abs(session!.best / replayed - 1)).toBeLessThan(1e-9)
    const ids = (slotKey: string) =>
      database.arts.values.filter((a) => a.slotKey === slotKey).map((a) => a.id)
    const [flower, plume, sands, goblet] = [
      'flower',
      'plume',
      'sands',
      'goblet',
    ].map((slotKey) => ids(slotKey)[0])
    const builds = ids('circlet').map((circlet) => ({
      flower,
      plume,
      sands,
      goblet,
      circlet,
    }))
    const byReplay = builds.map((build) => ({
      build,
      total: recalculateTeamOpt(database, job, {
        builds: { Furina: build },
        weapons: {},
        optimized: ['Furina'],
      }).after.total,
    }))
    const best = byReplay.reduce((a, b) => (b.total > a.total ? b : a))
    expect(result.builds.Furina).toEqual(best.build)
    expect(replayed).toBeCloseTo(best.total, 6)
  })
})
