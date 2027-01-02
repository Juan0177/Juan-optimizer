// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { gameFacts } from '../game.mjs'
import { guideOf, guidesPart, mostRead } from './guides.js'

const facts = gameFacts()
const ROOT = join(import.meta.dirname, '../../../..')
const figures = (more = {}) => ({
  ...{ visits: 10, newcomers: 6, visitors: 9, perDay: 9, pages: 2 },
  ...{ seconds: 80, left: 0.3, toApp: 0.1 },
  ...more,
})
const numbers = (more = {}) => ({
  headline: figures({ ran: 0.4 }),
  fromGuides: figures({ visits: 3, ran: 0.5 }),
  guides: {
    ...{ headline: figures(), days: [{ day: '2027-01-02', ...figures() }] },
    pages: [
      {
        ...{ name: 'hu-tao', views: 14, entries: 8, searched: 6 },
        ...{ left: 0.2, seconds: 70, toApp: 0.1 },
      },
      {
        ...{ name: 'teams/hu-tao-yelan-fischl-sucrose', views: 6 },
        ...{ entries: 2, searched: 2, left: 0, seconds: 50, toApp: 0 },
      },
    ],
    sources: [{ name: '', ...figures() }],
    countries: [{ name: 'IN', ...figures() }],
    languages: [{ name: 'en', ...figures() }],
    people: [{ name: 'New to the site', ...figures() }],
    devices: [{ name: 'Phone', ...figures() }],
    ...{ missing: [], calculated: 0 },
    ...more,
  },
})
const draw = (numbers, choices = {}) => {
  const root = document.createElement('div')
  const choose = vi.fn()
  root.append(
    ...[guidesPart(numbers, { days: '7', ...choices }, choose, facts)].flat()
  )
  return { root, choose }
}

describe('what a guide is called', () => {
  const called = (path) => guideOf(path, facts)
  it('goes by whom it is about', () => {
    expect(called('hu-tao')).toEqual({ name: 'Hu Tao', who: ['HuTao'] })
    expect(called('tsaritsa').who).toEqual(['Anastasya'])
    expect(called('genshin-weapons')).toEqual({ name: 'Weapons', who: [] })
  })
  it('is four names for every team there is', () => {
    const teams = ['abyss-pro.json', 'abyss-pro-beta.json'].flatMap(
      (file) =>
        JSON.parse(
          readFileSync(join(ROOT, 'apps/frontend/seo-numbers', file), 'utf8')
        ).teams
    )
    expect(teams.length).toBeGreaterThan(400)
    const addressOf = Object.fromEntries(
      Object.entries(facts.guides).map(([path, key]) => [
        facts.characters[key].name,
        path,
      ])
    )
    for (const { members } of teams) {
      const path = `teams/${members.map((x) => addressOf[x.character]).join('-')}`
      expect([path, called(path).who.length]).toEqual([path, members.length])
    }
  })
  it('is its address where nobody is known', () => {
    for (const path of ['teams/hu-tao-and-friends', 'something'])
      expect(called(path)).toEqual({ name: path, who: [] })
  })
})

it('lists the pages with their pictures, and what came of the visits', () => {
  const { root, choose } = draw(numbers())
  const rows = [...root.querySelectorAll('table')]
    .find((table) => table.textContent.includes('From a search'))
    .querySelectorAll('tbody tr')
  expect([...rows].map((row) => row.querySelectorAll('img').length)).toEqual([
    ...[1, 4],
  ])
  expect(rows[1].textContent).toContain('Hu Tao, Yelan, Fischl, Sucrose')
  expect(root.querySelectorAll('.tile')).toHaveLength(6)
  root.querySelectorAll('.tile')[4].click()
  expect(choose).toHaveBeenCalledWith({ chart: 'left' })
  expect(root.textContent).not.toContain('not there')
  expect(root.textContent).not.toContain('calculator')
})
it('shows the visits where another tab’s figure was chosen', () => {
  const pressed = (chart) =>
    draw(numbers(), { chart }).root.querySelector('[aria-pressed="true"]')
      .textContent
  expect(pressed('ran')).toContain('Visits')
  expect(pressed('toApp')).toContain('On to the app')
})
it('tells what was asked for in vain, and a calculator’s answers', () => {
  const missing = [
    { name: 'hutao', visits: 3 },
    { name: '', visits: 1 },
  ]
  const { root } = draw(numbers({ missing, calculated: 1 }))
  expect(root.textContent).toContain('/hutao')
  expect(root.textContent).toContain('The DPS calculator gave 1 answer.')
})
it('says so when there is nothing, or why it is not known', () => {
  const none = { guides: { headline: { visits: 0 } } }
  expect(draw(none).root.textContent).toMatch(/^No visits to the guides/)
  const failed = { guides: { error: 'Cloudflare: no' } }
  expect(draw(failed).root.textContent).toBe('Cloudflare: no')
})
it('has the most read ones for the overview', () => {
  const card = mostRead(numbers().guides, facts)
  expect(card.querySelectorAll('li')).toHaveLength(2)
  expect(card.querySelectorAll('img')).toHaveLength(5)
})
