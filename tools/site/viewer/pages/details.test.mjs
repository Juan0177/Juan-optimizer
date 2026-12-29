// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { reportOf, reportText, spaced } from './details.js'

const GAME = {
  characters: {
    Furina: { name: 'Furina', rarity: 5, element: 'hydro' },
    HuTao: { name: 'Hu Tao', rarity: 5, element: 'pyro' },
  },
  weapons: { StaffOfHoma: { name: 'Staff of Homa', rarity: 5 } },
  sets: {},
  releases: [
    ['2.0.1', '2026-12-28'],
    ['2.0.0', '2026-12-28'],
    ['1.133.0', '2026-12-27'],
  ],
}
const ITEM = {
  ...{ key: 'fb:t:abcd1234', id: 'abcd1234', kind: 'bug', status: 'new' },
  ...{ at: '2026-12-28T10:00:00.000Z', message: 'It is wrong' },
  ...{ page: '/teams/t1/optimize', pageName: 'Team optimize' },
  ...{ site: 'example.com', version: '1.133.0' },
  ...{ browser: 'Firefox 162', system: 'Windows' },
}
/** The text of a tab of a message's details */
function tabOf(details, name) {
  const root = document.createElement('div')
  root.append(...reportOf(ITEM, details, GAME))
  const tab = [...root.querySelectorAll('.part-tabs button')].find((x) =>
    x.textContent.startsWith(name)
  )
  tab.click()
  return root.querySelector('.part').textContent
}
const settings = (kqm) =>
  tabOf({ team: { members: [], teamOpt: { kqm } } }, 'Settings')

describe('settings, in the words of the site', () => {
  it('of the locked weapons, one key each in older versions', () => {
    expect(settings({ lockedWeapons: { HuTao: 'StaffOfHoma' } })).toContain(
      'Hu Tao Staff of Homa'
    )
    expect(
      settings({
        lockedWeapons: {
          HuTao: [{ key: 'StaffOfHoma', refinement: 5 }, { key: 'Unknown' }],
        },
      })
    ).toContain('Hu Tao Staff of Homa R5, Unknown')
  })
  it('of the artifact standards of every version', () => {
    expect(settings({ rolls: 30 })).toContain('Artifact standardGreat')
    expect(settings({ rolls: 33 })).toContain('Custom, 33 rolls')
    expect(settings({ standard: 'kqms' })).toContain('KQM Standards')
    expect(
      settings({ memberStandards: { HuTao: 'top', Furina: { subs: {} } } })
    ).toContain('Hu Tao Top, Furina Custom')
  })
})

it('still shows the rest when a part has a shape it does not know', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const details = {
    errors: [{ at: '2026-12-28T09:59:30.000Z', stack: { of: 'another kind' } }],
    team: { members: [], teamOpt: { kqm: { lockedWeapons: { HuTao: null } } } },
    steps: [{ at: '2026-12-28T09:59:30.000Z', step: 'page /teams' }],
  }
  expect(tabOf(details, 'Settings')).toContain('could not be shown')
  expect(tabOf(details, 'Steps')).toContain('−0:30Opened /teams')
  expect(tabOf(details, 'All data')).toContain('another kind')
})
it('says so when a message came without details', () => {
  const root = document.createElement('div')
  root.append(...reportOf(ITEM, null, GAME))
  expect(root.textContent).toContain('It came without page details')
  expect(root.textContent).toContain('2 releases ago')
})
it('puts back the spaces between the parts of a page', () => {
  expect(spaced('Teams97')).toBe('Teams 97')
  expect(spaced('FaruzanLv.90C6')).toBe('Faruzan Lv.90 C6')
  expect(spaced('Optimize all')).toBe('Optimize all')
})
it('copies a message as text', () => {
  expect(
    reportText({ ...ITEM, about: { members: ['HuTao', 'Nobody'] } }, GAME)
  ).toMatch(
    /^Feedback abcd1234 \(bug\), .*\nTeam optimize, example\.com v1\.133\.0, Firefox 162 on Windows\nTeam: Hu Tao, Nobody\n\nIt is wrong$/
  )
})
