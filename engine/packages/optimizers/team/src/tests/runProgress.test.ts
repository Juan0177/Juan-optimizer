import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import {
  createBestSoFar,
  createLiveProgress,
  createRunProgress,
} from '../runProgress'
import { initStatus } from '../runSolver'
import type { TeamOptEvaluation, TeamOptStep, TeamOptTurn } from '../solveTypes'
import { createTogetherProgress } from '../togetherProgress'

const members: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']

const turn = (
  round: number,
  i: number,
  extra: Partial<TeamOptTurn> = {}
): TeamOptTurn => ({
  round,
  maxRounds: 4,
  step: i + 1,
  steps: members.length,
  characterKey: members[i],
  ...extra,
})
const round = (round: number, extra?: Partial<TeamOptTurn>) =>
  members.map((_, i) => turn(round, i, extra))

function follow(turns: TeamOptTurn[]) {
  const progressAt = createRunProgress()
  return turns.map((t) => ({ ...t, ...progressAt(t) }))
}

function expectOnlyForward(steps: TeamOptStep[]) {
  let reached = 0
  for (const { progress, covers } of steps) {
    // (a step shown to its end is not past where the next one starts)
    expect(progress).toBeGreaterThanOrEqual(reached - 1e-9)
    expect(covers).toBeGreaterThan(0)
    reached = progress + covers
  }
  expect(reached).toBeLessThan(1)
}

const stagesOf = (steps: TeamOptStep[]) => [
  ...new Set(steps.map((s) => s.stage)),
]

describe('a run’s progress', () => {
  it('goes through its stages in order, never back, however many looks it takes', () => {
    const progress = createTogetherProgress(members.length)
    progress.next('setup', 0)
    const look = (n: number) =>
      round(n).map((t, m) => {
        progress.next('options', n > 1 ? undefined : m)
        return { ...t, together: progress.now() }
      })
    const combination = (n: number, m: number) => {
      progress.next('combination')
      return turn(n, m, { together: progress.now(), exchange: true })
    }
    const steps = follow([
      ...look(1),
      ...look(2),
      ...look(3),
      combination(3, 1),
      combination(3, 0),
      // (a combination that paid: the team is looked at again)
      ...look(4),
      combination(4, 2),
      ...round(1),
      ...round(2),
      ...round(2, { exchange: true }),
      ...round(2, { finalCheck: true }),
    ])
    expect(stagesOf(steps)).toEqual(['find', 'improve', 'swap', 'check'])
    expectOnlyForward(steps)
    for (const at of [4, 8, 14, 19, 27])
      expect(steps[at].progress).toBeGreaterThan(steps[at - 4].progress)
    // (once everyone's gear is chosen, what is left only checks it)
    expect(steps.slice(-16).every((s) => s.stage === 'check')).toBe(true)
  })

  it('checks only its last pieces when gear is chosen one member at a time', () => {
    const steps = follow([
      ...round(1),
      ...round(2),
      ...round(2, { exchange: true }),
      ...round(2, { finalCheck: true }),
    ])
    expect(steps.map((s) => s.stage)).toEqual(
      ['find', 'improve', 'swap', 'check'].flatMap((s) => Array(4).fill(s))
    )
    expectOnlyForward(steps)
  })

  it('counts each weapon of a member, half its turn being their setup', () => {
    const weapons = [1, 2, 3, 4].map((weapon) =>
      turn(1, 0, { weapon, weapons: 4 })
    )
    const steps = follow([turn(1, 0), ...weapons, turn(1, 1)])
    expectOnlyForward(steps)
    const [start, first, , , last, next] = steps
    const whole = next.progress - start.progress
    expect(first.progress - start.progress).toBeCloseTo(whole / 2, 9)
    expect(last.progress + last.covers).toBeCloseTo(next.progress, 9)
    // (the member an energy weapon has search again is part of that weapon's search)
    const energy = follow([weapons[1], { ...weapons[1], energyFor: 'Yelan' }])
    expect(energy[1].progress).toBe(energy[0].progress)
  })

  it('takes a member’s repair for an improvement, not for a swap', () => {
    const steps = follow([
      ...round(1),
      turn(1, 2, { repair: true }),
      ...round(2),
      turn(2, 0, { exchange: true }),
    ])
    expect(steps.slice(4).map((s) => s.stage)).toEqual([
      ...Array(5).fill('improve'),
      'swap',
    ])
    expectOnlyForward(steps)
  })

  it('names the members through with a stage, and forgets none in its later rounds', () => {
    const steps = follow([
      ...round(1, { together: { progress: 0.1, covers: 0.1 } }),
      ...round(1),
      ...round(2),
    ])
    expect(steps.map((s) => s.done.length)).toEqual([
      0, 1, 2, 3, 0, 1, 2, 3, 4, 4, 4, 4,
    ])
    expect(steps[6].done).toEqual(['HuTao', 'Yelan'])
  })

  it('takes a single member’s rounds too', () => {
    const alone = (round: number, extra?: Partial<TeamOptTurn>) =>
      turn(round, 0, { steps: 1, ...extra })
    const steps = follow([
      alone(1),
      alone(2),
      alone(3),
      alone(3, { finalCheck: true }),
    ])
    expect(stagesOf(steps)).toEqual(['find', 'improve', 'check'])
    expectOnlyForward(steps)
  })
})

