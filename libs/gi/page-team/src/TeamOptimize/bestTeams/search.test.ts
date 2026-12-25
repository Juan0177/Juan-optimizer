import {
  kqmWeapons,
  releaseKqmBuilders,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import {
  defaultTeamOptKqm,
  initTeamOpt,
  TEAM_OPT_MAX_ATTACKS,
} from '@genshin-optimizer/gi/db'
import {
  kqmStandardId,
  kqmStandardOf,
  releaseKqmWorkers,
} from '@genshin-optimizer/gi/solver'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BestTeamsProgress, FindBestTeamsArgs } from './search'
import { findBestTeams, tcCacheKey } from './search'
import {
  A,
  B,
  byTable,
  C,
  choosing,
  companions,
  companionsOf,
  membersOf,
  mocked,
  RUN_SECONDS,
  resultOf,
  searchCase,
  text,
} from './testRuns'
import { entry, libraryOf, stored } from './testTeams'

vi.mock('@genshin-optimizer/engine/optimizers/kqm', async (original) => ({
  ...(await original<object>()),
  releaseKqmBuilders: vi.fn(),
}))
vi.mock('@genshin-optimizer/gi/solver', async (original) => ({
  ...(await original<object>()),
  releaseKqmWorkers: vi.fn(),
}))

let database: ArtCharDatabase
let args: Omit<FindBestTeamsArgs, 'run'>

beforeEach(() => {
  vi.clearAllMocks()
  ;({ database, args } = searchCase())
})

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
        outOfTime: 0,
      },
      interrupted: false,
      budgetCut: false,
      close: 0,
      rollKey: 'custom:28',
    })
  })

  it('plays TC members at the constellation chosen for them, real ones at their own', async () => {
    const run = byTable()
    await findBestTeams({
      ...args,
      run,
      constellations: { Zhongli: 4, HuTao: 6 },
    })
    const played = run.mock.calls.map(([c]) => c.teamOpt.kqm!.constellations!)
    const zhongli = played.filter((c) => c.Zhongli !== undefined)
    expect(zhongli.length).toBeGreaterThan(0)
    expect(zhongli.every((c) => c.Zhongli === 4)).toBe(true)
    const own = database.chars.get('HuTao')!.constellation
    expect(own).not.toBe(6)
    expect(played.every((c) => c.HuTao === own)).toBe(true)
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
    expect(run.mock.calls.length).toBe(7)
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
    // (the team of real builds is run once)
    expect([estimates!.length, fulls!.length]).toEqual([4, 3])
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
    // (it was stopped: time left out none)
    expect(out.left).toMatchObject({ notTried: 2, outOfTime: 0 })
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
        if (a.skipRankings) return table(a)
        cancelled = true
        throw new TeamOptCancelled()
      }),
    })
    expect(out.interrupted).toBe(true)
    expect(out.left.failed).toBe(0)
    expect(out.rows.map((r) => r.stage)).toEqual([
      'full',
      ...Array(3).fill('estimate'),
    ])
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
      noPieces: 0,
      notTried: 7,
      outOfTime: 0,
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
      'full 0/3',
      'full 1/3',
      'full 2/3',
      'full 3/3',
    ])
    expect(seen.map((p) => p.rows.length)).toEqual([0, 1, 2, 3, 4, 4, 4, 4])
    expect(seen[0]!.members).toHaveLength(4)
    expect(seen.at(-1)!.members).toBeUndefined()
  })

  it('its DPS is over the rounded time the tabs show; the exact one breaks a tie', async () => {
    const exact: Record<string, number> = { [A]: 20.04, [B]: 19.96, [C]: 20 }
    const run = mocked(async (a) => {
      const result = resultOf(a, 100)
      result.played!.exactTime = exact[companions(a)] ?? 21
      return result
    })
    const { rows } = await findBestTeams({ ...args, run })
    expect(rows[0]).toMatchObject({ dps: 100, seconds: 20, total: 2000 })
    expect(rows.slice(0, 3).map((r) => companionsOf(r.members))).toEqual([
      B,
      C,
      A,
    ])
  })

  it('tells the members with more attacks than Team optimize keeps', async () => {
    const run = mocked(async (a) => {
      const result = resultOf(a, 100)
      const list = result.played!.attacks.Zhongli
      if (list && companions(a) === A)
        // (each its own, as a run's are)
        result.played!.attacks.Zhongli = Array.from(
          { length: TEAM_OPT_MAX_ATTACKS + 1 },
          (_, i) => ({ ...list[0]!, description: `${i}` })
        )
      return result
    })
    const { rows } = await findBestTeams({ ...args, run })
    const over = (team: string) =>
      rows.find((r) => companionsOf(r.members) === team)!.overCap
    expect(over(A)).toEqual(['Zhongli'])
    expect(over(C)).toEqual([])
  })

  it('counts once the attacks that differ only by gear the run tried and nobody has', async () => {
    const states = (n: number, item: string) =>
      Array.from({ length: n }, (_, i) => ({
        path: ['burst', 'dmg'],
        hits: 1,
        hitMode: 'avgHit' as const,
        states: [
          { owner: 'Zhongli' as const, path: [item, 'stack'], value: `${i}` },
        ],
        limits: [
          { owner: 'Zhongli' as const, path: [item, 'on'], hits: i % 2 },
        ],
      }))
    const run = mocked(async (a) => {
      const result = resultOf(a, 100)
      const build = result.builds.Zhongli
      if (build)
        result.played!.attacks.Zhongli = states(
          TEAM_OPT_MAX_ATTACKS + 1,
          companions(a) === A ? build.weapon.key : 'SongOfStillness'
        )
      return result
    })
    const { rows } = await findBestTeams({ ...args, run })
    const over = (team: string) =>
      rows.find((r) => companionsOf(r.members) === team)!.overCap
    expect(over(A)).toEqual(['Zhongli'])
    expect(rows.flatMap((r) => r.overCap)).toEqual(['Zhongli'])
  })
})
