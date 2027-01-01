import { describe, expect, it } from 'vitest'
import { errorList } from './errors.mjs'
import { stackReader } from './stacks.mjs'

const NOW = Date.parse('2026-12-28T10:00:00Z')

const visit = (id, more = {}) => ({
  ...{ id, day: '2026-12-28', site: 'released', version: '1.131.0' },
  ...{ browser: 'Chrome 159', os: 'Windows', country: 'IN' },
  ...{ device: 'desktop' },
  ...more,
})
const found = (problem, visit, more = {}) => ({
  ...{ problem, visit, day: '2026-12-28', kind: 'logged', times: 1 },
  ...{ page: 'team-kqm', running: [], trail: [] },
  ...more,
})
const text = (id, more = {}) => ({
  ...{ id, version: '1.131.0', message: 'Error: Lost', components: '' },
  stack: `at f (a-Ab12Cd34.js:1:${id.length})`,
  ...more,
})
const textsOf = (...texts) => Object.fromEntries(texts.map((x) => [x.id, x]))

const inFile = (file, more) => ({ raw: 'x', isOurs: true, file, ...more })
const listed = (usage, more = {}) =>
  errorList(usage, { days: 7, site: 'all', placesOf: () => [], ...more }, NOW)

describe('one entry for the same error', () => {
  it('of several builds, by where in the source it is', () => {
    const problems = textsOf(
      text('one', { version: '1.99.0', components: 'at App' }),
      text('two', { message: 'Error: Lost', version: '1.131.0' }),
      text('three', { message: 'Error: Lost', version: '1.131.0' })
    )
    const places = {
      one: [inFile('libs/a.ts', { within: 'f', line: 3 })],
      two: [{ raw: 'react.js' }, inFile('libs/a.ts', { within: 'f', line: 9 })],
      three: [inFile('libs/a.ts', { within: 'g', line: 20 })],
    }
    const [first, second, ...others] = listed(
      {
        problems,
        visits: [
          visit('a', { day: '2026-12-26', version: '1.99.0', os: 'iOS' }),
          visit('b'),
          visit('c'),
        ],
        cases: [
          found('one', 'a', { day: '2026-12-26', times: 4 }),
          found('two', 'b', { kind: 'crash', running: ['kqm'] }),
          found('three', 'c'),
        ],
      },
      {
        placesOf: ({ id }, part) =>
          part === 'components' ? [{ raw: `of ${id}` }] : places[id],
      }
    )
    expect(others).toEqual([])
    expect(first).toMatchObject({
      ...{ kind: 'crash', visits: 2, times: 5, status: 'new' },
      ...{ first: '2026-12-26', last: '2026-12-28', version: '1.131.0' },
      versions: ['1.99.0', '1.131.0'],
      places: places.two,
      components: [{ raw: 'of one' }],
      pages: [{ name: 'KQM Theorycrafting', visits: 2 }],
      running: [{ name: 'KQM Theorycrafting', visits: 1 }],
      systems: [
        { name: 'Windows', visits: 1 },
        { name: 'iOS', visits: 1 },
      ],
      messages: [],
    })
    expect(first.cases.map((x) => x.version)).toEqual(['1.131.0', '1.99.0'])
    expect(first.days).toEqual([0, 0, 0, 0, 1, 0, 1])
    expect(second.visits).toBe(1)
  })

  it('whatever file did not load, and whatever number is in it', () => {
    const usage = {
      problems: textsOf(
        text('a', { message: 'Did not load: page-Ab-2Cd_4.js', stack: '' }),
        text('b', { message: 'Did not load: db-Zz12Cd34.js', stack: '' }),
        text('c', { message: 'Error: 12 of 40', stack: '' }),
        text('d', { message: 'Error: 7 of 40', stack: '' })
      ),
      visits: ['a', 'b', 'c', 'd'].map((id) => visit(id)),
      cases: ['a', 'b', 'c', 'd'].map((id) => found(id, id)),
    }
    const entries = listed(usage)
    expect(entries.map((x) => x.visits)).toEqual([2, 2])
    expect(entries[0].messages.map((x) => x.name)).toEqual([
      'Did not load: page-Ab-2Cd_4.js',
      'Did not load: db-Zz12Cd34.js',
    ])
  })

  it('of every browser, though Firefox lists the class of the error too', () => {
    const at = inFile('libs/a.ts', { within: 'start', line: 9 })
    const ownClass = { within: 'Unavailable', line: 3 }
    const places = {
      chrome: [at],
      firefox: [
        inFile('libs/a.ts', {
          ...ownClass,
          code: 'export class Unavailable extends Error {}',
        }),
        at,
      ],
      other: [inFile('libs/a.ts', { within: 'run', line: 20 })],
    }
    const ids = Object.keys(places)
    const usage = {
      problems: textsOf(...ids.map((id) => text(id))),
      visits: ids.map((id) => visit(id)),
      cases: ids.map((id) => found(id, id)),
    }
    const placesOf = ({ id }) => places[id]
    expect(listed(usage, { placesOf }).map((x) => x.visits)).toEqual([2, 1])
  })

  it('counts a visit once, however many kinds of the error it had', () => {
    const [entry] = listed({
      problems: textsOf(
        text('a', { message: 'Error: 12 of 40', stack: '' }),
        text('b', { message: 'Error: 7 of 40', stack: '' })
      ),
      visits: [visit('v'), visit('w', { os: 'iOS' })],
      cases: [
        found('a', 'v', { running: ['kqm'] }),
        found('b', 'v', { running: ['kqm'] }),
        found('b', 'w'),
      ],
    })
    expect(entry).toMatchObject({
      ...{ visits: 2, times: 3 },
      pages: [{ name: 'KQM Theorycrafting', visits: 2 }],
      running: [{ name: 'KQM Theorycrafting', visits: 1 }],
      systems: [
        { name: 'Windows', visits: 1 },
        { name: 'iOS', visits: 1 },
      ],
      messages: [
        { name: 'Error: 7 of 40', visits: 2 },
        { name: 'Error: 12 of 40', visits: 1 },
      ],
    })
  })

  it('by the script when its source is not known', () => {
    const usage = {
      problems: textsOf(
        text('a', { stack: 'at f (app-Ab12Cd34.js:1:2)' }),
        text('b', { stack: 'at g (app-Zz99Zz99.js:1:7)' }),
        text('c', { stack: 'at g (vendor-Zz99Zz99.js:1:7)' })
      ),
      visits: ['a', 'b', 'c'].map((id) => visit(id)),
      cases: ['a', 'b', 'c'].map((id) => found(id, id)),
    }
    const read = stackReader({ readMap: () => undefined })
    const placesOf = ({ stack, version }) => read(stack, version)
    expect(listed(usage, { placesOf }).map((x) => x.visits)).toEqual([2, 1])
  })
})