describe('a run’s progress within its steps', () => {
  /** The run at `now` (ms after its start), its step's search `tested` of 100 through */
  const at = (step: TeamOptStep | undefined, tested?: number) => ({
    ...initStatus(),
    step,
    ...(tested !== undefined && { tested, total: 100 }),
  })
  const [first, second, third] = follow(round(1))
  const last = follow(round(2, { finalCheck: true }))[3]

  const isRising = (shown: number[]) =>
    shown.every((x, i) => !i || x > shown[i - 1])

  it('moves from the start, its steps sharing what getting ready left of the line', () => {
    for (const [ms, least, most] of [
      [600, 0.05, 0.15],
      [60_000, 0.25, 0.5],
    ]) {
      const live = createLiveProgress(0)
      const ready = [0, ms / 2, ms].map((now) => live(at(undefined), now))
      expect(ready[0]).toBe(0)
      expect(isRising(ready)).toBe(true)
      expect(ready[2]).toBeGreaterThan(least)
      expect(ready[2]).toBeLessThan(most)
      // (a step further on: there within a moment, not at once)
      const [soon, then] = [50, 500].map((more) => live(at(last), ms + more))
      expect(soon).toBeLessThan(0.75)
      expect(then).toBeGreaterThan(0.85)
    }
  })

  it('starts at the start, whatever room it has before the first step', () => {
    for (const room of [0.25, 0.08]) {
      const live = createLiveProgress(0, room)
      const shown = [0, 100, 200, 300].map((now) => live(at(undefined), now))
      expect(isRising(shown)).toBe(true)
      // (0.3 s of getting ready: not much further than the start's own pace)
      expect(shown[3]).toBeLessThan(0.05)
    }
  })

  it('follows a search’s combinations, each search of a step taking some of what is left', () => {
    const live = createLiveProgress(0)
    const shown = [
      live(at(first), 1_000),
      live(at(first, 10), 1_100),
      live(at(first, 50), 20_000),
      live(at(first, 100), 40_000),
      // (its next search: counted from the start again)
      live(at(first), 40_100),
      live(at(first, 50), 60_000),
      live(at(first, 100), 80_000),
    ]
    expect(isRising(shown)).toBe(true)
    expect(shown[3]).toBeGreaterThan(first.covers * 0.8)
  })

  it('is where the run is a moment after each step starts, past it or not', () => {
    const live = createLiveProgress(0)
    const shown: number[] = []
    for (const [i, step] of [first, second, third].entries())
      for (const ms of [0, 100, 600, 1_000])
        shown.push(live(at(step), 1_000 + i * 1_000 + ms))
    expect(isRising(shown.filter((x, i) => !i || x !== shown[i - 1]))).toBe(
      true
    )
    for (const [i, step] of [first, second, third].entries())
      expect(shown[i * 4 + 2]).toBeGreaterThan(step.progress - 0.005)
  })

  it('never stands still in a step that takes far longer than it is taken for', () => {
    const live = createLiveProgress(0)
    const step = { ...second, progress: 0.7, covers: 0.004 }
    live(at(first), 500)
    const shown = Array.from({ length: 300 }, (_, i) =>
      live(at(step), 1_000 + i * 100)
    )
    expect(isRising(shown)).toBe(true)
    // (ever slower: 30 seconds in a step of a second's run leave some of the line)
    const gains = [10, 100, 290].map((i) => shown[i] - shown[i - 9])
    expect(gains).toEqual([...gains].sort((a, b) => b - a))
    expect(shown[299]).toBeLessThan(0.95)
  })

  it('goes on from where it was after a while without a reading, never to the end', () => {
    const live = createLiveProgress(0)
    live(at(third), 2_000)
    const back = live(at(third), 600_000)
    expect(back).toBeGreaterThan(third.progress)
    expect(back).toBeLessThan(0.9)
    expect(live(at(third), 600_000)).toBe(back)
  })
})

