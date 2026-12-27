import type { SimulationResult } from '@genshin-optimizer/engine/sim'
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import {
  lateText,
  leftOutRuns,
  leftOutSummary,
  playerSkillNote,
} from './playerSkillText'

const t = ((_key: string, opts: string | Record<string, unknown>) =>
  typeof opts === 'string'
    ? opts
    : Object.entries(opts).reduce(
        (out, [k, v]) => out.replaceAll(`{{${k}}}`, String(v)),
        String(opts['defaultValue'])
      )) as unknown as TFunction

describe('how late a button was pressed', () => {
  it('says why, by how it had to be pressed', () => {
    expect(lateText(t, { late: 4, press: 'timed' })).toBe(
      'Pressed 4 f late: too early would cut short what comes before it'
    )
    expect(lateText(t, { late: 14, press: 'weaved' })).toBe(
      'Pressed 14 f late: going back and forth between two buttons'
    )
    expect(lateText(t, { late: 3, press: 'tapped' })).toBe(
      'Pressed 3 f late: pressed again until the game takes it'
    )
  })

  it('tells what it was held longer apart', () => {
    expect(lateText(t, { late: 7, press: 'kept', held: 7 })).toBe(
      'Held 7 f longer than needed'
    )
    expect(lateText(t, { late: 13, press: 'timed', held: 3 })).toBe(
      'Pressed 10 f late: too early would cut short what comes before it. Held 3 f longer than needed'
    )
  })

  it('is nothing for one in time', () => {
    expect(lateText(t, {})).toBeUndefined()
  })
})

describe('what a player skill means', () => {
  it('says how much longer a rotation usually gets, at Pro nothing', () => {
    expect(playerSkillNote(t, 'pro')).not.toContain('longer')
    expect(playerSkillNote(t, 'normal')).toMatch(/\. Usually about 6% longer$/)
    expect(playerSkillNote(t, 'casual')).toMatch(/\. Usually about 11% longer$/)
  })
})

describe('what was left out for coming too late', () => {
  it('is counted by the actions written, each run told once, by member', () => {
    const run = (
      characterKey: 'HuTao' | 'Xiao',
      texts: string[],
      from: number,
      rotation: number
    ) => ({
      characterKey,
      actions: texts.map((text, i) => ({ text, index: from + i })),
      t: 0,
      rotation,
    })
    const sim = {
      leftOut: [
        run('HuTao', ['J', 'N1'], 20, 0),
        run('HuTao', ['N2', 'CA', 'J'], 50, 0),
        run('Xiao', ['J', 'HP'], 70, 0),
        run('HuTao', ['J', 'N1'], 20, 1),
        run('HuTao', ['CA', 'J'], 51, 1),
      ],
    } as unknown as SimulationResult
    const { count, runs } = leftOutRuns(sim)
    expect(count).toBe(7)
    expect(leftOutSummary(runs, (key) => key)).toBe(
      'HuTao J N1, N2 CA J, CA J; Xiao J HP'
    )
    expect(leftOutRuns(undefined)).toEqual({ count: 0, runs: [] })
  })
})
