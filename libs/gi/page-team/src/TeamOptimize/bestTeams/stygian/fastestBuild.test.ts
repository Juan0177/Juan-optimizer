// juanlab: three teams for Stygian Onslaught, the build a full run is shown with: the fastest it ranked
import type {
  compareTeamKqm,
  KqmBuild,
  KqmOption,
  KqmResult,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BestTeamRow } from '../searchRows'
import { mocked, resultOf } from '../testRuns'
import { fastestBuild, resMatters, SETS_TIMED } from './fastestBuild'
import { findThreeTeams, THREE_END } from './searchThree'
import { APART, BOSSES, oneRes, searching, team } from './searchThreeKit'
import type { FullRun } from './teamRuns'

beforeEach(() => localStorage.clear())

const lance = { key: 'FavoniusLance', refinement: 3 } as const
const build = (set: ArtifactSetKey, over: Partial<KqmBuild> = {}): KqmBuild =>
  ({
    weapon: lance,
    sets: { [set]: 4 },
    mains: {},
    rolls: {},
    ...over,
  }) as never
const option = (
  set: ArtifactSetKey,
  total: number,
  over: Partial<KqmOption> = {}
): KqmOption => ({ ...build(set), total, unmet: false, ...over })

interface Of {
  seconds?: number
  short?: CharacterKey[]
  unowned?: CharacterKey[]
}
/** A full run of Hu Tao with Zhongli on Tenacity (100 of damage), and what else it ranked for him */
const runOf = (
  sets: KqmOption[],
  { seconds, short = [], unowned = [] }: Of = { seconds: 100 },
  weapons: KqmOption[] = []
): FullRun => ({
  row: {
    members: ['HuTao', 'Zhongli'],
    erShort: short,
    result: {
      builds: { Zhongli: build('TenacityOfTheMillelith') },
      after: { total: 100 },
      rankings: { Zhongli: { sets, weapons } },
    },
  } as unknown as BestTeamRow,
  team: { tc: ['Zhongli'] } as FullRun['team'],
  unowned,
  seconds,
})
const setOf = (row: BestTeamRow) =>
  Object.keys(row.result.builds.Zhongli!.sets)[0] as ArtifactSetKey

/** Timed by the set Zhongli has; a confirmed one as timed, unless given */
function choosing(
  times: Partial<Record<ArtifactSetKey, number>>,
  confirmed?: FullRun
) {
  const time = vi.fn(
    async (row: BestTeamRow): Promise<number | undefined> => times[setOf(row)]
  )
  const confirm = vi.fn(
    async (
      _: CharacterKey,
      sets: KqmBuild['sets']
    ): Promise<FullRun | undefined> => {
      if (confirmed) return confirmed
      const set = Object.keys(sets)[0] as ArtifactSetKey
      const made = runOf([], { seconds: times[set] })
      made.row.result.builds.Zhongli = build(set)
      return made
    }
  )
  return { time, confirm, isEnd: () => false }
}
const VV = 'ViridescentVenerer'
const OWN = { TenacityOfTheMillelith: 100 }

