import {
  kqmWeapons,
  releaseKqmBuilders,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm, initTeamOpt } from '@genshin-optimizer/gi/db'
import {
  kqmStandardId,
  kqmStandardOf,
  releaseKqmWorkers,
} from '@genshin-optimizer/gi/solver'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { candidateTeams } from './candidates'
import type { BestTeamsProgress, FindBestTeamsArgs } from './search'
import { findBestTeams, tcCacheKey } from './search'
import { SEARCH_BUDGET_SECONDS } from './searchSizes'
import {
  built,
  companions,
  membersOf,
  mocked,
  RUN_SECONDS,
  type RunArgs,
  resultOf,
} from './testRuns'
import { entry, libraryOf, stored, testDatabase, testNames } from './testTeams'

vi.mock('@genshin-optimizer/engine/optimizers/kqm', async (original) => ({
  ...(await original<object>()),
  releaseKqmBuilders: vi.fn(),
}))
vi.mock('@genshin-optimizer/gi/solver', async (original) => ({
  ...(await original<object>()),
  releaseKqmWorkers: vi.fn(),
}))

const text = (main: CharacterKey, others: CharacterKey[]) =>
  [...others.map((k) => `${k} E Q`), `${main} E 8[N2 CA] 3[N5]`].join(' -> ')

const trio = (...keys: CharacterKey[]) => keys.sort().join()
const A = trio('Xingqiu', 'Yelan', 'Zhongli')
const B = trio('Xingqiu', 'Yelan', 'Bennett')
const C = trio('Xingqiu', 'Zhongli', 'Bennett')
const SHORT = trio('Yelan', 'Zhongli', 'Bennett')
const DPS: Record<string, number> = { [A]: 900, [B]: 800, [C]: 700 }

/** Every trio of the pool with a rotation, a clock of its own and a run by the table */
function choosing(
  teams: CharacterKey[][],
  over: Partial<Awaited<ReturnType<typeof candidateTeams>>> = {}
): typeof candidateTeams {
  return async () => ({
    candidates: teams.map((members, i) => ({
      members,
      score: 1000 - i,
      rotation: {
        kind: 'library',
        text: text(members[0]!, members.slice(1)),
        opener: '',
      },
    })),
    possible: teams.length,
    ready: teams.length,
    noRotation: 0,
    conflicts: 0,
    notTried: 0,
    ...over,
  })
}

let database: ArtCharDatabase
let args: Omit<FindBestTeamsArgs, 'run'>
const names = testNames()
const four: CharacterKey[] = ['Yelan', 'Xingqiu', 'Zhongli', 'Bennett']

beforeEach(() => {
  vi.clearAllMocks()
  const made = testDatabase()
  database = made.database
  for (const k of ['HuTao', 'Yelan', 'Xingqiu', 'Bennett'] as const)
    built(database, k)
  const openTeamId = made.team(['HuTao', 'Diona'])
  const teams = four.map((out) => four.filter((k) => k !== out))
  args = {
    database,
    openTeamId,
    kqmTab: true,
    main: 'HuTao',
    pool: four,
    locked: [],
    standard: kqmStandardOf({ rolls: 28 }),
    rollKey: 'custom:28',
    library: libraryOf(
      ...teams.map((t) => entry(['HuTao', ...t], text('HuTao', t)))
    ),
    ...names,
  }
})

/** The table's DPS; the fourth team the best of all, but short of Energy Recharge */
const byTable = () =>
  mocked(async (a) => {
    const team = companions(a)
    return team === SHORT
      ? resultOf(a, 5000, ['Zhongli'])
      : resultOf(a, DPS[team]!)
  })

const companionsOf = (members: CharacterKey[]) => trio(...members.slice(1))

