import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  type ArtifactSetKey,
  type ArtifactSlotKey,
  allArtifactSlotKeys,
  type CharacterKey,
  charKeyToLocCharKey,
  type SubstatKey,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  ArtCharDatabase,
  initTeamOpt,
  initTeamOptAttack,
  type LoadoutDatum,
} from '@genshin-optimizer/gi/db'
import { afterEach, describe, expect, it } from 'vitest'
import { type OptimizeTeamRequest, optimizeTeam } from '../solve'
import { clearTeamOptSolveMemo } from '../solveMemo'
import { TeamOptRequirementsUnmet, type TeamOptResult } from '../solveTypes'
import { checkFreeArtifacts } from '../teamFinalCheck'
import { createTeamSetup } from '../teamSetup'
import { createTeamSteps } from '../teamSteps'
import { localSolve, optimizeAndCheck } from './teamOptCertificate'

afterEach(clearTeamOptSolveMemo)

function setup(roster: [CharacterKey, WeaponKey][]) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const loadoutData = roster.map(([key, weapon]) => {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 10, skill: 10, burst: 10 },
    })
    database.weapons.new({
      key: weapon,
      location: charKeyToLocCharKey(key),
      level: 90,
      ascension: 6,
      refinement: 1,
      lock: false,
    })
    return { teamCharId: database.teamChars.new(key) }
  })
  const teamId = database.teams.new({
    loadoutData: loadoutData as LoadoutDatum[],
    enemyOverride: { enemyLevel: 100 },
  } as never)
  const mains = {
    flower: 'hp',
    plume: 'atk',
    sands: 'atk_',
    goblet: 'atk_',
    circlet: 'critRate_',
  } as const
  const add = (
    slotKey: ArtifactSlotKey,
    stats: Partial<Record<SubstatKey, number>>,
    wearer?: CharacterKey,
    setKey: ArtifactSetKey = 'HeartOfTheFurnace'
  ) =>
    database.arts.new({
      slotKey,
      setKey,
      rarity: 5,
      level: 20,
      lock: false,
      location: wearer ? charKeyToLocCharKey(wearer) : '',
      mainStatKey: mains[slotKey],
      substats: Object.entries(stats)
        .filter(([k]) => k !== mains[slotKey])
        .slice(0, 4)
        .map(([key, value]) => ({ key: key as SubstatKey, value })),
    })
  const config = (index: number) =>
    database.teamChars.get(loadoutData[index].teamCharId)!.optConfigId
  const pair = () => [
    add(
      'goblet',
      { eleMas: 23, critDMG_: 25.6, critRate_: 7, def_: 5.8 },
      'Anastasya',
      'EmblemOfSeveredFate'
    ),
    add(
      'goblet',
      { hp_: 5.8, hp: 837, critDMG_: 17.1, critRate_: 7 },
      undefined,
      'GildedDreams'
    ),
  ]
  const request = { database, teamId, gender: 'F' as const, solve: localSolve }
  return { request, database, config, add, pair }
}

/** Three members after the same few goblets, each barred from some of them */
function threeGoblets() {
  const roster: [CharacterKey, WeaponKey][] = [
    ['Anastasya', 'Silverdawn'],
    ['Fischl', 'SkywardHarp'],
    ['Amber', 'SkywardHarp'],
  ]
  const { request, database, config, add, pair } = setup(roster)
  for (const [key] of roster)
    for (const slot of allArtifactSlotKeys)
      if (slot !== 'goblet')
        add(
          slot,
          {
            critRate_: 7,
            critDMG_: 14,
            eleMas: 42,
            enerRech_: 11.7,
            def_: 14.6,
          },
          key === 'Amber' ? undefined : key
        )
  const other = (critDMG_: number) =>
    add(
      'goblet',
      { critRate_: 7, critDMG_, eleMas: 23, def_: critDMG_ < 15 ? 21.9 : 5.8 },
      undefined,
      'NoblesseOblige'
    )
  const ids = [other(32.6), other(28), ...pair(), other(10.9)]
  const banned = [[1, 4], [2], [2, 3]]
  banned.forEach((indices, i) =>
    database.optConfigs.set(config(i), {
      artExclusion: indices.map((j) => ids[j]),
    })
  )
  const attacks = Object.fromEntries(
    roster.map(([key], i) => [
      key,
      [initTeamOptAttack(['normal', '0'], [86, 63, 86][i])],
    ])
  )
  return {
    ids,
    keys: roster.map(([key]) => key),
    request: { ...request, teamOpt: { ...initTeamOpt(), attacks } },
  }
}