describe('the best team so far', () => {
  type Gear = { weaponIds: Record<string, string> }
  /** `unmet`: a minimum missed; `time`: its rotation's; `played`: false while only told */
  type Team = {
    total: number
    unmet?: boolean
    rules?: false
    time?: number
    played?: boolean
  }
  /** What a run shows once its team is the one at `i` */
  function runOf(teams: Team[], equipped = 400) {
    const worn = { builds: {}, weaponIds: { HuTao: 'worn' } }
    const state = { builds: {}, weaponIds: {} as Record<string, string> }
    const teamOf = (s: Gear) =>
      s === worn
        ? { total: equipped, unmet: true }
        : (teams[Number(s.weaponIds['HuTao'])] as Team)
    const evaluateIn = (s: Gear) => ({
      total: teamOf(s).total,
      members: {},
      attacks: {},
      unmet: teamOf(s).unmet ? { HuTao: [0] } : {},
    })
    const best = createBestSoFar({
      state,
      worn,
      order: [{ characterKey: 'HuTao' }],
      artsIn: () => [],
      keepsSetRules: () => teamOf(state).rules ?? true,
      evaluateIn,
      playedIn: (s: Gear) =>
        teamOf(s).played === false ? undefined : evaluateIn(s),
      shownIn: (_: Gear, ranked: TeamOptEvaluation) => ranked,
      timeIn: (s: Gear) => teamOf(s).time ?? 20,
    } as unknown as Parameters<typeof createBestSoFar>[0])
    return (i: number) => {
      state.weaponIds = { HuTao: `${i}` }
      return best()
    }
  }
  const runWith = (teams: Team[], equipped?: number) => {
    const at = runOf(teams, equipped)
    return teams.map((_, i) => at(i))
  }

  it('never falls, and leaves out teams below a minimum or outside their set rules', () => {
    expect(
      runWith([
        { total: 900, unmet: true },
        { total: 500 },
        { total: 450 },
        { total: 800, rules: false },
        { total: 620 },
      ]).map((best) => best?.total)
    ).toEqual([undefined, 500, 500, 500, 620])
  })

  it('counts a team once it was played with its own builds', () => {
    const teams: Team[] = [{ total: 500 }, { total: 700, played: false }]
    const at = runOf(teams)
    expect([at(0)?.total, at(1)?.total]).toEqual([500, 500])
    teams[1].played = true
    expect(at(1)?.total).toBe(700)
  })

  it('gains over the equipped team’s damage per second, whatever that team misses', () => {
    const [same, longer] = runWith([{ total: 500 }, { total: 600, time: 24 }])
    expect(same?.gain).toBeCloseTo(0.25, 9)
    expect(longer).toEqual({ total: 600, rotationTime: 24, gain: 0.25 })
    expect(runWith([{ total: 500 }], 0)[0]?.gain).toBe(0)
  })
})