describe('findBestTeams', () => {
  it('ranks the full runs and keeps teams short of ER last', async () => {
    const out = await findBestTeams({ ...args, run: byTable() })
    expect(out.rows.slice(0, 3).map((r) => companionsOf(r.members))).toEqual([
      A,
      B,
      C,
    ])
    expect(out.rows.map((r) => r.members[0])).toEqual(Array(4).fill('HuTao'))
    expect(out.rows.slice(0, 3).every((r) => r.stage === 'full')).toBe(true)
    expect(out.rows.at(-1)!.erShort).toEqual(['Zhongli'])
    expect(out.rows[0]).toMatchObject({
      dps: 900,
      total: 900 * RUN_SECONDS,
      seconds: RUN_SECONDS,
    })
    expect(out).toMatchObject({
      tried: 4,
      left: {
        noRotation: 0,
        conflicts: 0,
        failed: 0,
        noWeapon: 0,
        notTried: 0,
      },
      interrupted: false,
      budgetCut: false,
      rollKey: 'custom:28',
    })
  })

  it('passes real members as own and the chosen standard to every TC member', async () => {
    const run = byTable()
    database.teams.set(args.openTeamId, {
      teamOpt: {
        ...initTeamOpt(),
        kqm: { ...defaultTeamOptKqm, memberStandards: { Zhongli: 'top' } },
      },
    })
    await findBestTeams({ ...args, run })
    expect(run.mock.calls.length).toBe(8)
    for (const [call] of run.mock.calls) {
      expect(call.own).toEqual(membersOf(call).filter((k) => k !== 'Zhongli'))
      expect(call.own).toContain('HuTao')
      const { kqm } = call.teamOpt
      expect(kqmStandardId(kqmStandardOf(kqm!.standard))).toBe(
        kqmStandardId(kqmStandardOf({ rolls: 28 }))
      )
      expect(kqm!.memberStandards).toBeUndefined()
      expect(kqm!.energySource).toBe('calculator')
      expect(Object.keys(kqm!.energyCalculator!.members).sort()).toEqual(
        membersOf(call).sort()
      )
      expect(call.database).not.toBe(args.database)
    }
  })

  it('shares TC builds between teams only at the same standard and constellation', async () => {
    expect(tcCacheKey('Zhongli', kqmStandardOf({ rolls: 28 }), 0)).not.toBe(
      tcCacheKey('Zhongli', 'great', 0)
    )
    expect(tcCacheKey('Zhongli', 'great', 0)).not.toBe(
      tcCacheKey('Zhongli', 'great', 2)
    )
    const run = byTable()
    await findBestTeams({
      ...args,
      locked: ['Zhongli'],
      standard: 'great',
      run,
    })
    expect(run.mock.calls[0]![0].from).toEqual({})
    const second = run.mock.calls[1]![0]
    expect(second.from!.Zhongli!.standard).toBe('great')
    expect(Object.keys(second.from!)).toEqual(['Zhongli'])
  })

  it('a build whose weapon the next team does not allow is not shared', async () => {
    // (he may hold the user's Favonius Lance only)
    database.chars.getWithInitWeapon('Zhongli')
    database.weapons.new({
      key: 'FavoniusLance',
      level: 90,
      ascension: 6,
      refinement: 3,
      location: '',
      lock: false,
    })
    const run = mocked(async (a) => {
      const result = resultOf(a, 100)
      const build = result.builds.Zhongli
      if (build)
        build.weapon = { key: 'PrimordialJadeWingedSpear', refinement: 1 }
      return result
    })
    await findBestTeams({ ...args, run })
    const estimates = run.mock.calls.filter(([a]) => a.from)
    expect(estimates).toHaveLength(4)
    for (const [a] of estimates) expect(a.from!.Zhongli).toBeUndefined()
  })

  it('full runs start from no build: they rank every weapon and set', async () => {
    const run = byTable()
    await findBestTeams({ ...args, run })
    const [estimates, fulls] = [true, false].map((short) =>
      run.mock.calls.filter(([a]) => !!a.skipRankings === short)
    )
    expect([estimates!.length, fulls!.length]).toEqual([4, 4])
    for (const [a] of fulls!) expect(a.from).toBeUndefined()
    for (const [a] of run.mock.calls) expect(a.keepWorkers).toBe(true)
  })

  it('shows the rolls a TC build really holds', async () => {
    const { rows } = await findBestTeams({ ...args, run: byTable() })
    expect(rows[0]!.sources).toEqual({
      HuTao: { kind: 'own', from: 'equipped' },
      Yelan: { kind: 'own', from: 'equipped' },
      Xingqiu: { kind: 'own', from: 'equipped' },
      Zhongli: { kind: 'tc', rolls: 14, asked: 28 },
    })
  })

  it('a member whose rolls change no damage has 0 of those asked', async () => {
    const run = mocked(async (a) => {
      const result = resultOf(a, 100)
      const build = result.builds.Zhongli
      if (build) {
        build.layout = undefined
        build.rolls = {}
      }
      return result
    })
    const { rows } = await findBestTeams({ ...args, locked: ['Zhongli'], run })
    expect(rows[0]!.sources.Zhongli).toEqual({
      kind: 'tc',
      rolls: 0,
      asked: 28,
    })
  })

  it('Energy Recharge rolls count up to what the member needs', async () => {
    const run = mocked(async (a) => {
      const result = resultOf(a, 100)
      // (5.5% a roll: the 11 over the requirement are filler, 3 are needed)
      const er = 200 + 11.5 * 5.508
      result.energyRecharge.Zhongli = { target: 200, minimum: 200, value: er }
      return result
    })
    const { rows } = await findBestTeams({ ...args, locked: ['Zhongli'], run })
    expect(rows[0]!.sources.Zhongli).toMatchObject({ rolls: 17 })
  })

  it('an unbuilt main is a TC member at the chosen standard', async () => {
    const run = mocked(async (a) => resultOf(a, 100))
    const members: CharacterKey[] = ['Furina', 'Yelan', 'Xingqiu', 'Bennett']
    const out = await findBestTeams({
      ...args,
      main: 'Furina',
      pool: members.slice(1),
      library: libraryOf(entry(members, text('Furina', members.slice(1)))),
      standard: 'good',
      run,
    })
    const [first] = run.mock.calls[0]!
    expect(first.own).not.toContain('Furina')
    expect(first.teamOpt.kqm!.standard).toBe('good')
    expect(out.rows[0]!.sources.Furina!.kind).toBe('tc')
  })

  it('interrupted, it returns what it found and leaves the database untouched', async () => {
    const before = stored(database)
    let runs = 0
    const table = byTable()
    const out = await findBestTeams({
      ...args,
      run: mocked(async (a) => {
        runs++
        return table(a)
      }),
      isCancelled: () => runs >= 2,
    })
    expect(out.interrupted).toBe(true)
    expect(out.rows).toHaveLength(2)
    expect(out.left.notTried).toBe(2)
    expect(stored(database)).toBe(before)
    expect(releaseKqmBuilders).toHaveBeenCalledWith(0)
    expect(releaseKqmWorkers).toHaveBeenCalledWith(0)
  })

  it('interrupted inside a full run, the estimates stay', async () => {
    let cancelled = false
    const table = byTable()
    const out = await findBestTeams({
      ...args,
      isCancelled: () => cancelled,
      run: mocked(async (a) => {
        if (a.from) return table(a)
        cancelled = true
        throw new TeamOptCancelled()
      }),
    })
    expect(out.interrupted).toBe(true)
    expect(out.left.failed).toBe(0)
    expect(out.rows.map((r) => r.stage)).toEqual(Array(4).fill('estimate'))
  })

  it('cancelled while the teams are chosen, it stops there', async () => {
    const run = byTable()
    const out = await findBestTeams({
      ...args,
      run,
      isCancelled: () => true,
      choose: ({ signal }) =>
        new Promise((_, reject) =>
          signal!.addEventListener('abort', () => reject(signal!.reason))
        ),
    })
    expect(out).toMatchObject({ interrupted: true, rows: [], tried: 0 })
    expect(run).not.toHaveBeenCalled()
  })

  it('a finished search leaves the database untouched and ends its workers', async () => {
    const before = stored(database)
    await findBestTeams({ ...args, run: byTable() })
    expect(stored(database)).toBe(before)
    expect(releaseKqmBuilders).toHaveBeenCalledWith(0)
    expect(releaseKqmWorkers).toHaveBeenCalledWith(0)
  })

  it('a run that fails is counted and the others go on; fewer than three teams is not an error', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    let first = true
    const out = await findBestTeams({
      ...args,
      choose: choosing([
        ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'],
        ['HuTao', 'Yelan', 'Xingqiu', 'Bennett'],
      ]),
      run: mocked(async (a) => {
        if (first) {
          first = false
          throw new Error('no solution')
        }
        return resultOf(a, 100)
      }),
    })
    error.mockRestore()
    expect(out.left.failed).toBe(1)
    expect(out.rows).toHaveLength(1)
    expect(out.tried).toBe(1)
    expect(out.interrupted).toBe(false)
  })

  it('carries what the choice of the teams left out', async () => {
    const out = await findBestTeams({
      ...args,
      choose: choosing([['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']], {
        noRotation: 5,
        conflicts: 6,
        notTried: 7,
      }),
      run: byTable(),
    })
    expect(out.left).toEqual({
      noRotation: 5,
      conflicts: 6,
      failed: 0,
      noWeapon: 0,
      notTried: 7,
    })
  })

  it('a TC member with no weapon to hold: the team is counted, never run', async () => {
    const memberSource = await import('./memberSource')
    const spy = vi
      .spyOn(memberSource, 'tcKqmSettings')
      .mockImplementation((_db, _sources, kqm) => ({
        constellations: undefined,
        lockedWeapons: undefined,
        signature: undefined,
        excludedWeaponMembers: Object.fromEntries(
          kqmWeapons('Zhongli', kqm, { all: true }).map((w) => [
            w.key,
            ['Zhongli' as const],
          ])
        ),
      }))
    const run = byTable()
    const out = await findBestTeams({ ...args, run })
    spy.mockRestore()
    expect(out.left.noWeapon).toBe(3)
    expect(out.rows.map((r) => companionsOf(r.members))).toEqual([B])
    for (const [a] of run.mock.calls) expect(companions(a)).toBe(B)
  })

  it('reports each run with the rows found so far', async () => {
    const seen: BestTeamsProgress[] = []
    await findBestTeams({
      ...args,
      run: byTable(),
      onProgress: (p) => seen.push(p),
    })
    expect(seen.map((p) => `${p.stage} ${p.done}/${p.total}`)).toEqual([
      'estimate 0/4',
      'estimate 1/4',
      'estimate 2/4',
      'estimate 3/4',
      'full 0/4',
      'full 1/4',
      'full 2/4',
      'full 3/4',
      'full 4/4',
    ])
    expect(seen.map((p) => p.rows.length)).toEqual([0, 1, 2, 3, 4, 4, 4, 4, 4])
    expect(seen[0]!.members).toHaveLength(4)
    expect(seen.at(-1)!.members).toBeUndefined()
  })
})