it('hands the goblets out as the whole team needs them', async () => {
  const { ids, keys, request } = threeGoblets()
  let published: TeamOptResult | undefined
  const result = await optimizeAndCheck({
    ...request,
    builds: 2,
    skipRankings: true,
    onResult: (r) => {
      published = r
    },
  })
  expect(keys.map((key) => published?.builds[key]?.goblet)).toEqual([
    ids[2],
    ids[1],
    ids[0],
  ])
  expect(published?.after.total).toBeCloseTo(467075.910752, 4)
  expect(result?.alternatives?.[0]?.after.total).toBeLessThan(
    result!.after.total
  )
})

it('takes a better piece nobody wears any more', async () => {
  const { ids, keys, request } = threeGoblets()
  const setup = createTeamSetup({ ...request, maxRounds: 4 })!
  const { state } = setup
  for (const [i, id] of [ids[2], ids[3], ids[0]].entries())
    state.builds[keys[i]]!.goblet = id
  const before = setup.settledIn(state)!.total
  const limited = await checkFreeArtifacts(
    setup,
    createTeamSteps(setup, {
      ...request,
      maxRounds: 4,
      isCancelled: () => false,
      onStep: undefined,
    }),
    request.teamOpt,
    () => false
  )
  expect(limited).toBe(false)
  expect(keys.map((key) => state.builds[key]?.goblet)).toEqual([
    ids[2],
    ids[1],
    ids[0],
  ])
  expect(setup.settledIn(state)!.total).toBeGreaterThan(before)
})

it('keeps a feasible upgrade when higher scoring pieces miss the CRIT Rate minimum', async () => {
  const { request, database, config, add, pair } = setup([
    ['Anastasya', 'Silverdawn'],
  ])
  // (repeated profiles: too many builds to sweep on the CPU, and still quick to search)
  for (let i = 0; i < 46; i++) {
    add(
      'flower',
      i % 2
        ? { critDMG_: 38.9, hp_: 5.8, def: 23, def_: 5.8 }
        : { critRate_: 3.9, hp_: 5.8, def: 69, def_: 21.9 }
    )
    for (const slot of ['plume', 'sands', 'circlet'] as const)
      add(slot, {
        critRate_: 15.6,
        ...(slot === 'circlet' ? { enerRech_: 11.7 } : {}),
        def: 23,
        def_: slot === 'circlet' ? 14.6 : 5.8,
        hp: 837,
      })
  }
  const rates = [2.7, 3.1, 3.5, 3.9, 5.4, 5.8, 6.2, 6.6]
  const damage = [43.5, 42, 40.4, 38.9, 32.6, 31.1, 29.5, 28]
  for (let i = 0; i < 25; i++)
    add(
      'goblet',
      {
        critRate_: rates[i % 8],
        critDMG_: damage[i % 8],
        eleMas: 23,
        enerRech_: 5.8,
      },
      undefined,
      'EmblemOfSeveredFate'
    )
  const [better] = pair()
  database.optConfigs.set(config(0), {
    statFilters: {
      [JSON.stringify(['basic', 'critRate_'])]: [
        { value: 74, disabled: false },
      ],
      [JSON.stringify(['basic', 'enerRech_'])]: [
        { value: 105, disabled: false },
      ],
    },
  })
  const attacks = {
    Anastasya: [
      {
        ...initTeamOptAttack(['skill', 'tapDmg'], 1),
        reaction: 'melt' as const,
      },
      initTeamOptAttack(['skill', 'tapDmg'], 10),
    ],
  }
  // (the only pool swept: the next best builds', narrowed to the pieces that can matter)
  const pools: string[][] = []
  const result = await optimizeTeam({
    ...request,
    teamOpt: { ...initTeamOpt(), attacks },
    builds: 2,
    solve: (input) => {
      pools.push(input.arts.map((a) => a.id))
      return localSolve(input)
    },
  })
  expect(pools).toHaveLength(1)
  expect(pools[0].length).toBeLessThan(database.arts.values.length)
  expect(pools[0]).toContain(better)
  expect(result?.builds.Anastasya?.goblet).toBe(better)
  expect(result?.after.total).toBeCloseTo(77056.642229, 4)
  expect(result?.after.unmet).toEqual({})
})