it('says what led to it in words', () => {
  const trail = [
    ...['0 home', '12 write-rotation', '40 run kqm', '41 gone-since'],
    '65 stopped',
  ]
  const [{ cases }] = listed({
    problems: textsOf(text('p')),
    visits: [visit('a')],
    cases: [found('p', 'a', { trail })],
  })
  expect(cases[0].steps).toEqual([
    { at: 0, kind: 'page', label: 'Home' },
    { at: 12, kind: 'use', label: 'Write rotation' },
    { at: 40, kind: 'run', label: 'KQM Theorycrafting' },
    { at: 41, kind: 'use', label: 'gone-since' },
    { at: 65, kind: 'use', label: 'The last sign of life' },
  ])
})

describe('leaves out', () => {
  const usage = {
    problems: textsOf(text('p')),
    visits: [
      visit('a'),
      visit('b', { site: 'beta' }),
      visit('c', { site: 'local' }),
      visit('d'),
    ],
    cases: [
      found('p', 'a'),
      found('p', 'b'),
      found('p', 'c'),
      found('p', 'd', { day: '2026-12-01' }),
      found('gone', 'a'),
    ],
  }
  it.each([
    [{}, 2],
    [{ site: 'beta' }, 1],
    [{ site: 'local' }, 1],
    [{ days: 30 }, 3],
  ])('what was not asked for: %o', (choices, visits) => {
    expect(listed(usage, choices).map((x) => x.visits)).toEqual([visits])
  })
})

it('is of the version it came in, not of the one its visit went on to', () => {
  const usage = {
    problems: textsOf(text('p', { version: '1.99.0' })),
    visits: [visit('a', { version: '1.100.0' })],
    cases: [found('p', 'a')],
  }
  const [{ key, versions, cases }] = listed(usage)
  expect(versions).toEqual(['1.99.0'])
  expect(cases[0].version).toBe('1.99.0')
  const marks = { [key]: { status: 'done', version: '1.99.0' } }
  expect(listed(usage, { marks })[0].status).toBe('done')
})

describe('what was done about it', () => {
  const usage = (version) => ({
    problems: textsOf(text('p', { version })),
    visits: [visit('a', { version })],
    cases: [found('p', 'a')],
  })
  const [{ key }] = listed(usage('1.99.0'))
  it.each([
    ['done', '1.99.0', 'done'],
    ['done', '1.100.0', 'back'],
    ['unexplained', '1.99.0', 'unexplained'],
    ['unexplained', '1.100.0', 'back'],
    ['notbug', '1.100.0', 'notbug'],
    ['cantfix', '1.100.0', 'cantfix'],
    ['seen', '1.100.0', 'seen'],
  ])('%s in 1.99.0, seen in %s: %s', (status, version, now) => {
    const marks = { [key]: { status, version: '1.99.0' } }
    expect(listed(usage(version), { marks })[0].status).toBe(now)
  })
})
