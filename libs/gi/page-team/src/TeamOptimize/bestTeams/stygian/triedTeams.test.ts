// juanlab: three teams for Stygian Onslaught, tests of the teams tried
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { KnownTeam } from './knownTeams'
import { BOSSES } from './searchThreeKit'
import { teamId, timedTeam } from './sharing'
import type { FullRun, Made } from './teamRuns'
import { createTriedTeams } from './triedTeams'

const HU_TAO = 'HuTao Yelan Zhongli Bennett'
const RAIDEN = 'RaidenShogun Xingqiu Xiangling Sucrose'
const NEUVILLETTE = 'Neuvillette Furina Nahida Fischl'
const CLORINDE = 'Clorinde Rosaria Chevreuse Lisa'
const SWORD = { id: 'sword', key: 'FavoniusSword' as const, refinement: 1 }

const idOf = (team: string) => {
  const members = team.split(' ') as CharacterKey[]
  return teamId(members[0]!, members)
}

function trying(times: Record<string, number[]>, owned = [SWORD]) {
  const tried = createTriedTeams(BOSSES, owned, [])
  /** A run whose members `on` have the sword, dealt to them, and `unowned` one the user has not */
  const made = (
    team: string,
    { on, unowned }: { on?: CharacterKey; unowned?: CharacterKey }
  ) => {
    const members = team.split(' ') as CharacterKey[]
    const row = {
      members,
      gear: {},
      erShort: [],
      result: { builds: on ? { [on]: { weapon: SWORD } } : {} },
    }
    const run: Made = { row: row as never, unowned: unowned ? [unowned] : [] }
    const set = {
      tc: on ? [on] : [],
      sources: on ? { [on]: { kind: 'tc', owned: true } } : {},
      teamOpt: { kqm: { lockedWeapons: on ? { [on]: [SWORD] } : {} } },
    }
    return { ...run, team: set as never }
  }
  for (const [team, seconds] of Object.entries(times)) {
    const run = made(team, {})
    const full = [false, false, false]
    tried.estimated(
      { id: idOf(team), candidate: { score: 1 } } as unknown as KnownTeam,
      {
        team: timedTeam(run.row, seconds, full, false),
        made: Array(3).fill(run),
      }
    )
  }
  const full = (
    team: string,
    boss: number,
    seconds: number | undefined,
    weapons: Parameters<typeof made>[1] = {}
  ) => {
    const run: FullRun = { ...made(team, weapons), seconds }
    tried.calculated(idOf(team), boss, run)
  }
  const mainsOf = (trio: ReturnType<typeof tried.best>) =>
    trio?.teams.map((t) => t?.main)
  return { tried, full, mainsOf }
}

const TIMES = {
  [HU_TAO]: [80, 90, 100],
  [RAIDEN]: [90, 80, 100],
  [NEUVILLETTE]: [100, 90, 80],
}

describe('the teams tried', () => {
  it('a boss’s full run has its own marks, the estimates left those of the latest', () => {
    const { tried, full } = trying(TIMES)
    full(RAIDEN, 0, 95)
    full(RAIDEN, 1, 85, { unowned: 'Xingqiu' })
    const teams = tried.teams().filter((t) => t.main === 'RaidenShogun')
    const none = undefined
    expect(teams.map((t) => [t.seconds, t.full, t.unowned])).toEqual([
      [[none, none, 100], [false, false, false], true],
      [[95, none, none], [true, false, false], false],
      [[none, 85, none], [false, true, false], true],
    ])
  })

  it('a full run that fails takes only its boss’s time, not an earlier full run’s place in a trio', () => {
    const { tried, full, mainsOf } = trying(TIMES)
    const all = ['HuTao', 'RaidenShogun', 'Neuvillette']
    full(HU_TAO, 0, 80)
    full(RAIDEN, 1, 80)
    expect(tried.bestSettled(3)).toBeUndefined()
    full(NEUVILLETTE, 2, 80)
    expect(mainsOf(tried.bestSettled(3))).toEqual(all)
    tried.calculated(idOf(HU_TAO), 0, undefined)
    expect(mainsOf(tried.best())).not.toEqual(all)
    expect(mainsOf(tried.bestSettled(3))).toEqual(all)
  })

  it('full runs that want the same copy do not go together: a slower trio is the best settled', () => {
    const { tried, full, mainsOf } = trying({
      ...TIMES,
      [CLORINDE]: [400, 110, 400],
    })
    full(HU_TAO, 0, 80, { on: 'Bennett' })
    full(NEUVILLETTE, 2, 80)
    full(CLORINDE, 1, 110)
    full(RAIDEN, 1, 80, { on: 'Xingqiu' })
    expect(mainsOf(tried.best())?.[1]).toBe('RaidenShogun')
    expect(tried.unsettled(tried.best()!)).toEqual([1])
    expect(mainsOf(tried.bestSettled(3))?.[1]).toBe('Clorinde')
    expect(tried.bestSettled(3)!.total).toBe(270)
  })

  it('a trio stays settled when a team of it is calculated again for another', () => {
    const { tried, full, mainsOf } = trying(TIMES)
    full(HU_TAO, 0, 80, { on: 'Bennett' })
    full(RAIDEN, 1, 80)
    full(NEUVILLETTE, 2, 80)
    // (beside a team that has the sword)
    full(HU_TAO, 0, 150, { unowned: 'Bennett' })
    expect(tried.best()!.beaten).toBe(3)
    expect(mainsOf(tried.bestSettled(3))).toEqual([
      'HuTao',
      'RaidenShogun',
      'Neuvillette',
    ])
    expect(tried.bestSettled(3)!.total).toBe(240)
    full(HU_TAO, 0, 70, { unowned: 'Bennett' })
    full(HU_TAO, 0, 75)
    // (all three are settled: a weapon not owned is worse than 5 s)
    expect(tried.bestSettled(3)!.total).toBe(235)
  })

  it('a trio of full runs is as good as one hoped for only when it is for as many bosses', () => {
    const { tried, full } = trying(TIMES)
    full(HU_TAO, 0, 80)
    full(RAIDEN, 1, 80)
    expect(tried.bestSettled(2)!.covered).toBe(2)
    expect(tried.bestSettled(3)).toBeUndefined()
  })

  it('the soonest settled has the most full runs made, the best of those alike', () => {
    const { tried, full, mainsOf } = trying({
      ...TIMES,
      [CLORINDE]: [85, 400, 400],
    })
    full(HU_TAO, 0, 300)
    expect(mainsOf(tried.best())?.[0]).toBe('Clorinde')
    expect(mainsOf(tried.soonestSettled(3))?.[0]).toBe('HuTao')
    full(CLORINDE, 0, 200)
    expect(mainsOf(tried.soonestSettled(3))?.[0]).toBe('Clorinde')
  })

  it('of two that need as many full runs, the better', () => {
    // (the two with a full run share Yelan)
    const yelans = 'Clorinde Yelan Rosaria Lisa'
    const { tried, full, mainsOf } = trying({
      ...TIMES,
      [yelans]: [400, 70, 400],
      ['Arlecchino Chevreuse Thoma Diona']: [75, 400, 400],
    })
    full(HU_TAO, 0, 130)
    full(yelans, 1, 300)
    expect(mainsOf(tried.best())?.[0]).toBe('Arlecchino')
    expect(mainsOf(tried.soonestSettled(3))).toEqual([
      'HuTao',
      'RaidenShogun',
      'Neuvillette',
    ])
  })
})
