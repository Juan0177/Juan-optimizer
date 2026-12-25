// @vitest-environment jsdom
/** A character's Talents page: everything it says is there without a click */
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { withMemoryLocalStorage } from '../TeamOptimize/tests/replayTeam'
import { control, panel, text } from './onPage'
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
const times = (of: Element, words: RegExp) => text(of).match(words)?.length ?? 0

describe('the Talents page', () => {
  it('shows every text in full, those of constellations not unlocked too', async () => {
    await openTeam(team(), 'Sucrose/talent')
    const constellations = panel('Constellations')
    expect(text(constellations)).toContain('One hit may be counted every 0.1s')
    expect(text(constellations)).toContain('gain a 20% Elemental DMG Bonus')
    expect(document.querySelectorAll('section [aria-expanded]')).toHaveLength(0)
    expect(control('Full text')).toBeUndefined()
  })

  it('has the figures of a Skill and a Burst before their text, and an attack’s after its own', async () => {
    await openTeam(team(), 'Sucrose/talent')
    const order = (name: string, ...parts: string[]) => {
      const says = text(card(name))
      return parts.map((part) => says.indexOf(part))
    }
    const skill = order(
      'Astable Anemohypostasis Creation - 6308',
      'Skill DMG',
      'Creates a small Wind Spirit'
    )
    const burst = order(
      'Forbidden Creation - Isomer 75 / Type II',
      'Energy Cost',
      'Sucrose hurls'
    )
    const normal = order(
      'Wind Spirit Creation',
      'Performs up to 4',
      '1-Hit DMG',
      'Consumes a certain amount',
      'Charged Attack DMG'
    )
    for (const places of [skill, burst, normal]) {
      expect(places).not.toContain(-1)
      expect(places).toEqual([...places].sort((a, b) => a - b))
    }
  })

  it('lists what a passive gives once', async () => {
    await openTeam(team(), 'Sucrose/talent')
    expect(times(card('Mollis Favonius'), /Elemental Mastery\s*\d/g)).toBe(1)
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
