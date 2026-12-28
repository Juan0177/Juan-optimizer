// juanlab: three teams for Stygian Onslaught, tests of the search on made-up teams and times
import {
  stygianBosses,
  stygianPresetKey,
} from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import { kqmStandardId, kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SearchSetting } from '../candidateTeam'
import type { searchMainRolls } from '../mainRolls'
import type { RunArgs } from '../testRuns'
import { built, membersOf, mocked } from '../testRuns'
import { testDatabase } from '../testTeams'
import type { FindThreeTeamsArgs } from './searchThree'
import {
  ASK_DEPTHS,
  ASK_LIMIT,
  DEEP_LIMIT,
  FIRST_LIMIT,
  findThreeTeams,
} from './searchThree'
import {
  APART,
  BOSSES,
  fullsOf,
  idOf,
  linesOf,
  MAINS,
  mainRolls,
  own,
  searching,
  shortsOf,
  spare,
  team,
  teamsOf,
} from './searchThreeKit'
import type { rowSeconds } from './teamFight'

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

describe('the runs', () => {
  it('estimates against the neutral enemy at the difficulty’s level, full runs against the boss', async () => {
    const { args, run, secondsOf } = searching(APART)
    await findThreeTeams(args)
    const enemyOf = (a: RunArgs) => a.database.teams.get(a.teamId)!
    expect(shortsOf(run)).toHaveLength(3)
    for (const a of shortsOf(run)) {
      expect(enemyOf(a).enemyPreset).toBeUndefined()
      expect(enemyOf(a).enemyOverride.enemyLevel).toBe(110)
      expect(enemyOf(a).fightSettings?.fullEnergy).toBe(false)
      expect(a.teamOpt.kqm!.enemy).toMatchObject({
        enemyOverride: { enemyLevel: 110 },
        freezeImmune: true,
      })
    }
    expect(
      fullsOf(run).map((a) => [membersOf(a)[0], enemyOf(a).enemyPreset])
    ).toEqual(BOSSES.map((b, i) => [MAINS[i], stygianPresetKey(b.id, b.main)]))
    // (the bonuses on the boss's HP are for the times that are shown)
    expect(
      secondsOf.mock.calls
        // (the first rotations of KQM's guides are tried too: below)
        .filter(([a]) => a.hpBonuses || a.row.stage === 'estimate')
        .map(([a]) => [a.row.stage, !!a.hpBonuses, a.bosses.length])
    ).toEqual([
      ...Array(3).fill(['estimate', false, 3]),
      ...Array(3).fill(['full', true, 1]),
    ])
  })

  it('a full run begins with the fastest of the first rotations', async () => {
    const { args, secondsOf } = searching(APART)
    const out = await findThreeTeams({
      ...args,
      secondsOf: async (a) => {
        const times = await secondsOf(a)
        const isFirst = a.row.rotation.first?.start?.text === 'Fischl E'
        return times.map((s) => s && s - (isFirst ? 5 : 0))
      },
    })
    const { row, seconds } = out.rows[2]!
    expect(row!.members[0]).toBe('Neuvillette')
    expect(seconds).toBe(75)
    expect(row!.rotation).toMatchObject({
      opener:
        'Fischl E -> Furina E -> Nahida E -> Fischl E -> Neuvillette E N1',
      first: { start: { text: 'Fischl E' } },
    })
  })

  it('a team that can freeze is estimated once per play class', async () => {
    const { args, run, secondsOf } = searching([
      // (Hydro and Cryo: 40 s less against the enemy that can be frozen)
      team('HuTao Yelan Zhongli Layla', [110, 110, 110], {
        frozen: [70, 70, 70],
      }),
      ...APART.slice(1),
    ])
    const out = await findThreeTeams(args)
    const shorts = linesOf(run).filter((l) => l.startsWith('short'))
    expect(shorts.filter((l) => l.includes('HuTao'))).toHaveLength(2)
    expect(shorts.filter((l) => l.includes('Raiden'))).toHaveLength(1)
    expect(shorts.filter((l) => l.includes('Neuvillette'))).toHaveLength(1)
    const timed = secondsOf.mock.calls
      .filter(([a]) => a.row.members[0] === 'HuTao' && !a.hpBonuses)
      .map(([a]) => [a.setting.enemy!.freezeImmune, a.bosses.map((b) => b.id)])
    expect(timed).toEqual([
      [true, [1014061, 1012063]],
      [false, [1004062]],
    ])
    // (only its time against the Wolf is the shorter one)
    expect(teamsOf(out)[2]).toBe('HuTao Yelan Zhongli Layla')
  })

  it('"Come il main": each main’s own standard', async () => {
    const rolls: Partial<Record<CharacterKey, number>> = {
      HuTao: 20,
      RaidenShogun: 30,
    }
    const rollsOf = vi.fn<typeof searchMainRolls>(async ({ main }) => {
      const own = rolls[main]
      return own === undefined ? undefined : mainRolls(own)
    })
    const { args, run } = searching(APART, { roll: { kind: 'main' }, rollsOf })
    await findThreeTeams(args)
    const standards = run.mock.calls.map(([a]) => [
      membersOf(a)[0],
      kqmStandardId(kqmStandardOf(a.teamOpt.kqm!.standard)),
    ])
    const custom = (n: number) => kqmStandardId(kqmStandardOf({ rolls: n }))
    expect([...new Set(standards.map((s) => s.join()))].sort()).toEqual(
      [
        ['HuTao', custom(20)].join(),
        ['RaidenShogun', custom(30)].join(),
        // (no build of its own)
        ['Neuvillette', kqmStandardId(kqmStandardOf('good'))].join(),
      ].sort()
    )
    expect(rollsOf.mock.calls.map(([a]) => a.main)).toEqual(MAINS)
    expect(rollsOf.mock.calls[0]![0]).toMatchObject({
      openTeamId: '',
      kqmTab: false,
      enemy: {
        enemyOverride: { enemyLevel: 110 },
        fightSettings: { fullEnergy: false },
        freezeImmune: true,
      },
    } satisfies Partial<Parameters<typeof searchMainRolls>[0]>)
  })

  it('a chosen standard is every main’s, with no rolls read', async () => {
    const rollsOf = vi.fn(async () => mainRolls(9))
    const { args, run } = searching(APART, {
      roll: { kind: 'custom', rolls: 25 },
      rollsOf,
    })
    await findThreeTeams(args)
    expect(rollsOf).not.toHaveBeenCalled()
    for (const [a] of run.mock.calls)
      expect(kqmStandardId(kqmStandardOf(a.teamOpt.kqm!.standard))).toBe(
        kqmStandardId(kqmStandardOf({ rolls: 25 }))
      )
  })

  it('a setting is never changed once used', async () => {
    const { database } = testDatabase()
    own(database, 'Bennett', 'Xingqiu')
    spare(database, 'FavoniusSword')
    const { args, secondsOf } = searching(
      [
        team('HuTao Yelan Zhongli Bennett', [80, 90, 100]),
        team('RaidenShogun Xingqiu Xiangling Sucrose', [90, 80, 100]),
        team('Neuvillette Furina Nahida Fischl', [100, 90, 80]),
      ],
      {},
      database
    )
    const seen = new Map<SearchSetting, string>()
    const takenAt = (s: SearchSetting) =>
      JSON.stringify([[...s.taken!].sort(), s.enemy, s.standard])
    const wrapped: typeof rowSeconds = async (a) => {
      expect(seen.get(a.setting) ?? takenAt(a.setting)).toBe(takenAt(a.setting))
      seen.set(a.setting, takenAt(a.setting))
      return secondsOf(a)
    }
    await findThreeTeams({ ...args, secondsOf: wrapped })
    // one per main for the estimates, one per full run; none was changed afterwards
    expect(seen.size).toBe(6)
    for (const [setting, taken] of seen) {
      expect(takenAt(setting)).toBe(taken)
      expect(setting.gameMode).toBe('stygian')
    }
    const fulls = [...seen.keys()].slice(3)
    expect(
      new Set(fulls.map((s) => [...s.taken!].join())).size
    ).toBeGreaterThan(1)
    expect(new Set([...seen.keys()].map((s) => s.work)).size).toBe(1)
  })
})

