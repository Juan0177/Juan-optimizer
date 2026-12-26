// @vitest-environment jsdom
/** The Team page's switches: set for every member's Optimize tab, and nowhere else */
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import { memberPage } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { act, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import {
  replayTeam,
  withMemoryLocalStorage,
} from '../TeamOptimize/tests/replayTeam'
import { click, control, dialog, panel, text } from './onPage'
import { openTeam, standInForBrowser } from './openTeam'
import { testTeam } from './testTeam'

vi.mock('../featureFlags', () => ({ kqmTheorycraftingEnabled: true }))
withMemoryLocalStorage()
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)
const errors: string[] = []
beforeEach(() => {
  vi.stubGlobal('Worker', undefined)
  errors.length = 0
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    const said = args.map(String).join(' ')
    // (jsdom knows no container queries)
    if (!said.includes('Could not parse CSS stylesheet')) errors.push(said)
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  expect(errors).toEqual([])
})

const slow = { timeout: 30_000 }
const FIELD = /inside the ability's field/
const FIELD_REF = {
  owner: 'Bennett' as const,
  path: ['Bennett', 'activeInArea'],
}
const card = (key: string) => document.querySelector(`[data-member="${key}"]`)!
const isOn = (name: RegExp, within?: Element) =>
  control(name, within)!.getAttribute('aria-checked') === 'true'

/** Sucrose after Bennett, most of her hits inside his field */
function played() {
  const team = replayTeam(
    ['Bennett', 'Sucrose'],
    'Bennett Q E N1 -> Sucrose E N4'
  )
  const { database, teamId } = team
  for (const [location, key] of [
    ['Bennett', 'SkywardBlade'],
    ['Sucrose', 'SacrificialFragments'],
  ] as const)
    database.weapons.new({
      key,
      level: 90,
      ascension: 6,
      refinement: 1,
      location,
      lock: false,
    })
  team.apply()
  // (Automatic ER would play the rotation again while a page is open: its DPS is then another)
  team.setTeamOpt((teamOpt) => {
    teamOpt.energySource = 'manual'
  })
  return {
    ...team,
    byHand: () => database.teams.get(teamId)!.buffsByHand,
    dps: () => {
      const { teamOpt } = database.teams.get(teamId)!
      return (
        evaluateTeamRotation(database, teamId, 'F', {
          arts: {},
          attacks: teamOpt!.attacks,
        })!.total / teamOpt!.rotationTime!
      )
    },
    stateFor: (key: CharacterKey, byHand?: []) =>
      memberPage(database, teamId, key, byHand)!.stateOf(FIELD_REF).value,
  }
}

it('count for every member’s Optimize tab, and not for the team’s DPS', async () => {
  const team = played()
  const { database, teamId } = team
  const saved = () => {
    const { teamOpt } = database.teams.get(teamId)!
    return JSON.stringify([teamOpt, database.teamChars.entries])
  }
  const dps = `Team DPS${Math.round(team.dps()).toLocaleString('en-US')}`
  const page = await openTeam(team)
  await waitFor(() => expect(text()).toContain(dps), slow)
  const before = saved()
  expect(isOn(FIELD, card('Bennett'))).toBe(true)
  // (what it gives is under it)
  expect(text(card('Bennett'))).toMatch(/Fantastic Voyage.*ATK\d/)

  click(FIELD, card('Bennett'))
  await waitFor(
    () => expect(Object.keys(team.byHand() ?? {})).toHaveLength(2),
    slow
  )
  await waitFor(() => expect(isOn(FIELD, card('Bennett'))).toBe(false), slow)
  await waitFor(
    () => expect(text(card('Bennett'))).not.toMatch(/Fantastic Voyage.*ATK\d/),
    slow
  )
  for (const key of ['Bennett', 'Sucrose'] as const) {
    expect(team.stateFor(key)).toBe('')
    // (its other tabs, and all else)
    expect(team.stateFor(key, [])).toBe('activeInArea')
  }
  expect(saved()).toBe(before)
  await act(() => new Promise((done) => setTimeout(done, 400)))
  expect(text()).toContain(dps)
  page.unmount()

  await openTeam(team, 'Sucrose/optimize')
  click('Edit', panel('Team buffs'))
  await waitFor(() => expect(control(FIELD, dialog())).toBeTruthy(), slow)
  expect((control(FIELD, dialog()) as HTMLInputElement).checked).toBe(false)
})

