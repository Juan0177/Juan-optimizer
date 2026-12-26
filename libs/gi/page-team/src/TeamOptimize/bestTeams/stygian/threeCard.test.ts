// juanlab: three teams for Stygian Onslaught, tests of the picture's content
import { stygianBosses } from '@genshin-optimizer/engine/fight'
import type { TFunction } from 'i18next'
import { describe, expect, it, vi } from 'vitest'
import type { BestTeamRow } from '../searchRows'
import { built } from '../testRuns'
import { libraryTeam, testDatabase } from '../testTeams'
import { threeCardData } from './threeCard'
import type { ThreeOutcome, ThreeUsed, TrioRow } from './types'

vi.mock('./season', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hpOverDps: (bossId: number) => bossId === 1009061,
}))

const t = ((key: string, options?: unknown) =>
  options && typeof options === 'object'
    ? `${key} ${JSON.stringify(options)}`
    : key) as unknown as TFunction

const team = {
  members: libraryTeam,
  rotation: { kind: 'adapted', text: '', opener: '' },
  sources: {
    HuTao: { kind: 'own', from: 'equipped' },
    Yelan: { kind: 'own', from: 'free' },
  },
  gear: {},
  erShort: ['Yelan'],
  result: { constellations: { HuTao: 1 }, builds: {} },
} as unknown as BestTeamRow
const rowOf = (id: number, over: Partial<TrioRow>): TrioRow => ({
  boss: stygianBosses.find((b) => b.id === id)!,
  settled: true,
  copies: [],
  unowned: [],
  alternatives: [],
  ...over,
})

const cardOf = (rows: TrioRow[], used: Partial<ThreeUsed> = {}) => {
  const { database } = testDatabase()
  built(database, 'HuTao')
  return threeCardData({
    t,
    language: 'en',
    database,
    gender: 'F',
    outcome: {
      rows,
      difficulty: 'fearless',
      tried: 40,
    } as unknown as ThreeOutcome,
    used: {
      mains: ['HuTao', 'Chasca', 'Wanderer'],
      pool: ['Yelan', 'Diona'],
      roll: { kind: 'main' },
      playedAt: { HuTao: 1 },
      ...used,
    },
    changed: false,
  })
}

describe('the picture of the three teams', () => {
  it('has each boss with its team, its time and how sure it is', () => {
    const { rows, total } = cardOf([
      rowOf(1014061, { row: team, seconds: 92 }),
      rowOf(1012063, { row: team, seconds: 135, settled: false }),
      rowOf(1009061, { row: team, seconds: 60 }),
    ])
    expect(rows.map((r) => [r.time, r.late])).toEqual([
      ['1:32', false],
      ['2:15', true],
      ['1:00', false],
    ])
    expect(total?.time).toBe('4:47')
    expect(rows.map((r) => !!r.signal)).toEqual([false, false, true])
    expect(rows[0]!.boss.icon).toBeTruthy()
    expect(rows[0]!.skipped).toBeUndefined()
    const { rows: skipping } = cardOf([
      rowOf(1014061, {
        row: { ...team, skipped: { every: { Yelan: 2 }, late: ['Zhongli'] } },
        seconds: 92,
      }),
    ])
    expect(skipping[0]!.skipped).toMatch(/Yelan, .*Zhongli/)
    expect(rows[0]!.note).toContain('stygian.full')
    expect(rows[1]!.note).toContain('stygian.estimate')
    expect(rows[0]!.warning).toContain('Yelan')
    expect(rows[0]!.members[0]).toMatchObject({
      build: 'bestTeams.ownBuild',
      constellation: 1,
      weapon: { refinement: 1 },
    })
    expect(rows[0]!.members[1]!.build).toBe('bestTeams.made')
  })

  it('a boss without a team says so, and there is no total', () => {
    const { rows, total } = cardOf([
      rowOf(1014061, { row: team, seconds: 92 }),
      rowOf(1012063, {}),
    ])
    expect(rows[1]).toMatchObject({
      members: [],
      note: 'bestTeams.stygian.card.noTeam',
    })
    expect(rows[1]!.time).toBeUndefined()
    expect(total).toBeUndefined()
  })

  it('has the filters and every character considered', () => {
    const labels = (used: Partial<ThreeUsed>) =>
      cardOf([rowOf(1014061, { row: team, seconds: 92 })], used).filters.map(
        (f) => f.label
      )
    expect(labels({})).toContain('bestTeams.weapons.label')
    expect(labels({})).toContain('bestTeams.tcRolls')
    // (no TC build is made there)
    expect(labels({ mode: 'mine' })).not.toContain('bestTeams.tcRolls')
    expect(labels({ mode: 'mine' })).toContain('bestTeams.mode.unbuilt')
    const { considered } = cardOf([rowOf(1014061, { row: team, seconds: 92 })])
    expect(considered).toHaveLength(5)
    expect(considered.filter((c) => c.shown)).toHaveLength(2)
  })
})