it('uses each candidate’s own play and leaves a scored starting build alone', async () => {
  const { request, add, pair } = setup([['Anastasya', 'Silverdawn']])
  for (const slot of allArtifactSlotKeys)
    if (slot !== 'goblet') add(slot, { critDMG_: 14 }, 'Anastasya')
  const [current, next] = pair()
  const attack = initTeamOptAttack(['normal', '0'], 1)
  const rotation: NonNullable<OptimizeTeamRequest['rotationForWeapons']> = (
    _,
    state
  ) => ({
    attacks: {
      Anastasya: [
        { ...attack, hits: state?.builds.Anastasya?.goblet === next ? 2 : 1 },
      ],
    },
    rotationTime: 20,
  })
  rotation.playKey = (_, state) => state?.builds.Anastasya?.goblet ?? ''
  const job = {
    ...request,
    teamOpt: { ...initTeamOpt(), attacks: { Anastasya: [attack] } },
    rotationForWeapons: rotation,
  }
  const scored = await optimizeTeam({ ...job, maxRounds: 0 })
  expect(scored?.builds.Anastasya?.goblet).toBe(current)
  const result = await optimizeAndCheck(job)
  expect(result?.builds.Anastasya?.goblet).toBe(next)
  expect(result?.attacks?.Anastasya?.[0].hits).toBe(2)
  const replay = await optimizeTeam({ ...job, maxRounds: 0, from: result })
  expect(result?.after).toEqual(replay?.after)
})

it('shows no more damage on the way than it ends with', async () => {
  const { request, add } = setup([['Fischl', 'SkywardHarp']])
  for (const slot of allArtifactSlotKeys) add(slot, { critDMG_: 14 }, 'Fischl')
  // (the best flower in the rotation as it is, with half the hits in its own)
  const told = add('flower', { critDMG_: 38.9 })
  const better = add('flower', { critDMG_: 21 })
  const attack = initTeamOptAttack(['normal', '0'], 1)
  const rotation: NonNullable<OptimizeTeamRequest['rotationForWeapons']> = (
    _,
    state
  ) => ({
    attacks: {
      Fischl: [
        { ...attack, hits: state?.builds.Fischl?.flower === told ? 1 : 2 },
      ],
    },
  })
  rotation.playKey = (_, state) => JSON.stringify(state?.builds.Fischl)
  const shown = new Set<number>()
  const result = await optimizeTeam({
    ...request,
    teamOpt: { ...initTeamOpt(), attacks: { Fischl: [attack] } },
    rotationForWeapons: rotation,
    skipRankings: true,
    onStep: ({ best }) => {
      if (best) shown.add(best.total)
    },
  })
  expect(result?.builds.Fischl?.flower).toBe(better)
  expect(shown.size).toBeGreaterThan(1)
  expect(Math.max(...shown)).toBeCloseTo(result!.after.total, 6)
})

it('takes successive free improvements and respects exclusions', async () => {
  const { request, database, add, config } = setup([['Fischl', 'SkywardHarp']])
  for (const slot of allArtifactSlotKeys) add(slot, { def: 23 }, 'Fischl')
  const flower = add('flower', { critDMG_: 21 })
  const plume = add('plume', { critDMG_: 21 })
  const excluded = add('flower', { critDMG_: 35 })
  database.optConfigs.set(config(0), { artExclusion: [excluded] })
  const result = await optimizeAndCheck({
    ...request,
    solve: async () => undefined,
    teamOpt: {
      ...initTeamOpt(),
      attacks: { Fischl: [initTeamOptAttack(['normal', '0'], 1)] },
    },
  })
  expect(result?.builds.Fischl).toMatchObject({ flower, plume })
  expect(result?.finalCheckLimited).toBeUndefined()
})

it('reports a move limit only when another upgrade is available', async () => {
  const { request, add } = setup([['Fischl', 'SkywardHarp']])
  // (each next piece a little weaker on the current play, the flowers more than the plumes: the
  // one the next step needs is among the best few that lose there, the ones played)
  const slot = (key: 'flower' | 'plume') =>
    Array.from({ length: 12 }, (_, i) =>
      add(
        key,
        { atk_: 20 - i * (key === 'flower' ? 0.4 : 0.2) },
        i === 0 ? 'Fischl' : undefined
      )
    )
  const flowers = slot('flower')
  const plumes = slot('plume')
  for (const key of ['sands', 'goblet', 'circlet'] as const)
    add(key, { def: 23 }, 'Fischl')
  const attack = initTeamOptAttack(['normal', '0'], 1)
  const rotation: NonNullable<OptimizeTeamRequest['rotationForWeapons']> = (
    _,
    state
  ) => {
    const build = state?.builds.Fischl
    const i = flowers.indexOf(build?.flower ?? '')
    const j = plumes.indexOf(build?.plume ?? '')
    // Only alternating the two slots improves the play, one step at a time.
    const hits = i === j || i === j + 1 ? i + j + 1 : 1
    return { attacks: { Fischl: [{ ...attack, hits }] } }
  }
  rotation.playKey = (_, state) => JSON.stringify(state?.builds.Fischl)
  const result = await optimizeTeam({
    ...request,
    solve: async () => undefined,
    teamOpt: { ...initTeamOpt(), attacks: { Fischl: [attack] } },
    rotationForWeapons: rotation,
    maxRounds: 1,
  })
  expect(result?.finalCheckLimited).toBe(true)
  expect(result?.attacks?.Fischl?.[0].hits).toBe(21)
})

