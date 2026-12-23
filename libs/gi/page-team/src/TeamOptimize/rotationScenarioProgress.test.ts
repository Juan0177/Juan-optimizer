import type { KqmStep } from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptStep } from '@genshin-optimizer/engine/optimizers/team'
import {
  createLiveProgress,
  initStatus,
} from '@genshin-optimizer/engine/optimizers/team'
import { describe, expect, it } from 'vitest'
import { kqmLiveStep, teamLiveStep } from './rotationScenarioRun'

const names = [
  { characterKey: 'Varesa' as const, name: 'Varesa' },
  { characterKey: 'Mavuika' as const, name: 'Mavuika' },
]
const step: TeamOptStep = {
  round: 1,
  maxRounds: 4,
  step: 1,
  steps: 2,
  characterKey: 'Varesa',
  stage: 'find',
  progress: 0.1,
  covers: 0.1,
  done: [],
}

describe('teamLiveStep', () => {
  it('says what the run is doing, for whom and with which weapon', () => {
    const detail = (step?: TeamOptStep) =>
      teamLiveStep(names, { step }, 0.5).detail
    expect(detail()).toBe('Preparing builds…')
    expect(detail(step)).toBe('Finding builds · Varesa')
    expect(detail({ ...step, weapon: 2, weapons: 5 })).toBe(
      'Finding builds · Varesa · weapon 2/5'
    )
    expect(
      detail({ ...step, characterKey: 'Mavuika', stage: 'improve', round: 3 })
    ).toBe('Improving builds · Mavuika')
    expect(detail({ ...step, stage: 'swap', exchange: true })).toBe(
      'Swapping gear · Varesa'
    )
    expect(detail({ ...step, stage: 'check' })).toBe('Final check · Varesa')
  })

  it('never goes back, nor to its end before the result is in', () => {
    const progressAt = createLiveProgress(0)
    const status = initStatus()
    const shown: number[] = []
    const report = (now: number) => {
      shown.push(teamLiveStep(names, status, progressAt(status, now)).fraction)
    }
    report(0)
    report(900)
    for (const [i, progress] of [0.1, 0.2, 0.45, 0.67, 0.85, 0.96].entries()) {
      Object.assign(status, initStatus(), {
        step: { ...step, step: i, progress, covers: 0.02 },
      })
      report(1_000 + i * 100)
      Object.assign(status, { tested: 50, total: 100 })
      report(1_040 + i * 100)
      Object.assign(status, { tested: 100 })
      report(1_080 + i * 100)
    }
    expect(shown).toEqual([...shown].sort((a, b) => a - b))
    expect(shown[0]).toBeGreaterThan(0)
    expect(shown.at(-1)).toBeLessThanOrEqual(0.97)
  })
})

describe('kqmLiveStep', () => {
  it('says the same of a KQM run, with the gear it is at', () => {
    const run: KqmStep = {
      stage: 'find',
      characterKey: 'Varesa',
      progress: 0.3,
      covers: 0.1,
      tried: 0,
    }
    const detail = (extra: Partial<KqmStep>) =>
      kqmLiveStep(names, { ...run, ...extra }).detail
    expect(detail({})).toBe('Finding builds · Varesa')
    expect(detail({ count: { of: 'weapons', done: 2, total: 45 } })).toBe(
      'Finding builds · Varesa · weapon 3/45'
    )
    expect(
      detail({
        stage: 'rank',
        characterKey: undefined,
        count: { of: 'options', done: 120, total: 373 },
      })
    ).toBe('Ranking gear · options 120/373')
    expect(kqmLiveStep(names, run).fraction).toBe(0.3)
    expect(kqmLiveStep(names, { ...run, progress: 1 }).fraction).toBeLessThan(1)
  })
})