describe('what each team is run with', () => {
  /** The first call of the team with these companions */
  const callOf = (run: ReturnType<typeof mocked>, team: string) =>
    run.mock.calls.map(([a]) => a).find((a) => companions(a) === team)!
  const memberOf = (a: RunArgs, key: CharacterKey) =>
    teamOptMembers(a.database, a.teamId).find((m) => m.characterKey === key)!

  it('the enemy of the open tab, on the team and in KQM’s settings', async () => {
    database.teams.set(args.openTeamId, (team) => {
      team.enemyOverride = { ...team.enemyOverride, enemyLevel: 95 }
      team.enemyPreset = 'teamBoss'
      team.teamOpt = {
        ...initTeamOpt(),
        kqm: {
          ...defaultTeamOptKqm,
          attacks: {},
          enemy: {
            enemyOverride: { ...team.enemyOverride, enemyLevel: 103 },
          } as never,
        },
      }
    })
    for (const [kqmTab, level, preset] of [
      [true, 103, undefined],
      [false, 95, 'teamBoss'],
    ] as const) {
      const run = byTable()
      await findBestTeams({ ...args, kqmTab, run })
      const call = callOf(run, A)
      const team = call.database.teams.get(call.teamId)!
      expect(team.enemyOverride.enemyLevel).toBe(level)
      expect(team.enemyPreset).toBe(preset)
      expect(call.teamOpt.kqm!.enemy!.enemyOverride.enemyLevel).toBe(level)
      expect(call.teamOpt.kqm!.enemy!.enemyPreset).toBe(preset)
    }
  })

  it('real members on the build and switches of the open team, else of the team edited last', async () => {
    const [arts] = [allArtifactSlotKeys].map((slots) =>
      Object.fromEntries(
        slots.map((slot) => [
          slot,
          database.arts.new({
            setKey: 'CrimsonWitchOfFlames',
            slotKey: slot,
            level: 16,
            rarity: 5,
            mainStatKey:
              slot === 'flower' ? 'hp' : slot === 'plume' ? 'atk' : 'eleMas',
            location: '',
            lock: false,
            substats: [],
          }),
        ])
      )
    )
    const weaponId = database.weapons.new({
      key: 'DragonsBane',
      level: 90,
      ascension: 6,
      refinement: 5,
      location: '',
      lock: false,
    })
    const buildId = database.builds.new({
      name: 'chosen',
      characterKey: 'HuTao',
      weaponId,
      artifactIds: arts as never,
    })
    const switches = (value: string) => ({
      conditional: { HuTao: { sanguine: value } },
      bonusStats: { atk: Number(value) },
    })
    const loadout = (key: CharacterKey, value: string) =>
      database.teamChars.new(key, switches(value) as never)
    // (Yelan in two other teams, the first one edited last)
    const otherTeam = (value: string, lastEdit: number) =>
      database.teams.new({
        loadoutData: [{ teamCharId: loadout('Yelan', value) }] as never,
        lastEdit,
      })
    otherTeam('3', 2_000_000_000_000)
    otherTeam('4', 1_000_000_000_000)
    database.teams.set(args.openTeamId, {
      loadoutData: [
        { teamCharId: loadout('HuTao', '2'), buildType: 'real', buildId },
      ] as never,
    })
    const run = byTable()
    const { rows } = await findBestTeams({ ...args, run })
    const call = callOf(run, A)
    const huTao = memberOf(call, 'HuTao')
    expect(huTao.weaponId).toBe(weaponId)
    expect(huTao.artifactIds).toEqual(arts)
    expect(huTao.teamChar.bonusStats).toEqual({ atk: 2 })
    expect(huTao.teamChar.conditional.HuTao).toEqual({ sanguine: '2' })
    expect(rows[0]!.sources.HuTao).toEqual({ kind: 'own', from: 'team' })
    const yelan = memberOf(call, 'Yelan')
    expect(yelan.weaponId).toBe(database.chars.get('Yelan')!.equippedWeapon)
    expect(yelan.teamChar.bonusStats).toEqual({ atk: 3 })
    // (no loadout of his: no switches)
    expect(memberOf(call, 'Xingqiu').teamChar.bonusStats).toEqual({})
  })

  it('the rotation of the open tab: Team optimize’s is not KQM’s', async () => {
    const team: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
    const openTeamId = database.teams.new({
      loadoutData: team.map((k) => ({
        teamCharId: database.teamChars.new(k),
      })) as never,
    })
    const [mine, kqms] = [
      `${text('HuTao', team.slice(1))} -> Yelan N1`,
      `${text('HuTao', team.slice(1))} -> Yelan N2`,
    ]
    const timing = JSON.stringify({ edits: {}, swapFrames: 20 })
    database.teams.setRotationFields(openTeamId, { Text: mine, Timing: timing })
    database.teams.setRotationFields(`${openTeamId}_kqm`, { Text: kqms })
    const before = stored(database)
    for (const [kqmTab, written, saved] of [
      [false, mine, timing],
      [true, kqms, ''],
    ] as const) {
      const run = byTable()
      const { rows } = await findBestTeams({
        ...args,
        openTeamId,
        kqmTab,
        run,
      })
      const row = rows.find((r) => r.current)!
      expect(row.rotation).toMatchObject({ kind: 'written', text: written })
      expect(row.timing).toBe(saved)
      // (first of all)
      expect(companions(run.mock.calls[0]![0])).toBe(A)
      expect(rows.filter((r) => r.current)).toHaveLength(1)
    }
    expect(stored(database)).toBe(before)
  })
})