it('go back all at once, and Undo sets them again', async () => {
  const team = played()
  await openTeam(team)
  expect(control(/set by hand/)).toBeUndefined()
  click(FIELD, card('Bennett'))
  await waitFor(() => expect(control('Reset 1 set by hand')).toBeTruthy(), slow)
  const set = team.byHand()
  click('Reset 1 set by hand')
  expect(team.byHand()).toBeUndefined()
  await waitFor(() => expect(isOn(FIELD, card('Bennett'))).toBe(true), slow)
  click('Undo')
  expect(team.byHand()).toEqual(set)
  // (back to what the rotation has: nothing is by hand any more)
  await waitFor(() => expect(isOn(FIELD, card('Bennett'))).toBe(false), slow)
  click(FIELD, card('Bennett'))
  await waitFor(() => expect(team.byHand()).toBeUndefined(), slow)
})

it('say who has a buff that is not on for everyone', async () => {
  const team = played()
  team.database.teams.set(team.teamId, {
    buffsByHand: { Sucrose: [{ ...FIELD_REF, value: '' }] },
  })
  await openTeam(team)
  const note = 'Only for Bennett'
  expect(isOn(FIELD, card('Bennett'))).toBe(true)
  expect(text(card('Bennett'))).toContain(note)
  // (one click sets it for all of them)
  click(FIELD, card('Bennett'))
  await waitFor(() => expect(team.stateFor('Bennett')).toBe(''), slow)
  await waitFor(() => expect(text(card('Bennett'))).not.toContain(note), slow)
  expect(team.stateFor('Sucrose')).toBe('')
})

it('set the team’s own: a resonance on for everyone', async () => {
  const { database, teamId } = testTeam([
    { key: 'KamisatoAyaka' },
    { key: 'Rosaria' },
    { key: 'Kaeya' },
    { key: 'Venti' },
  ])
  await openTeam({ database, teamId })
  const shatter = /Frozen or affected by Cryo/i
  const resonance = () => panel('Team Resonance')
  expect(text(resonance())).toContain('Shattering Ice')
  const was = isOn(shatter, resonance())
  click(shatter, resonance())
  await waitFor(() => expect(isOn(shatter, resonance())).toBe(!was), slow)
  await waitFor(
    () =>
      expect(
        Object.keys(database.teams.get(teamId)!.buffsByHand ?? {})
      ).toHaveLength(4),
    slow
  )
})

it('have a menu for a buff with several states', async () => {
  const { database, teamId } = testTeam([
    { key: 'HuTao' },
    { key: 'Sucrose', constellation: 6 },
  ])
  await openTeam({ database, teamId })
  const absorbed = /Elemental Absorption/
  click(absorbed, card('Sucrose'))
  const hydro = await waitFor(() => {
    const found = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ].find((el) => text(el) === 'Hydro')
    expect(found).toBeTruthy()
    return found!
  }, slow)
  act(() => hydro.click())
  await waitFor(
    () => expect(text(card('Sucrose'))).toMatch(/Hydro DMG Bonus\s*20/),
    slow
  )
  expect(Object.keys(database.teams.get(teamId)!.buffsByHand!)).toEqual(
    expect.arrayContaining(['HuTao', 'Sucrose'])
  )
})

it('are behind a word on what they count for, with the way to Team optimize', async () => {
  const { database, teamId } = testTeam([{ key: 'HuTao' }, { key: 'Bennett' }])
  await openTeam({ database, teamId })
  expect(text()).toContain('only count on a character’s Optimize tab')
  expect(control('Open Team optimize')!.getAttribute('href')).toBe(
    `/teams/${teamId}/optimize`
  )
})

it('and the members change places with the first by “To field”', async () => {
  const { database, teamId } = testTeam([
    { key: 'HuTao' },
    { key: 'Bennett' },
    { key: 'Xingqiu' },
  ])
  await openTeam({ database, teamId })
  const order = () =>
    [...document.querySelectorAll<HTMLElement>('[data-member]')].map(
      (el) => el.dataset['member']
    )
  expect(text(card('HuTao'))).toContain('On-field character')
  click('To field', card('Xingqiu'))
  await waitFor(
    () => expect(order()).toEqual(['Xingqiu', 'Bennett', 'HuTao']),
    slow
  )
  expect(text(card('Xingqiu'))).toContain('On-field character')
  expect(control('To field', card('HuTao'))).toBeTruthy()
})