describe('the fastest of the sets a full run ranked', () => {
  it('the faster one is confirmed and taken', async () => {
    const run = runOf([
      option('TenacityOfTheMillelith', 100),
      option('NoblesseOblige', 99),
      option(VV, 98),
    ])
    const of = choosing({ ...OWN, NoblesseOblige: 90, [VV]: 80 })
    const chosen = await fastestBuild(run, of)
    expect(of.confirm.mock.calls).toEqual([['Zhongli', { [VV]: 4 }]])
    expect(chosen).toBe(await of.confirm.mock.results[0]!.value)
    expect(chosen.seconds).toBe(80)
    // (the run's own result is not written on)
    expect(setOf(run.row)).toBe('TenacityOfTheMillelith')
  })

  it.each<[string, Partial<KqmOption>]>([
    ['misses a requirement', { unmet: true }],
    ['is there for comparison only', { compare: true }],
    ['changes a teammate', { team: {} }],
    ['takes a teammate’s weapon', { takenFrom: 'HuTao' }],
    ['has another weapon', { weapon: { ...lance, refinement: 5 } }],
    ['has too little damage', { total: 89 }],
  ])('one that %s is not looked at', async (_, over) => {
    const run = runOf([option(VV, 99, over)])
    const of = choosing({ ...OWN, [VV]: 10 })
    expect(await fastestBuild(run, of)).toBe(run)
    expect(of.time).not.toHaveBeenCalled()
    expect(of.confirm).not.toHaveBeenCalled()
  })

  it('nor are the weapons ranked, the set it has, or the members on real builds', async () => {
    const run = runOf([option('TenacityOfTheMillelith', 100)], undefined, [
      option(VV, 99),
    ])
    run.row.result.rankings.HuTao = { sets: [option(VV, 99)], weapons: [] }
    const of = choosing({ ...OWN, [VV]: 10 })
    expect(await fastestBuild(run, of)).toBe(run)
    expect(of.time).not.toHaveBeenCalled()
  })

  it('no more than the first few sets', async () => {
    const sets: ArtifactSetKey[] = [
      'NoblesseOblige',
      'Scholar',
      'TheExile',
      'Instructor',
      'Gambler',
      VV,
    ]
    expect(sets).toHaveLength(SETS_TIMED + 1)
    const run = runOf(sets.map((s, i) => option(s, 99 - i)))
    const of = choosing({ ...OWN, [VV]: 10 })
    expect(await fastestBuild(run, of)).toBe(run)
    expect(of.confirm).not.toHaveBeenCalled()
  })

  it('less than 1% faster: not worth confirming', async () => {
    const run = runOf([option(VV, 99)])
    const of = choosing({ ...OWN, [VV]: 99.5 })
    expect(await fastestBuild(run, of)).toBe(run)
    expect(of.confirm).not.toHaveBeenCalled()
  })

  it('a time where the run had none', async () => {
    const run = runOf([option(VV, 99)], { seconds: undefined })
    const chosen = await fastestBuild(run, choosing({ [VV]: 590 }))
    expect(chosen.seconds).toBe(590)
  })

  it.each<[string, Of, Of, boolean]>([
    ['slower', { seconds: 100 }, { seconds: 101 }, false],
    ['less than 1% faster', { seconds: 100 }, { seconds: 99.5 }, false],
    ['with no time', { seconds: 100 }, {}, false],
    [
      'with a member short of ER',
      { seconds: 100 },
      { seconds: 50, short: ['HuTao'] },
      false,
    ],
    [
      'with another member short of ER',
      { seconds: 100, short: ['HuTao', 'Xingqiu'] },
      { seconds: 50, short: ['Zhongli'] },
      false,
    ],
    [
      'with the same one short',
      { seconds: 100, short: ['HuTao'] },
      { seconds: 50, short: ['HuTao'] },
      true,
    ],
    [
      'slower, with one short less',
      { seconds: 100, short: ['HuTao'] },
      { seconds: 105 },
      true,
    ],
    [
      'with a weapon not owned',
      { seconds: 100 },
      { seconds: 50, unowned: ['Zhongli'] },
      false,
    ],
  ])('confirmed %s', async (_, was, is, isTaken) => {
    const run = runOf([option(VV, 99)], was)
    const confirmed = runOf([], is)
    const chosen = await fastestBuild(
      run,
      choosing({ ...OWN, [VV]: 50 }, confirmed)
    )
    expect(chosen).toBe(isTaken ? confirmed : run)
  })

  it('one that cannot be confirmed: the run as it was', async () => {
    const run = runOf([option(VV, 99)])
    const of = choosing({ ...OWN, [VV]: 50 })
    of.confirm.mockResolvedValue(undefined)
    expect(await fastestBuild(run, of)).toBe(run)
  })
})

describe('where the time is over', () => {
  const sets = [option('NoblesseOblige', 99), option(VV, 98)]
  it.each([
    ['before it starts', 0],
    ['between two sets', 2],
    ['before the confirm', 3],
  ])('%s: the run as it was', async (_, timings) => {
    const run = runOf(sets)
    const of = choosing({ ...OWN, NoblesseOblige: 90, [VV]: 80 })
    const isEnd = () => of.time.mock.calls.length >= timings
    expect(await fastestBuild(run, { ...of, isEnd })).toBe(run)
    expect(of.time).toHaveBeenCalledTimes(timings)
    expect(of.confirm).not.toHaveBeenCalled()
  })
})

describe('bosses it can matter for', () => {
  const [shellspinner, snow, plain] = BOSSES
  it('those with another RES in a phase their time is worked out with', () => {
    expect(resMatters(shellspinner!)).toBe(true)
    expect(resMatters(snow!)).toBe(true)
    // (its time is its HP ÷ DPS, all at one RES)
    expect(resMatters(plain!)).toBe(false)
    expect(resMatters(oneRes(shellspinner!))).toBe(false)
  })
})

// (the first rotations a full run tries after its build are another matter: searchThree.test.ts)
vi.mock('./firstRotation', () => ({
  firstRotationsOf: () => ({ options: [], replaces: false }),
}))

