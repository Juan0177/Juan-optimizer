import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { optimizeTeamKqm } from '../kqm'
import { createKqmRunProgress } from '../kqmRunProgress'
import type { KqmStep } from '../kqmTypes'
import { ayaka, setup, shenhe } from './kqmTestTeam'

type Report = Omit<KqmStep, 'tried' | 'best'>
/** The stages in the order they came, each time one begins */
const stagesOf = (steps: readonly Pick<KqmStep, 'stage'>[]) =>
  steps.map((s) => s.stage).filter((stage, i, all) => stage !== all[i - 1])

function expectForward(steps: readonly Report[]) {
  for (const [i, { progress, covers }] of steps.entries()) {
    expect(progress).toBeGreaterThanOrEqual(steps[i - 1]?.progress ?? 0)
    expect(covers).toBeGreaterThanOrEqual(0)
    expect(progress + covers).toBeLessThanOrEqual(0.98 + 1e-9)
  }
}

describe('createKqmRunProgress', () => {
  const follow = (
    setting: { full?: boolean; ranks?: boolean; settling?: () => boolean } = {}
  ) => {
    const steps: Report[] = []
    const progress = createKqmRunProgress({
      full: false,
      ranks: true,
      members: 4,
      ...setting,
      onStep: (step) => void steps.push(step),
    })
    return { steps, progress }
  }

  it('shares a stage among its parts, and starts the next one at its own place', () => {
    const { steps, progress } = follow()
    for (let i = 0; i < 4; i++) {
      progress.begin('find', 4 - i)
      progress.report()
    }
    progress.begin('improve', 8)
    progress.report()
    const [a, b, , d, improve] = steps
    for (const { covers } of [b, d]) expect(covers).toBeCloseTo(a.covers)
    expect(d.progress + d.covers).toBeCloseTo(improve.progress)
    // (more rounds may follow: a round leaves room for them)
    expect(improve.covers).toBeLessThan(a.covers)
    expectForward(steps)
  })

  it('goes on in its last stage when rounds and rankings follow the first ones', () => {
    const { steps, progress } = follow({ full: true })
    for (const stage of ['find', 'improve', 'rank', 'check'] as const) {
      expect(progress.checking()).toBe(false)
      progress.begin(stage, 2)
      progress.report()
    }
    expect(progress.checking()).toBe(true)
    for (let pass = 0; pass < 20; pass++)
      for (const stage of ['improve', 'rank', 'check'] as const) {
        progress.begin(stage, 4)
        progress.report()
      }
    expect(stagesOf(steps)).toEqual(['find', 'improve', 'rank', 'check'])
    expectForward(steps)
  })

  it('only improves builds while a full run settles on its contenders, whatever it ranks then', () => {
    let settling = true
    const { steps, progress } = follow({ full: true, settling: () => settling })
    const pass = () => {
      for (let i = 0; i < 4; i++) {
        progress.begin('improve', 8 - i)
        progress.report()
      }
      progress.begin('rank', 1)
      progress.report()
      progress.begin('check', 3)
      progress.report()
    }
    progress.begin('find', 1)
    progress.report()
    for (let i = 0; i < 6; i++) pass()
    expect(stagesOf(steps)).toEqual(['find', 'improve'])
    expect(progress.checking()).toBe(false)
    const settled = steps.at(-1)!
    // (there is room left for the round with everything it may use)
    expect(settled.covers).toBeGreaterThan(0)
    settling = false
    pass()
    expect(stagesOf(steps)).toEqual(['find', 'improve', 'rank', 'check'])
    expect(progress.checking()).toBe(true)
    expectForward(steps)
  })

  it('follows a count within a part, and stays where it is while the count grows', () => {
    const { steps, progress } = follow()
    progress.begin('find', 2)
    progress.report()
    progress.report({}, 2 / 4)
    progress.report({}, 2 / 8)
    progress.begin('find', 1)
    progress.report()
    const [start, half, grown, next] = steps
    expect(half.progress).toBeCloseTo(start.covers / 2)
    expect(grown).toEqual(half)
    expect(next.progress).toBeCloseTo(half.progress + half.covers)
    expectForward(steps)
  })

  it('gives the rounds the whole line when nothing is ranked', () => {
    const { steps, progress } = follow({ ranks: false })
    progress.begin('find', 1)
    progress.report()
    progress.begin('improve', 1)
    progress.report()
    expect(steps[1].progress + steps[1].covers).toBeCloseTo(0.98)
  })
})

describe('a KQM run’s progress', () => {
  /** A few weapons and sets each: a short run with every stage */
  const small = () => {
    const { database, teamId, teamOpt } = setup()
    const settings: TeamOpt = {
      ...teamOpt,
      rotationTime: 20,
      kqm: {
        ...teamOpt.kqm!,
        lockedWeapons: {
          [ayaka]: [
            { key: 'MistsplitterReforged' },
            { key: 'AmenomaKageuchi' },
          ],
          [shenhe]: [{ key: 'CalamityQueller' }, { key: 'FavoniusLance' }],
        },
        lockedSets: {
          [ayaka]: ['BlizzardStrayer', 'GladiatorsFinale'],
          [shenhe]: ['NoblesseOblige', 'GladiatorsFinale'],
        },
      },
    }
    return { database, teamId, teamOpt: settings, gender: 'F' as const }
  }

  it.each([
    false,
    true,
  ])('goes through its stages once and ends on the damage of the builds it gives (full: %s)', async (fullSearch) => {
    const steps: KqmStep[] = []
    const settings = small()
    settings.teamOpt.kqm!.fullSearch = fullSearch
    const result = (await optimizeTeamKqm({
      ...settings,
      onStep: (step) => void steps.push(step),
    }))!
    expect(stagesOf(steps)).toEqual(['find', 'improve', 'rank', 'check'])
    expectForward(steps)
    // (the members get their first build one after the other)
    expect(
      new Set(steps.flatMap((s) => (s.found ? [s.found.join()] : [])))
    ).toEqual(new Set(['', ayaka]))
    const { best, tried } = steps.at(-1)!
    expect(best!.rotationTime).toBe(20)
    expect(best!.total / result.after.total).toBeCloseTo(1, 6)
    expect(tried).toBeGreaterThan(0)
    const totals = steps.flatMap((s) => (s.best ? [s.best.total] : []))
    for (const [i, total] of totals.entries())
      expect(total).toBeGreaterThan((totals[i - 1] ?? 0) * (1 - 1e-9))
  }, 120_000)

  it('has no damage to show while a requirement is not met', async () => {
    const run = small()
    run.teamOpt.kqm!.energyRecharge = { [ayaka]: 900, [shenhe]: 100 }
    const steps: KqmStep[] = []
    await optimizeTeamKqm({
      ...run,
      skipRankings: true,
      onStep: (step) => void steps.push(step),
    })
    expect(steps.some((s) => s.characterKey === shenhe)).toBe(true)
    expect(steps.some((s) => s.best)).toBe(false)
  }, 120_000)
})