it('replays only pieces near the bar when each build plays its own rotation', async () => {
  const { request, add } = setup([['Fischl', 'SkywardHarp']])
  for (const slot of allArtifactSlotKeys)
    add(slot, { critDMG_: 38.9 }, 'Fischl')
  const weak = new Set(
    allArtifactSlotKeys.flatMap((slot) =>
      Array.from({ length: 4 }, () => add(slot, { def: 23 }))
    )
  )
  // (a little below the worn flower on the current play, double the hits on its own)
  const near = add('flower', { critDMG_: 35 })
  const attack = initTeamOptAttack(['normal', '0'], 1)
  let weakPlays = 0
  let nearPlays = 0
  const rotation: NonNullable<OptimizeTeamRequest['rotationForWeapons']> = (
    _,
    state
  ) => {
    const build = state?.builds.Fischl
    if (Object.values(build ?? {}).some((id) => weak.has(id!))) weakPlays++
    if (build?.flower === near) nearPlays++
    return {
      attacks: {
        Fischl: [{ ...attack, hits: build?.flower === near ? 2 : 1 }],
      },
    }
  }
  // (a kit that reads the team's stats: a play per set of pieces)
  rotation.playKey = (_, state) => JSON.stringify(state?.builds.Fischl)
  const result = await optimizeTeam({
    ...request,
    solve: async () => undefined,
    teamOpt: { ...initTeamOpt(), attacks: { Fischl: [attack] } },
    rotationForWeapons: rotation,
    skipRankings: true,
  })
  expect(result?.builds.Fischl?.flower).toBe(near)
  expect(nearPlays).toBeGreaterThan(0)
  expect(weakPlays).toBe(0)
})

it('plays only the best few pieces near the bar whose own play differs, and says it is checking', async () => {
  const { request, add } = setup([['Fischl', 'SkywardHarp']])
  for (const slot of allArtifactSlotKeys)
    add(slot, { critDMG_: 38.9 }, 'Fischl')
  // (all of them a little below the worn flower on the current play)
  const near = Array.from({ length: 20 }, (_, i) =>
    add('flower', { critDMG_: 37 - i * 0.05 })
  )
  const attack = initTeamOptAttack(['normal', '0'], 1)
  const played = new Set<string>()
  const rotation: NonNullable<OptimizeTeamRequest['rotationForWeapons']> = (
    _,
    state
  ) => {
    const flower = state?.builds.Fischl?.flower
    if (flower && near.includes(flower)) played.add(flower)
    return {
      attacks: {
        Fischl: [{ ...attack, hits: flower === near[0] ? 2 : 1 }],
      },
    }
  }
  rotation.playKey = (_, state) => JSON.stringify(state?.builds.Fischl)
  const steps: string[] = []
  const result = await optimizeTeam({
    ...request,
    solve: async () => undefined,
    teamOpt: { ...initTeamOpt(), attacks: { Fischl: [attack] } },
    rotationForWeapons: rotation,
    skipRankings: true,
    onStep: (step) => {
      if (step.finalCheck) steps.push(step.characterKey)
    },
  })
  expect(result?.builds.Fischl?.flower).toBe(near[0])
  // (the best 6 by their damage on the current play each move: the first finds near[0], the second
  // plays the next 6 from there)
  expect([...played].sort()).toEqual(near.slice(0, 7).sort())
  expect(steps.length).toBeGreaterThan(0)
  expect(new Set(steps)).toEqual(new Set(['Fischl']))
})

