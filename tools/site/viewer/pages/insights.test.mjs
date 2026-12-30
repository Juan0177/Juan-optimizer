// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { insightsOf } from './insights.js'

const titles = (numbers) =>
  insightsOf({
    ...{ headline: { visits: 500, broke: 0 }, runs: [], languages: [] },
    ...{ devices: [], path: { visits: 0 }, pages: [], uses: [], problems: [] },
    facts: { source: [] },
    ...numbers,
  }).map((x) => x.title)
const run = (more) => ({
  ...{ label: 'Search rotations', started: 100, stopped: 0, failed: 0 },
  whys: [{ label: 'Out of memory' }],
  ...more,
})

it('says nothing when nothing stands out', () => {
  expect(titles({ runs: [run({ failed: 2, stopped: 5 })] })).toEqual([])
})
it('tells the worst first', () => {
  expect(
    titles({
      runs: [run({ stopped: 28 }), run({ label: 'Team optimize', failed: 8 })],
      languages: [
        { name: 'en', visits: 300, isOnSite: true, inEnglish: 300 },
        { name: 'de', visits: 20, isOnSite: true, inEnglish: 11 },
        { name: 'pl', visits: 16, isOnSite: false },
      ],
      devices: [
        { name: 'phone', visits: 100, ran: 0.2, share: 0.2 },
        { name: 'desktop', visits: 400, ran: 0.5, share: 0.8 },
      ],
    })
  ).toEqual([
    '8.0% of the Team optimize runs fail',
    '28% of the Search rotations runs are stopped by hand',
    '55% of the German visits see the site in English',
    'On phones only 20% run something',
    'Polish is the commonest language the site lacks',
  ])
})
it('says nothing of what a few visits show', () => {
  expect(
    titles({
      runs: [run({ started: 5, failed: 4, stopped: 1 })],
      languages: [
        { name: 'de', visits: 3, isOnSite: true, inEnglish: 3 },
        { name: 'pl', visits: 2, isOnSite: false },
      ],
      path: { visits: 6, left: 1, data: 2, team: 1, run: 0 },
    })
  ).toEqual([])
})
it('names what nobody used, but no problem nobody had', () => {
  const uses = (names, visits = 0) => names.map((label) => ({ label, visits }))
  expect(
    titles({
      uses: [
        { group: 'Data', uses: [...uses(['Undo']), ...uses(['Import'], 9)] },
        { group: 'Google Drive sync: problems', uses: uses(['No space']) },
      ],
    })
  ).toEqual(['Nobody used 1 feature'])
})
it('says where newcomers are lost', () => {
  const [{ title, text }] = insightsOf({
    ...{ headline: { visits: 500, broke: 0 }, runs: [], languages: [] },
    ...{ devices: [], pages: [], uses: [], problems: [] },
    facts: { source: [] },
    path: { visits: 100, left: 10, data: 60, team: 50, run: 40 },
  })
  expect(title).toBe('40% of the newcomers run something in their first visit')
  expect(text).toBe('Most are lost before “added data”: 30 of 90')
})