describe('which teams', () => {
  it('every team of a finished search is settled', async () => {
    const { args } = searching(APART)
    const out = await findThreeTeams(args)
    expect(teamsOf(out)).toEqual(APART.map((t) => t.members.join(' ')))
    for (const r of out.rows) {
      expect(r.settled).toBe(true)
      expect(r.row!.stage).toBe('full')
    }
    expect(out).toMatchObject({
      beaten: 3,
      total: 240,
      difficulty: 'dire',
      tried: 3,
      interrupted: false,
      budgetCut: false,
      without: [],
    })
    expect(out.rows.map((r) => r.seconds)).toEqual([80, 80, 80])
  })

  /** Every main's best team has Bennett, and others without him */
  const BENNETT = [
    team('HuTao Bennett Yelan Zhongli', [60, 60, 60]),
    team('HuTao Bennett Yelan Thoma', [61, 61, 61]),
    team('HuTao Sucrose Zhongli Thoma', [100, 100, 100]),
    team('RaidenShogun Bennett Xiangling Xingqiu', [70, 70, 70]),
    team('RaidenShogun Bennett Xiangling Kazuha', [71, 71, 71]),
    team('Neuvillette Bennett Furina Nahida', [80, 80, 80]),
    team('Neuvillette Bennett Furina Fischl', [81, 81, 81]),
    team('Neuvillette Furina Nahida Fischl', [105, 105, 105]),
  ].map((t) => ({
    ...t,
    members: t.members.map((k) =>
      (k as string) === 'Kazuha' ? 'KaedeharaKazuha' : k
    ),
  }))

  it('three mains that want Bennett: asked again without the other two teams', async () => {
    const { args, choose } = searching(BENNETT)
    const out = await findThreeTeams(args)
    const held = out.rows.flatMap((r) => r.row!.members)
    expect(new Set(held).size).toBe(12)
    expect(out.beaten).toBe(3)
    // for some row, a list was asked for its main without the characters of the other two teams
    // (before the longer lists, where the asks only come last)
    const deep = choose.mock.calls.findIndex(([a]) => a.limit === DEEP_LIMIT)
    const asked = out.rows.some((r) => {
      const others = held.filter((k) => !r.row!.members.includes(k))
      return choose.mock.calls
        .slice(0, deep)
        .some(
          ([a]) =>
            a.main === r.row!.members[0] &&
            a.limit === ASK_LIMIT &&
            !others.some((k) => a.pool.includes(k))
        )
    })
    expect(asked).toBe(true)
  })

  it('no ask has a new team: the search goes on with the one the times promise', async () => {
    // the four of Raiden's an ask gives are all slow; the fifth is known from its first list only
    const raiden = ['Sucrose', 'Rosaria', 'Dori', 'Noelle', 'Amber'].map(
      (k, i) =>
        team(
          `RaidenShogun Bennett Xiangling ${k}`,
          Array(3).fill(i < ASK_LIMIT ? 300 + i : 70)
        )
    )
    const { args, choose, run } = searching([APART[0]!, ...raiden, APART[2]!])
    const out = await findThreeTeams(args)
    const lines = linesOf(run)
    const fifth = lines.indexOf('short RaidenShogun Bennett Xiangling Amber')
    // (every team but it was tried before: its own ask had nothing more to give)
    expect(lines.slice(0, fifth).sort()).toEqual(
      [APART[0]!, ...raiden.slice(0, 4), APART[2]!]
        .map((t) => `short ${t.members.join(' ')}`)
        .sort()
    )
    const limits = choose.mock.calls.flatMap(([a], i) =>
      choose.mock.invocationCallOrder[i]! < run.mock.invocationCallOrder[fifth]!
        ? [a.limit]
        : []
    )
    expect(new Set(limits)).toEqual(new Set([FIRST_LIMIT, ASK_LIMIT]))
    expect(teamsOf(out)).toContain('RaidenShogun Bennett Xiangling Amber')
  })

  it('nothing known helps: the mains’ lists at 40, then the asks’ deeper ones', async () => {
    const { args, choose } = searching(APART)
    await findThreeTeams(args)
    const limits = choose.mock.calls.map(([a]) => a.limit)
    const deep = choose.mock.calls.filter(([a]) => a.limit === DEEP_LIMIT)
    expect(limits.slice(0, 3)).toEqual(Array(3).fill(FIRST_LIMIT))
    const firstDeep = limits.indexOf(DEEP_LIMIT)
    expect(
      choose.mock.calls
        .slice(firstDeep, firstDeep + 3)
        .map(([a]) => [a.main, a.limit, a.pool.length])
    ).toEqual(MAINS.map((k) => [k, DEEP_LIMIT, 11]))
    expect(deep.filter(([a]) => a.pool.length === 11)).toHaveLength(3)
    // then the asks, further and further down
    expect(new Set(limits.slice(firstDeep + 3, -3))).toEqual(
      new Set([ASK_DEPTHS[1]])
    )
    expect(limits.slice(-3)).toEqual(Array(3).fill(ASK_DEPTHS[2]))
    // no list is asked for twice
    const keys = choose.mock.calls.map(([a]) =>
      [a.main, a.limit, ...a.pool].join()
    )
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('for the Glacial Wolf, looks among the teams that can beat it too', async () => {
    // (the best of each main have no Swirl; the only one that has is far down its main's list)
    const others = ['Amber', 'Lisa', 'Dori', 'Xinyan', 'Noelle', 'Barbara']
    const slow = others.flatMap((a, i) =>
      others
        .slice(i + 1)
        .map((b) => team(`RaidenShogun Kaeya ${a} ${b}`, [90, 80, undefined]))
    )
    const world = [
      team('HuTao Yelan Zhongli Thoma', [80, 90, undefined]),
      team('Neuvillette Furina Nahida Fischl', [100, 90, undefined]),
      ...slow,
      team('RaidenShogun Bennett Xiangling Sucrose', [90, 80, 100]),
    ]
    const wolf = stygianBosses.find((b) => b.id === 1009061)!
    const { args, choose } = searching(world, {
      bosses: [...BOSSES.slice(0, 2), wolf],
      secondsOf: (async ({ row, bosses }) => {
        const { seconds } = world.find(
          (t) => idOf(t.members) === idOf(row.members)
        )!
        return bosses.map(
          (b) => seconds[b === wolf ? 2 : BOSSES.findIndex((x) => x === b)]
        )
      }) as FindThreeTeamsArgs['secondsOf'],
    })
    const out = await findThreeTeams({
      ...args,
      choose: (async (a) => {
        const { suits = () => true } = a
        const all = await choose({ ...a, limit: world.length })
        const candidates = all.candidates
          .filter((c) => suits(c.members))
          .slice(0, a.limit)
        return { ...all, candidates }
      }) as typeof args.choose,
    })
    expect(teamsOf(out)[2]).toBe('RaidenShogun Bennett Xiangling Sucrose')
    expect(out.rows.every((r) => r.seconds !== undefined)).toBe(true)
    // (found among the first tried, not after the whole list)
    expect(out.tried).toBeLessThan(slow.length)
  })

  it('a team far down an ask’s list is found', async () => {
    // five of Neuvillette's that go with the others, too slow to be hoped for by their scores
    const five = ['Fischl', 'Amber', 'Lisa', 'Dori', 'Xinyan', 'Noelle'].map(
      (k, i) =>
        team(`Neuvillette Furina Nahida ${k}`, Array(3).fill(i < 5 ? 500 : 60))
    )
    const { args } = searching([...APART.slice(0, 2), ...five])
    const out = await findThreeTeams(args)
    expect(teamsOf(out)).toContain('Neuvillette Furina Nahida Noelle')
    expect(out.beaten).toBe(3)
  })

  it('the same search twice gives the same runs in the same order', async () => {
    const first = searching(BENNETT)
    const second = searching(BENNETT)
    const a = await findThreeTeams(first.args)
    const b = await findThreeTeams(second.args)
    expect(linesOf(first.run).length).toBeGreaterThan(6)
    expect(linesOf(second.run)).toEqual(linesOf(first.run))
    expect(teamsOf(b)).toEqual(teamsOf(a))
  })

  it('no team is tried twice', async () => {
    const { args, run } = searching(BENNETT)
    await findThreeTeams(args)
    const shorts = linesOf(run).filter((l) => l.startsWith('short'))
    expect(new Set(shorts).size).toBe(shorts.length)
  })

  it('both Travelers considered: one in the trio', async () => {
    const { args } = searching([
      team('HuTao Yelan Zhongli TravelerAnemo', [50, 50, 50]),
      team('HuTao Yelan Zhongli Thoma', [110, 110, 110]),
      team('RaidenShogun Bennett Xiangling TravelerGeo', [50, 50, 50]),
      team('RaidenShogun Bennett Xiangling Sucrose', [100, 100, 100]),
      APART[2]!,
    ])
    const out = await findThreeTeams(args)
    const locations = out.rows.flatMap((r) =>
      r.row!.members.map(charKeyToLocCharKey)
    )
    expect(locations.filter((k) => k === 'Traveler')).toHaveLength(1)
    expect(new Set(locations).size).toBe(12)
    expect(out.total).toBe(50 + 100 + 80)
  })

  it('two Travelers as mains: one team of theirs', async () => {
    const { args } = searching(
      [
        team('TravelerAnemo Yelan Zhongli Thoma', [70, 90, 100]),
        team('TravelerElectro Rosaria Chevreuse Lisa', [100, 65, 100]),
        ...APART.slice(1),
        team('HuTao Amber Xinyan Dori', [95, 95, 110]),
      ],
      { mains: ['TravelerAnemo', 'TravelerElectro', ...MAINS] }
    )
    const out = await findThreeTeams(args)
    // (70 + 65 + 80 with both)
    expect(out.rows.map((r) => r.row!.members[0])).toEqual([
      'TravelerAnemo',
      'RaidenShogun',
      'Neuvillette',
    ])
    expect(out.total).toBe(230)
    expect(out.without).toEqual([])
    expect(out.rows.every((r) => r.settled)).toBe(true)
  })

  it('a full run slower than its estimate lets another team in', async () => {
    const { args, run } = searching([
      team('HuTao Yelan Zhongli Thoma', [80, 90, 100], {
        full: [300, 90, 100],
      }),
      team('HuTao Yelan Zhongli Xinyan', [85, 95, 105]),
      ...APART.slice(1),
    ])
    const out = await findThreeTeams(args)
    expect(teamsOf(out)[0]).toBe('HuTao Yelan Zhongli Xinyan')
    expect(out.rows.every((r) => r.settled)).toBe(true)
    expect(fullsOf(run)).toHaveLength(4)
    // (its other times are still its estimate's)
    expect(out.rows[0]!.alternatives).toMatchObject([
      { seconds: 300, row: { stage: 'full' } },
    ])
  })

  it('a team whose full run fails is out for that boss', async () => {
    const { args, run } = searching([
      team('HuTao Yelan Zhongli Thoma', [80, 90, 100]),
      team('HuTao Yelan Zhongli Xinyan', [85, 95, 105]),
      ...APART.slice(1),
    ])
    const failing = mocked(async (a) =>
      !a.skipRankings && membersOf(a).includes('Thoma') ? undefined : run(a)
    )
    const out = await findThreeTeams({ ...args, run: failing })
    expect(teamsOf(out)[0]).toBe('HuTao Yelan Zhongli Xinyan')
    expect(out.rows.every((r) => r.settled)).toBe(true)
    expect(out.rows.flatMap((r) => r.alternatives)).toEqual([])
  })

  it('other teams for a boss go with the other two, as estimates', async () => {
    const { args } = searching([
      ...APART,
      team('HuTao Yelan Zhongli Xinyan', [85, 95, 105]),
      team('HuTao Yelan Zhongli Bennett', [82, 95, 105]),
    ])
    const out = await findThreeTeams(args)
    expect(
      out.rows.map((r) =>
        r.alternatives.map((a) => [
          a.row.members.join(' '),
          a.row.stage,
          a.seconds,
        ])
      )
    ).toEqual([[['HuTao Yelan Zhongli Xinyan', 'estimate', 85]], [], []])
  })
})

describe('the weapons', () => {
  /** Two teams each with an owned member that takes a sword, and none of their own */
  const SWORDS = [
    team('HuTao Yelan Zhongli Bennett', [80, 90, 100]),
    team('RaidenShogun Xingqiu Xiangling Sucrose', [90, 80, 100]),
    team('Neuvillette Furina Nahida Fischl', [100, 90, 80]),
  ]
  function swords(copies: number) {
    const { database } = testDatabase()
    own(database, 'Bennett', 'Xingqiu')
    const ids = Array.from({ length: copies }, () =>
      spare(database, 'FavoniusSword')
    )
    return { ...searching(SWORDS, {}, database), ids }
  }
  const locked = (a: RunArgs, key: CharacterKey) =>
    (a.teamOpt.kqm!.lockedWeapons?.[key] ?? []).map((w) => w.key)

  it('one copy for two teams: the second full run has none', async () => {
    const { args, run, ids } = swords(1)
    const out = await findThreeTeams(args)
    const [first, second] = fullsOf(run)
    expect(locked(first!, 'Bennett')).toContain('FavoniusSword')
    expect(locked(second!, 'Xingqiu')).not.toContain('FavoniusSword')
    // (both were estimated with it)
    expect(
      shortsOf(run).map((a) => [
        ...locked(a, 'Bennett'),
        ...locked(a, 'Xingqiu'),
      ])
    ).toEqual([['FavoniusSword'], ['FavoniusSword'], []])
    expect(fullsOf(run)).toHaveLength(3)
    expect(out.rows.map((r) => r.copies)).toEqual([ids, [], []])
  })

  it('two copies: both have one, not the same', async () => {
    const { args, run, ids } = swords(2)
    const out = await findThreeTeams(args)
    const [first, second] = fullsOf(run)
    expect(locked(first!, 'Bennett')).toContain('FavoniusSword')
    expect(locked(second!, 'Xingqiu')).toContain('FavoniusSword')
    const copies = out.rows.flatMap((r) => r.copies)
    expect(copies.sort()).toEqual(ids.sort())
    expect(out.rows.every((r) => r.settled)).toBe(true)
  })

  it('every copy taken: the member is marked, the team kept', async () => {
    const { args } = swords(1)
    const out = await findThreeTeams(args)
    expect(teamsOf(out)).toEqual(SWORDS.map((t) => t.members.join(' ')))
    expect(out.rows.map((r) => r.unowned)).toEqual([[], ['Xingqiu'], []])
    expect(out.rows.every((r) => r.settled)).toBe(true)
  })

  it('two teams settled apart that want the same copy: one is calculated again', async () => {
    const { database } = testDatabase()
    own(database, 'Bennett', 'Xingqiu')
    const id = spare(database, 'FavoniusSword')
    const nahida = 'HuTao Yelan Zhongli Nahida'
    const xingqiu = 'HuTao Yelan Zhongli Xingqiu'
    const other = 'Neuvillette Furina Fischl Barbara'
    const bennett = 'RaidenShogun Bennett Xiangling Sucrose'
    const slow = 'RaidenShogun Rosaria Xiangling Nahida'
    const { args, run } = searching(
      [
        team(nahida, [80, 400, 400]),
        team(xingqiu, [85, 400, 400], { full: [70, 400, 400] }),
        team(other, [400, 80, 400]),
        team(bennett, [400, 400, 80], { full: [400, 400, 100] }),
        team(slow, [400, 400, 90], { full: [400, 400, 200] }),
      ],
      {},
      database
    )
    const out = await findThreeTeams(args)
    const fulls = fullsOf(run)
    // Bennett's team, slower than its estimate, leaves its place: Xingqiu's is settled beside the
    // one that takes it. That one is slower still, and Bennett's comes back
    expect(fulls.map((a) => membersOf(a).join(' '))).toEqual([
      nahida,
      other,
      bennett,
      xingqiu,
      slow,
      bennett,
    ])
    expect(locked(fulls[2]!, 'Bennett')).toContain('FavoniusSword')
    expect(locked(fulls[3]!, 'Xingqiu')).toContain('FavoniusSword')
    expect(locked(fulls[5]!, 'Bennett')).not.toContain('FavoniusSword')
    expect(teamsOf(out)).toEqual([xingqiu, other, bennett])
    expect(out.rows.map((r) => r.settled)).toEqual([true, true, true])
    expect(out.rows.map((r) => r.copies)).toEqual([[id], [], []])
    expect(out.rows.map((r) => r.unowned)).toEqual([[], [], ['Bennett']])
  })

  it('a later team’s real build has the copy of one settled before: that one is calculated again', async () => {
    const { database } = testDatabase()
    // (the only sword is on Bennett)
    built(database, 'Bennett')
    own(database, 'Xingqiu')
    const xingqiu = 'HuTao Yelan Zhongli Xingqiu'
    const other = 'Neuvillette Furina Nahida Barbara'
    const slow = 'RaidenShogun Fischl Xiangling Sucrose'
    const bennett = 'RaidenShogun Bennett Xiangling Rosaria'
    const { args, run } = searching(
      [
        team(xingqiu, [80, 400, 400]),
        team(other, [400, 80, 400]),
        team(slow, [400, 400, 80], { full: [400, 400, 300] }),
        team(bennett, [400, 400, 90]),
      ],
      {},
      database
    )
    const out = await findThreeTeams(args)
    const fulls = fullsOf(run)
    expect(fulls.map((a) => membersOf(a).join(' '))).toEqual([
      xingqiu,
      other,
      slow,
      xingqiu,
      bennett,
    ])
    expect(locked(fulls[0]!, 'Xingqiu')).toContain('FavoniusSword')
    expect(locked(fulls[3]!, 'Xingqiu')).not.toContain('FavoniusSword')
    expect(teamsOf(out)).toEqual([xingqiu, other, bennett])
    expect(out.rows.map((r) => r.settled)).toEqual([true, true, true])
    const held = out.rows.flatMap((r) => [
      ...r.copies,
      ...Object.values(r.row!.gear).map((g) => g.weaponId),
    ])
    expect(held).toHaveLength(1)
  })

  it('a main’s worn weapon is dealt to no one', async () => {
    const { database } = testDatabase()
    built(database, 'HuTao')
    own(database, 'Xiangling')
    const { args, run } = searching(APART, {}, database)
    const out = await findThreeTeams(args)
    const homa = database.weapons.values.find((w) => w.key === 'StaffOfHoma')!
    expect(out.worn).toEqual([homa.id])
    const raiden = run.mock.calls.filter(
      ([a]) => membersOf(a)[0] === 'RaidenShogun'
    )
    expect(raiden.length).toBeGreaterThan(1)
    for (const [a] of raiden) {
      expect(locked(a, 'Xiangling')).not.toContain('StaffOfHoma')
      expect(a.teamOpt.kqm!.excludedWeaponMembers?.['StaffOfHoma']).toContain(
        'Xiangling'
      )
    }
  })

  it('a real build’s weapon is not dealt in another team’s full run', async () => {
    const { database } = testDatabase()
    // (Bennett wears the only sword; free for Raiden's estimate, held in the trio)
    built(database, 'Bennett')
    own(database, 'Xingqiu')
    const { args, run } = searching(SWORDS, {}, database)
    const out = await findThreeTeams(args)
    const of = (runs: RunArgs[]) =>
      runs
        .filter((a) => membersOf(a)[0] === 'RaidenShogun')
        .map((a) => locked(a, 'Xingqiu').includes('FavoniusSword'))
    expect(of(shortsOf(run))).toEqual([true])
    expect(of(fullsOf(run))).toEqual([false])
    expect(out.rows[1]!.copies).toEqual([])
  })
})