it('plays a piece told to lose only where a single play may jump by as much', async () => {
  const playedWith = async (samples: number) => {
    const { request, add } = setup([['Fischl', 'SkywardHarp']])
    for (const slot of allArtifactSlotKeys)
      add(slot, { critDMG_: 38.9 }, 'Fischl')
    const near = add('flower', { critDMG_: 37 })
    const attack = initTeamOptAttack(['normal', '0'], 1)
    let plays = 0
    const rotation: NonNullable<OptimizeTeamRequest['rotationForWeapons']> = (
      _,
      state
    ) => {
      if (state?.builds.Fischl?.flower === near) plays++
      return { attacks: { Fischl: [attack] }, samples }
    }
    rotation.playKey = (_, state) => JSON.stringify(state?.builds.Fischl)
    await optimizeTeam({
      ...request,
      solve: async () => undefined,
      teamOpt: { ...initTeamOpt(), attacks: { Fischl: [attack] } },
      rotationForWeapons: rotation,
      skipRankings: true,
    })
    return plays
  }
  expect(await playedWith(1)).toBeGreaterThan(0)
  // (the average of many with random hits does what it is told to)
  expect(await playedWith(32)).toBe(0)
})

const minimum = (path: string[], value: number) => ({
  statFilters: { [JSON.stringify(path)]: [{ value, disabled: false }] },
})

it('plays no piece that misses a requirement of its wearer', async () => {
  const { request, database, add, config } = setup([['Fischl', 'SkywardHarp']])
  for (const slot of allArtifactSlotKeys)
    add(slot, { enerRech_: 6.5, critDMG_: 7 }, 'Fischl')
  // (more damage, less Energy Recharge; and a little less damage, where its own play may win)
  const short = new Set([
    ...Array.from({ length: 5 }, (_, i) =>
      add('flower', { critDMG_: 38.9 - i })
    ),
    ...Array.from({ length: 5 }, () => add('plume', { critDMG_: 6.2 })),
  ])
  const fits = add('sands', { enerRech_: 6.5, critDMG_: 14 })
  database.optConfigs.set(config(0), minimum(['basic', 'enerRech_'], 132))
  const attack = initTeamOptAttack(['normal', '0'], 1)
  const played = new Set<string>()
  const rotation: NonNullable<OptimizeTeamRequest['rotationForWeapons']> = (
    _,
    state
  ) => {
    for (const id of Object.values(state?.builds.Fischl ?? {})) played.add(id!)
    return { attacks: { Fischl: [attack] } }
  }
  rotation.playKey = (_, state) => JSON.stringify(state?.builds.Fischl)
  const result = await optimizeTeam({
    ...request,
    solve: async () => undefined,
    teamOpt: { ...initTeamOpt(), attacks: { Fischl: [attack] } },
    rotationForWeapons: rotation,
    skipRankings: true,
  })
  expect(result?.builds.Fischl?.sands).toBe(fits)
  expect(result?.after.unmet).toEqual({})
  expect(played).toContain(fits)
  expect([...short].filter((id) => played.has(id))).toEqual([])
})

describe('a requirement no build of its member meets', () => {
  /** Fischl short of Elemental Mastery, of which Sucrose shares 20% of hers (`shares`) or none */
  const team = async (shares: boolean) => {
    const { request, database, add, config } = setup([
      ['Fischl', 'SkywardHarp'],
      ['Sucrose', 'SacrificialFragments'],
    ])
    for (const slot of allArtifactSlotKeys) {
      add(slot, { critDMG_: 7 }, 'Fischl')
      add(slot, { atk_: 5.8 }, 'Sucrose')
    }
    const mastery = add('flower', { eleMas: 93, atk_: 5.3 })
    database.optConfigs.set(config(0), {
      ...minimum(['basic', 'eleMas'], 60),
      artExclusion: [mastery],
    })
    const sucrose = database.teamChars.keys.find(
      (id) => database.teamChars.get(id)?.key === 'Sucrose'
    )!
    database.teamChars.set(sucrose, {
      conditional: { Sucrose: { skillHit: shares ? 'hit' : '' } },
    } as never)
    const steps: string[] = []
    const run = optimizeTeam({
      ...request,
      solve: async () => undefined,
      teamOpt: {
        ...initTeamOpt(),
        attacks: {
          Fischl: [initTeamOptAttack(['normal', '0'], 1)],
          Sucrose: [initTeamOptAttack(['normal', '0'], 1)],
        },
      },
      skipRankings: true,
      onStep: (step) => {
        if (step.finalCheck) steps.push(step.characterKey)
      },
    })
    return { run, steps, mastery }
  }

  it('is met by a piece of a teammate that shares the stat', async () => {
    const { run, mastery } = await team(true)
    const result = await run
    expect(result?.builds.Sucrose?.flower).toBe(mastery)
    expect(result?.after.unmet).toEqual({})
  })

  it('else ends the run without checking free pieces', async () => {
    const { run, steps } = await team(false)
    await expect(run).rejects.toThrow(TeamOptRequirementsUnmet)
    expect(steps).toEqual([])
  })
})
