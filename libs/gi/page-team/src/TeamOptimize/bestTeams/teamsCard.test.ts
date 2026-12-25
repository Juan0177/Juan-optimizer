import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { TeamsCardConsidered } from '@genshin-optimizer/gi/ui'
import { consideredLayout } from '@genshin-optimizer/gi/ui'
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import type { BestTeamsOutcome } from './search'
import type { BestTeamRow } from './searchRows'
import { teamsCardData } from './teamsCard'
import { built } from './testRuns'
import { libraryTeam, testDatabase } from './testTeams'
import type { SearchUsed } from './useBestTeams'

/** The key and its values, to see which text is asked for */
const t = ((key: string, options?: unknown) =>
  options && typeof options === 'object'
    ? `${key} ${JSON.stringify(options)}`
    : key) as unknown as TFunction

const row = (dps: number, over: Partial<BestTeamRow> = {}) =>
  ({
    members: libraryTeam,
    dps,
    stage: 'full',
    rotation: { kind: 'library', text: '', opener: '' },
    sources: {
      HuTao: { kind: 'own', from: 'equipped' },
      Zhongli: { kind: 'tc', rolls: 14, asked: 28 },
    },
    erShort: [],
    result: {
      constellations: { HuTao: 1, Zhongli: 2 },
      builds: {
        Zhongli: {
          weapon: { key: 'FavoniusLance', refinement: 3 },
          sets: { TenacityOfTheMillelith: 4 },
          mains: { sands: 'hp_', goblet: 'hp_', circlet: 'hp_' },
        },
      },
    },
    ...over,
  }) as unknown as BestTeamRow

const cardOf = (
  database: ArtCharDatabase,
  rows: BestTeamRow[],
  over: { used?: Partial<SearchUsed>; changed?: boolean } = {}
) =>
  teamsCardData({
    t,
    tPage: t,
    language: 'en',
    database,
    gender: 'F',
    openTeamId: '',
    kqm: true,
    outcome: { rows, tried: 40 } as unknown as BestTeamsOutcome,
    used: {
      main: 'HuTao',
      pool: ['Yelan', 'Xingqiu', 'Zhongli', 'Diona'],
      locked: ['Yelan'],
      standard: { rolls: 28 },
      rollKey: 'main:custom:28',
      constellations: { Zhongli: 2 },
      playedAt: { HuTao: 1, Yelan: 0, Xingqiu: 6, Zhongli: 2, Diona: 6 },
      ...over.used,
    },
    changed: !!over.changed,
  })

const owned = () => {
  const { database } = testDatabase()
  built(database, 'HuTao')
  return database
}

describe('the picture of the best teams', () => {
  it('has the five teams shown, never the open one without a place nor an estimate', () => {
    const rows = [900, 800, 700, 600, 500, 400].map((dps, i) =>
      row(dps, { current: i === 5 })
    )
    const card = cardOf(owned(), [...rows, row(9999, { stage: 'estimate' })])
    expect(card.teams.map((x) => x.dps)).toEqual([
      '900',
      '800',
      '700',
      '600',
      '500',
    ])
    expect(card.teams[1]).toMatchObject({ share: 800 / 900, gap: '−11%' })
    expect(card.teams[0]!.gap).toBeUndefined()
  })

  it('each member has its constellation, weapon and sets', () => {
    const member = (changed: boolean, i: number) =>
      cardOf(owned(), [row(900)], { changed }).teams[0]!.members[i]!
    expect(member(false, 0)).toMatchObject({
      constellation: 1,
      own: true,
      weapon: { refinement: 1 },
      sets: [{ pieces: 4 }],
    })
    expect(member(false, 3)).toMatchObject({
      constellation: 2,
      own: false,
      weapon: { refinement: 3 },
      sets: [{ pieces: 4 }],
    })
    // (today's gear is not what the result was made with)
    expect(member(true, 0).weapon).toBeUndefined()
    expect(member(true, 3).weapon).toBeDefined()
  })

  it('has what the search was made with: the filters and every character considered', () => {
    const card = cardOf(owned(), [row(900)])
    expect(card.filters.map((f) => f.value)).toEqual([
      expect.any(String),
      'bestTeams.mode.mixed',
      'bestTeams.card.default',
      'bestTeams.likeMain {"n":28}',
      expect.any(String),
      'bestTeams.card.chosenCount {"n":1}',
      '40',
    ])
    expect(card.considered).toHaveLength(5)
    const at = (constellation: number, element: string) =>
      card.considered.filter(
        (c) => c.constellation === constellation && c.element === element
      )
    expect(at(2, 'geo')).toMatchObject([
      { chosen: true, locked: false, shown: true },
    ])
    expect(at(0, 'hydro')).toMatchObject([{ chosen: false, locked: true }])
    expect(at(6, 'cryo')).toMatchObject([{ shown: false }])
  })

  it('says who is short of Energy Recharge, without a gap to a team that is not', () => {
    const short = row(950, { erShort: ['Yelan' as CharacterKey] })
    const { teams } = cardOf(owned(), [row(900), short])
    expect(teams[1]).toMatchObject({ warning: true, gap: undefined })
    expect(teams[1]!.note).toMatch(/^bestTeams.card.erShort/)
  })
})

describe('the characters considered', () => {
  const of = (element: string, n: number) =>
    Array.from(
      { length: n },
      () => ({ element, elementColor: '#fff' }) as TeamsCardConsidered
    )

  it('each element starts with its symbol, never alone at a line’s end', () => {
    // (25 to a line)
    const { cells, rows } = consideredLayout([
      ...of('pyro', 24),
      ...of('geo', 3),
    ])
    expect(cells).toHaveLength(29)
    expect(cells.at(-4)).toMatchObject({ element: 'geo', col: 0, row: 1 })
    expect(rows).toBe(2)
    for (const pyro of [22, 23, 24, 25]) {
      const laid = consideredLayout([...of('pyro', pyro), ...of('geo', 1)])
      const [symbol, first] = laid.cells.slice(-2)
      expect(symbol!.row).toBe(first!.row)
    }
  })

  it('nobody: no line', () => {
    expect(consideredLayout([])).toEqual({ cells: [], rows: 0 })
  })
})