describe('the time a search takes', () => {
  /** `count` teams, the best estimate last; the open team's the worst */
  const others: CharacterKey[] = [
    'Yelan',
    'Xingqiu',
    'Bennett',
    'Zhongli',
    'Layla',
    'Diona',
    'Sucrose',
    'Fischl',
  ]
  const trios = others.flatMap((a, i) =>
    others
      .slice(i + 1)
      .flatMap((b, j) =>
        others.slice(i + j + 2).map((c): CharacterKey[] => ['HuTao', a, b, c])
      )
  )
  const timed = (count: number, cost: (stage: string, n: number) => number) => {
    let ms = 0
    let n = 0
    const starts: { stage: string; at: number; team: string }[] = []
    const teams = trios.slice(0, count)
    const openTeamId = database.teams.new({
      loadoutData: teams.at(-1)!.map((k) => ({
        teamCharId: database.teamChars.new(k),
      })) as never,
    })
    const run = mocked(async (a) => {
      const stage = a.from ? 'estimate' : 'full'
      const team = companions(a)
      starts.push({ stage, at: ms / 1000, team })
      ms += cost(stage, n++) * 1000
      const place = teams.findIndex((t) => trio(...t.slice(1)) === team)
      return resultOf(a, place === count - 1 ? 1 : 100 + place)
    })
    return {
      starts,
      open: trio(...teams.at(-1)!.slice(1)),
      seconds: () => ms / 1000,
      of: (stage: string) => starts.filter((s) => s.stage === stage),
      search: (selection = 0) =>
        findBestTeams({
          ...args,
          openTeamId,
          run,
          now: () => ms,
          choose: async (a) => {
            ms += selection * 1000
            return choosing(teams)(a)
          },
        }),
    }
  }

  it('at the reference pace: 40 estimates, 10 full runs and the open team', async () => {
    const t = timed(40, (stage) => (stage === 'full' ? 10.4 : 2.6))
    const out = await t.search()
    expect(t.of('estimate')).toHaveLength(40)
    expect(t.of('full')).toHaveLength(11)
    expect(t.starts[0]!.team).toBe(t.open)
    // (after the top 3)
    expect(t.of('full')[3]!.team).toBe(t.open)
    expect(out.budgetCut).toBe(false)
    expect(out.rows.map((r) => r.stage)).toEqual([
      ...Array(11).fill('full'),
      ...Array(29).fill('estimate'),
    ])
    expect(out.rows[10]!.current).toBe(true)
    expect(t.seconds()).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS)
  })

  it('a slow machine: fewer of each, the top 3 whatever it takes', async () => {
    const t = timed(40, (stage) => (stage === 'full' ? 80 : 20))
    const out = await t.search(5)
    // (7 more of 20 s end within half of the 300 s)
    expect(t.of('estimate')).toHaveLength(7)
    // (the third ends past the time; the open team's would too, and is not needed)
    expect(t.of('full')).toHaveLength(3)
    expect(t.of('full').map((s) => s.team)).not.toContain(t.open)
    expect(out).toMatchObject({ budgetCut: true, interrupted: false, tried: 7 })
    expect(out.left.notTried).toBe(33)
    expect(out.rows.slice(0, 4).map((r) => r.stage)).toEqual([
      'full',
      'full',
      'full',
      'estimate',
    ])
  })

  it('a very slow one: the top 3 without estimates', async () => {
    const t = timed(12, () => 140)
    const out = await t.search()
    expect(t.of('estimate')).toHaveLength(1)
    expect(t.of('full')).toHaveLength(3)
    expect(out.rows).toHaveLength(3)
    expect(out.budgetCut).toBe(true)
  })

  it('runs that get slower midway start none that would pass the budget', async () => {
    const t = timed(40, (stage, n) =>
      stage === 'full' ? (n > 44 ? 45 : 10) : 2.6
    )
    const out = await t.search()
    const fulls = t.of('full')
    expect(fulls.length).toBeGreaterThan(4)
    expect(fulls.length).toBeLessThan(11)
    expect(out.budgetCut).toBe(true)
    expect(t.seconds()).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS)
  })

  it('estimates that get slower stop within their half', async () => {
    const t = timed(40, (stage, n) =>
      stage === 'full' ? 10 : n > 9 ? 15 : 2.6
    )
    await t.search()
    const last = t.of('estimate').at(-1)!
    expect(last.at + 15).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS / 2)
    expect(t.of('estimate').length).toBeLessThan(40)
    expect(t.seconds()).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS)
  })
})
