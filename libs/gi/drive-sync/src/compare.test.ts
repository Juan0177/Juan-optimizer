import { hasNews, isAnother, isMuchGone, isReplaced } from './compare'
import { withoutDefaultName } from './entries'

const texts = (entries: Record<string, object>) =>
  new Map(
    Object.entries(entries).map(([key, value]) => [key, JSON.stringify(value)])
  )
const pieces = (count: number, setKey: string, first = 0) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, i) => [
      `artifact_${first + i}`,
      { setKey, slotKey: 'flower', level: i },
    ])
  )

describe('a change that gave way', () => {
  const before = texts({
    team_1: { name: 'A', notes: '', lastEdit: 1 },
    artifact_1: { level: 0, location: 'Amber' },
  })
  const change = (key: string, value: object) =>
    new Map([...before, [key, JSON.stringify(value)]])
  const renamed = change('team_1', { name: 'B', notes: '', lastEdit: 2 })

  it('is one of a field that has something else now', () => {
    const other = change('team_1', { name: 'C', notes: '', lastEdit: 3 })
    expect(isReplaced(before, renamed, other)).toBe(true)
    expect(isReplaced(before, renamed, renamed)).toBe(false)
  })

  it('is none where another field was changed, or only when', () => {
    const both = change('team_1', { name: 'B', notes: 'x', lastEdit: 3 })
    expect(isReplaced(before, renamed, both)).toBe(false)
    const later = change('team_1', { name: 'A', notes: '', lastEdit: 9 })
    expect(isReplaced(before, later, before)).toBe(false)
  })

  it('is one where the whole entry is gone, unless it was only taken off', () => {
    const without = new Map(before)
    without.delete('team_1')
    expect(isReplaced(before, renamed, without)).toBe(true)
    const gone = new Map(before)
    gone.delete('artifact_1')
    const off = change('artifact_1', { level: 0, location: '' })
    expect(isReplaced(before, off, gone)).toBe(false)
    const levelled = change('artifact_1', { level: 4, location: '' })
    expect(isReplaced(before, levelled, gone)).toBe(true)
  })

  it('is none of what a run finds again', () => {
    const list = (n: number) => texts({ generatedBuildList_1: { builds: [n] } })
    expect(isReplaced(list(1), list(2), list(3))).toBe(false)
  })
})

it('is news only where the player sees something else', () => {
  const team = (value: object) => texts({ team_1: { name: 'A', ...value } })
  expect(hasNews(team({}), team({}))).toBe(false)
  expect(hasNews(team({ lastEdit: 1 }), team({ lastEdit: 2 }))).toBe(false)
  expect(hasNews(team({}), team({ teamOptFrom: 1, teamOptTo: 1 }))).toBe(false)
  expect(hasNews(team({}), team({ notes: 'x' }))).toBe(true)
  expect(hasNews(team({}), new Map())).toBe(true)
  expect(hasNews(new Map(), team({}))).toBe(true)
})

it('knows another database with the same ids', () => {
  const mine = texts(pieces(20, 'GladiatorsFinale'))
  const changed = texts({
    ...pieces(12, 'GladiatorsFinale'),
    ...pieces(8, 'WanderersTroupe', 12),
    ...pieces(300, 'WanderersTroupe', 100),
  })
  expect(isAnother(mine, texts(pieces(20, 'WanderersTroupe')))).toBe(true)
  expect(isAnother(mine, changed)).toBe(false)
  expect(isAnother(mine, new Map())).toBe(false)
  expect(isAnother(new Map(), mine)).toBe(false)
})

it('says when much of a database is gone', () => {
  const all = texts(pieces(100, 'GladiatorsFinale'))
  const left = (count: number) => texts(pieces(count, 'GladiatorsFinale'))
  expect(isMuchGone(all, left(80))).toBe(false)
  expect(isMuchGone(all, left(60))).toBe(true)
  expect(isMuchGone(all, texts(pieces(100, 'WanderersTroupe')))).toBe(true)
  // (one or two of a few)
  expect(isMuchGone(left(3), left(1))).toBe(false)
  expect(isMuchGone(left(3), left(0))).toBe(true)
  expect(isMuchGone(new Map(), all)).toBe(false)
})

it('gives a database that has no name of its own that of its new place', () => {
  const nameOf = (name: string) =>
    JSON.parse(
      withoutDefaultName(texts({ dbMeta: { name, lastEdit: 1 } })).get(
        'dbMeta'
      )!
    )
  expect(nameOf('Database 1')).toEqual({ lastEdit: 1 })
  expect(nameOf('Database 10')).toEqual({ lastEdit: 1 })
  expect(nameOf('Main')).toEqual({ name: 'Main', lastEdit: 1 })
  expect(nameOf('Database 1 old')).toMatchObject({ name: 'Database 1 old' })
})
