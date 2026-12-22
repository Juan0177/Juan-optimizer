import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import {
  createBestSoFar,
  createLiveProgress,
  createRunProgress,
} from '../runProgress'
import { initStatus } from '../runSolver'
import type { TeamOptEvaluation, TeamOptStep, TeamOptTurn } from '../solveTypes'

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

function follow(turns: TeamOptTurn[], drafted: boolean) {
  const progressAt = createRunProgress()
  return turns.map((t) => ({ ...t, ...progressAt(t, drafted) }))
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
  it('goes through its stages in order, never back, however many rounds it takes', () => {
    const draft = { draft: true }
    const steps = follow(
      [
        ...round(1, draft),
        ...round(2, draft),
        ...round(3, draft),
        ...round(3, { ...draft, exchange: true }),
        // (an exchange that paid: the rounds go on)
        ...round(4, draft),
        turn(4, 0, { ...draft, setSwap: true }),
        turn(4, 2, { ...draft, setSwap: true }),
        ...round(5, { ...draft, setSwap: true }),
        ...round(1),
        ...round(2),
        ...round(2, { exchange: true }),
        ...round(2, { finalCheck: true }),
      ],
      true
    )
    expect(stagesOf(steps)).toEqual(['find', 'improve', 'swap', 'check'])
    expectOnlyForward(steps)
    for (const at of [4, 8, 12, 20, 30])
      expect(steps[at].progress).toBeGreaterThan(steps[at - 4].progress)
  })

  it('checks only its last pieces when it settles without drafts', () => {
    const steps = follow(
      [
        ...round(1),
        ...round(2),
        ...round(2, { exchange: true }),
        ...round(2, { finalCheck: true }),
      ],
      false
    )
    expect(steps.map((s) => s.stage)).toEqual(
      ['find', 'improve', 'swap', 'check'].flatMap((s) => Array(4).fill(s))
    )
    expectOnlyForward(steps)
  })

  it('counts each weapon of a member, half its turn being their setup', () => {
    const weapons = [1, 2, 3, 4].map((weapon) =>
      turn(1, 0, { weapon, weapons: 4 })
    )
    const steps = follow([turn(1, 0), ...weapons, turn(1, 1)], false)
    expectOnlyForward(steps)
    const [start, first, , , last, next] = steps
    const whole = next.progress - start.progress
    expect(first.progress - start.progress).toBeCloseTo(whole / 2, 9)
    expect(last.progress + last.covers).toBeCloseTo(next.progress, 9)
    // (the member an energy weapon has search again is part of that weapon's search)
    const energy = follow(
      [weapons[1], { ...weapons[1], energyFor: 'Yelan' }],
      false
    )
    expect(energy[1].progress).toBe(energy[0].progress)
  })

  it('takes a member’s repair for an improvement, not for a swap', () => {
    const steps = follow(
      [
        ...round(1),
        turn(1, 2, { repair: true }),
        ...round(2),
        turn(2, 0, { exchange: true }),
      ],
      false
    )
    expect(steps.slice(4).map((s) => s.stage)).toEqual([
      ...Array(5).fill('improve'),
      'swap',
    ])
    expectOnlyForward(steps)
  })

  it('names the members through with a stage, and forgets none in its later rounds', () => {
    const steps = follow(
      [...round(1, { draft: true }), ...round(1), ...round(2)],
      true
    )
    expect(steps.map((s) => s.done.length)).toEqual([
      0, 1, 2, 3, 0, 1, 2, 3, 4, 4, 4, 4,
    ])
    expect(steps[6].done).toEqual(['HuTao', 'Yelan'])
  })

  it('takes a single member’s rounds too', () => {
    const alone = (round: number, extra?: Partial<TeamOptTurn>) =>
      turn(round, 0, { steps: 1, ...extra })
    const steps = follow(
      [alone(1), alone(2), alone(3), alone(3, { finalCheck: true })],
      false
    )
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
  const [first, second, third] = follow(round(1), false)
  const last = follow(round(2, { finalCheck: true }), false)[3]

  it('moves from the start, its steps sharing what getting ready left of the line', () => {
    for (const [ms, least, most] of [
      [0, 0, 0],
      [600, 0.05, 0.1],
      [60_000, 0.2, 0.25],
    ]) {
      const live = createLiveProgress(0)
      const ready = [0, ms / 2, ms].map((now) => live(at(undefined), now))
      expect(ready).toEqual([...ready].sort((a, b) => a - b))
      expect(ready[0]).toBe(0)
      expect(ready[2]).toBeGreaterThanOrEqual(least)
      expect(ready[2]).toBeLessThanOrEqual(most)
      const [found, checked] = [first, last].map((step) => live(at(step), ms))
      expect(found).toBeCloseTo(ready[2], 9)
      expect(checked).toBeCloseTo(found + last.progress * (1 - found), 9)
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
    expect(shown).toEqual([...shown].sort((a, b) => a - b))
    expect(shown[2] - shown[1]).toBeCloseTo(first.covers * 0.8 * 0.4, 3)
    expect(shown[6]).toBeGreaterThan(shown[3])
    expect(shown[6]).toBeLessThan(first.covers)
  })

  it('creeps on through a step that counts nothing, and never goes back', () => {
    const live = createLiveProgress(0)
    const shown: number[] = []
    for (const [i, step] of [first, second, third].entries())
      for (const ms of [0, 100, 300, 5_000])
        shown.push(live(at(step), 1_000 + i * 5_000 + ms))
    expect(shown).toEqual([...shown].sort((a, b) => a - b))
    for (const [i, step] of [first, second, third].entries()) {
      expect(shown[i * 4]).toBeCloseTo(step.progress, 9)
      expect(shown[i * 4 + 1]).toBeGreaterThan(shown[i * 4])
      expect(shown[i * 4 + 3]).toBeLessThan(step.progress + step.covers)
    }
  })
})

describe('the best team so far', () => {
  type Gear = { weaponIds: Record<string, string> }
  /** A run whose team is worth `total`; `unmet`: with a minimum missed; `time`: its rotation's */
  function runWith(
    teams: { total: number; unmet?: boolean; rules?: false; time?: number }[],
    equipped = 400
  ) {
    const worn = { builds: {}, weaponIds: { HuTao: 'worn' } }
    const state = { builds: {}, weaponIds: {} as Record<string, string> }
    const teamOf = (s: Gear) =>
      s === worn
        ? { total: equipped, unmet: true }
        : teams[Number(s.weaponIds['HuTao'])]
    const best = createBestSoFar({
      state,
      worn,
      order: [{ characterKey: 'HuTao' }],
      artsIn: () => [],
      keepsSetRules: () => teamOf(state).rules ?? true,
      evaluateIn: (s: Gear) => ({
        total: teamOf(s).total,
        members: {},
        attacks: {},
        unmet: teamOf(s).unmet ? { HuTao: [0] } : {},
      }),
      shownIn: (_: Gear, ranked: TeamOptEvaluation) => ranked,
      timeIn: (s: Gear) => teamOf(s).time ?? 20,
    } as unknown as Parameters<typeof createBestSoFar>[0])
    return teams.map((_, i) => {
      state.weaponIds = { HuTao: `${i}` }
      return best()
    })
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

  it('gains over the equipped team’s damage per second, whatever that team misses', () => {
    const [same, longer] = runWith([{ total: 500 }, { total: 600, time: 24 }])
    expect(same?.gain).toBeCloseTo(0.25, 9)
    expect(longer).toEqual({ total: 600, rotationTime: 24, gain: 0.25 })
    expect(runWith([{ total: 500 }], 0)[0]?.gain).toBe(0)
  })
})