describe('in a search', () => {
  const setOn = (result: KqmResult, k: CharacterKey) =>
    Object.keys(result.builds[k]?.sets ?? {})[0]
  /** Hu Tao is on no build, and Venerer on her makes the Shellspinner 20 s faster than the set chosen */
  function searchCase(
    over: Parameters<typeof searching>[1] = {},
    world = APART
  ) {
    const { args, secondsOf } = searching(world, over)
    const run = mocked(async (a) => {
      const result = resultOf(a, 50000)
      const mine = result.builds.HuTao
      if (mine && !a.skipRankings)
        result.rankings.HuTao = {
          sets: [
            {
              ...mine,
              sets: { [VV]: 4 },
              total: result.after.total,
              unmet: false,
            },
          ],
          weapons: [],
        }
      return result
    })
    const compare = vi.fn((async ({ result, characterKey, sets }) => ({
      ...result,
      rankings: {},
      builds: {
        ...result.builds,
        [characterKey]: { ...result.builds[characterKey]!, sets },
      },
    })) as typeof compareTeamKqm)
    const timed = vi.fn((async (a) => {
      const seconds = await secondsOf(a)
      return setOn(a.row.result, 'HuTao') === VV
        ? seconds.map((s) => s! - 20)
        : seconds
    }) as typeof secondsOf)
    return { args: { ...args, run, compare, secondsOf: timed }, compare, timed }
  }

  it('the row, its result and its time are those of the build confirmed; short runs choose nothing', async () => {
    const { args, compare, timed } = searchCase()
    const out = await findThreeTeams(args)
    expect(compare).toHaveBeenCalledTimes(1)
    const [asked] = compare.mock.lastCall!
    expect(asked).toMatchObject({
      characterKey: 'HuTao',
      sets: { [VV]: 4 },
      weapon: asked.result.builds.HuTao!.weapon,
    })
    const [first] = out.rows
    expect(first!.row!.result).toBe(await compare.mock.results[0]!.value)
    expect(first!.row!.stage).toBe('full')
    expect([first!.seconds, first!.settled]).toEqual([60, true])
    expect(out.total).toBe(60 + 80 + 80)
    // (the sets are looked at without the bonuses on the enemy's HP, against the run's boss alone)
    const looks = timed.mock.calls.flatMap(([a]) =>
      a.row.stage === 'full' && !a.hpBonuses ? [a.bosses.map((b) => b.id)] : []
    )
    expect(looks).toEqual([[1014061], [1014061]])
  })

  it('a boss of one RES: nothing is looked at', async () => {
    const { args, compare, timed } = searchCase({
      bosses: [oneRes(BOSSES[0]!), BOSSES[1]!, BOSSES[2]!],
    })
    const out = await findThreeTeams(args)
    expect(out).toMatchObject({ total: 240, interrupted: false })
    expect(compare).not.toHaveBeenCalled()
    expect(
      timed.mock.calls.filter(([a]) => a.row.stage === 'full' && !a.hpBonuses)
    ).toEqual([])
  })

  it('a full run is taken to last as long as the choices made, not as the runs without one', async () => {
    // (the third is slower than hoped: a fourth would be made)
    const { args } = searchCase({}, [
      ...APART.slice(0, 2),
      team('Neuvillette Furina Nahida Fischl', [100, 90, 80], {
        full: [100, 90, 300],
      }),
      team('Neuvillette Furina Nahida Barbara', [105, 95, 85]),
    ])
    let ms = 0
    let fulls = 0
    const out = await findThreeTeams({
      ...args,
      now: () => ms,
      run: async (a) => {
        if (!a.skipRankings) fulls++
        ms += 1000
        return args.run(a)
      },
      secondsOf: async (a) => {
        // (two are looked at: 300 s, of the one full run with another set)
        if (a.row.stage === 'full' && !a.hpBonuses) ms += 150_000
        return args.secondsOf(a)
      },
    })
    expect(fulls).toBe(3)
    expect(out).toMatchObject({ budgetCut: true, total: 60 + 80 + 300 })
  })

  it('not once the search is at its end', async () => {
    const { args, compare } = searchCase()
    let ms = 0
    const out = await findThreeTeams({
      ...args,
      now: () => ms,
      run: mocked(async (a) => {
        // (the first full run is the last)
        if (!a.skipRankings) ms = THREE_END * 1000
        return args.run(a)
      }),
    })
    expect(compare).not.toHaveBeenCalled()
    expect(out.interrupted).toBe(false)
    // (that run is kept as it was)
    expect(out.rows[0]).toMatchObject({ settled: true, seconds: 80 })
  })

  it('a team of real builds: nothing to choose', async () => {
    const { args, compare, timed } = searchCase()
    const run = mocked(async (a) => ({
      ...(await args.run(a))!,
      rankings: {},
    }))
    await findThreeTeams({ ...args, run })
    expect(compare).not.toHaveBeenCalled()
    expect(
      timed.mock.calls.filter(([a]) => a.row.stage === 'full' && !a.hpBonuses)
    ).toEqual([])
  })

  it.each([
    'looking at the sets',
    'confirming one',
  ])('stopped while %s: that run is not kept', async (when) => {
    let stopped = false
    const { args, compare, timed } = searchCase()
    const out = await findThreeTeams({
      ...args,
      isCancelled: () => stopped,
      secondsOf: async (a) => {
        if (when !== 'confirming one' && setOn(a.row.result, 'HuTao') === VV)
          stopped = true
        return timed(a)
      },
      compare: async (a) => {
        stopped = true
        return compare(a)
      },
    })
    expect(out.interrupted).toBe(true)
    expect(out.rows.map((r) => r.row?.stage)).toEqual(Array(3).fill('estimate'))
  })

  it('one that takes too long is given up, and the run kept as it was', async () => {
    const { args } = searchCase()
    let ms = 0
    let asked = 0
    const out = await findThreeTeams({
      ...args,
      now: () => ms,
      compare: async ({ isCancelled }) => {
        while (!isCancelled!() && asked++ < 1000) ms += 1000
        return undefined
      },
    })
    expect(asked).toBeLessThan(100)
    expect(out).toMatchObject({ interrupted: false, total: 240 })
  })
})
