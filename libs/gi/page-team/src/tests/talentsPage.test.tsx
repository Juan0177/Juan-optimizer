// @vitest-environment jsdom
/** A character's Talents page: everything it says is there without a click */
import { waitFor } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { withMemoryLocalStorage } from '../TeamOptimize/tests/replayTeam'
import { click, control, panel, text } from './onPage'
import { openTeam, standInForBrowser } from './openTeam'
import { testTeam } from './testTeam'

vi.mock('../featureFlags', () => ({ kqmTheorycraftingEnabled: true }))
withMemoryLocalStorage()
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)

const team = (constellation = 0) =>
  testTeam([
    {
      key: 'Sucrose',
      weapon: 'SacrificialFragments',
      set: 'ViridescentVenerer',
      constellation,
    },
    { key: 'HuTao', weapon: 'StaffOfHoma', set: 'CrimsonWitchOfFlames' },
    { key: 'Xingqiu', constellation: 6 },
  ])
const card = (name: string) =>
  [...document.querySelectorAll('h3')]
    .find((el) => el.textContent === name)!
    .closest('section')!

const names = (of: Element) =>
  [...of.querySelectorAll('h4')].map((el) => el.textContent)

describe('the Talents page', () => {
  it('shows every text in full, those of constellations not unlocked too', async () => {
    await openTeam(team(), 'Sucrose/talent')
    const constellations = panel('Constellations')
    expect(text(constellations)).toContain('One hit may be counted every 0.1s')
    expect(text(constellations)).toContain('gain a 20% Elemental DMG Bonus')
    expect(document.querySelectorAll('section [aria-expanded]')).toHaveLength(0)
    expect(control('Full text')).toBeUndefined()
  })

  it('has the text of a talent before its figures', async () => {
    await openTeam(team(6), 'Sucrose/talent')
    const inOrder = (of: Element, ...parts: string[]) => {
      const places = parts.map((part) => text(of).indexOf(part))
      expect(places).not.toContain(-1)
      expect(places).toEqual([...places].sort((a, b) => a - b))
    }
    inOrder(
      card('Astable Anemohypostasis Creation - 6308'),
      'Creates a small Wind Spirit',
      'Skill DMG'
    )
    inOrder(
      card('Forbidden Creation - Isomer 75 / Type II'),
      'Sucrose hurls',
      'Energy Cost',
      'Chaotic Entropy'
    )
    inOrder(
      card('Wind Spirit Creation'),
      'Performs up to 4',
      '1-Hit DMG',
      'Consumes a certain amount',
      'Charged Attack DMG'
    )
  })

  it('has every passive in one card, each figure listed once', async () => {
    await openTeam(team(), 'Sucrose/talent')
    const passives = panel('Passives')
    expect(names(passives)).toEqual([
      'Catalyst Conversion',
      'Mollis Favonius',
      "Witch's Eve Rite: Sevenfold Transmutation",
      'Astable Invention',
    ])
    expect(text(passives)).toMatch(/A1Catalyst.*A4Mollis/)
    expect(text(passives)).toContain(
      'Unlocks after completing the prerequisite quests'
    )
    const a4 = text(passives).split(/Mollis Favonius|Witch's Eve/)[1]
    expect(a4.match(/Elemental Mastery\s*\d/g)).toHaveLength(1)
  })

  it('keeps an alternate sprint, which is no passive, in a card of its own', async () => {
    await openTeam(testTeam([{ key: 'Mona' }]), 'Mona/talent')
    expect(text(panel('Alternate Sprint'))).toContain('Illusory Torrent')
    expect(names(panel('Passives'))).not.toContain('Illusory Torrent')
  })

  it('dims the ascension passives not unlocked yet', async () => {
    const early = team()
    early.database.chars.set('Sucrose', { ascension: 1, level: 40 })
    await openTeam(early, 'Sucrose/talent')
    expect(panel('Passives').querySelectorAll('svg title')).toHaveLength(1)
  })

  it('sets a constellation by a click on its heading', async () => {
    const t = team(2)
    await openTeam(t, 'Sucrose/talent')
    const level = () => t.database.chars.get('Sucrose')!.constellation
    const heading = (name: RegExp) => control(name, panel('Constellations'))!
    expect(heading(/Beth: Unbound Form/).getAttribute('aria-pressed')).toBe(
      'true'
    )
    click(/Alchemania/, panel('Constellations'))
    expect(level()).toBe(4)
    await waitFor(() =>
      expect(heading(/Alchemania/).getAttribute('aria-pressed')).toBe('true')
    )
    expect(text(panel('Constellations'))).toContain('C4 of 6')
    // (again: it stays)
    click(/Alchemania/, panel('Constellations'))
    expect(level()).toBe(4)
    click(/Clustered Vacuum Field/, panel('Constellations'))
    expect(level()).toBe(1)
    // (a passive is unlocked by ascension: nothing to click)
    expect(control(/Mollis Favonius/, panel('Passives'))).toBeUndefined()
  })

  it('has no hit type or reaction to pick, which the Overview tab has', async () => {
    const talents = await openTeam(team(), 'Sucrose/talent')
    expect(control('CRIT Hit DMG')).toBeUndefined()
    expect(control('No reactions')).toBeUndefined()
    talents.unmount()
    await openTeam(team(), 'Sucrose')
    expect(control('CRIT Hit DMG')).toBeTruthy()
  })
})
