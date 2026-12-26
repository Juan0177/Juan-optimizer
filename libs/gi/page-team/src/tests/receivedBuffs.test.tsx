// @vitest-environment jsdom
/** What the team gives each member, under its gear on the Team page */
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import { act, fireEvent, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { withMemoryLocalStorage } from '../TeamOptimize/tests/replayTeam'
import { control, text } from './onPage'
import { openTeam, standInForBrowser } from './openTeam'
import type { TestMember } from './testTeam'
import { testTeam } from './testTeam'

withMemoryLocalStorage()
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

const party: TestMember[] = [
  { key: 'Arlecchino' },
  { key: 'Bennett', set: 'NoblesseOblige' },
  { key: 'Mona' },
  { key: 'Sucrose', set: 'ViridescentVenerer' },
]
const head = (key: string) =>
  control(
    /^Received team buffs/,
    document.querySelector(`[data-member="${key}"]`)!
  )
const received = (key: string) => text(head(key)!.closest('section')!)
const settled = { timeout: 20_000 }

it('tells what a member gets from its team once opened, and follows the gear', async () => {
  const { database, teamId } = testTeam(party)
  await openTeam({ database, teamId })
  await waitFor(() => {
    for (const { key } of party) expect(received(key)).toMatch(/buffs\d+$/)
  }, settled)
  for (const { key } of party) fireEvent.click(head(key)!)
  // (Pyro Resonance's 25% and Noblesse Oblige's 20%)
  expect(received('Arlecchino')).toContain('ATK+45%')
  // (the rotation its pages go by swirls Hydro)
  expect(received('Mona')).toContain('Hydro RES−40%')
  const [used, unused] = received('Arlecchino').split('None of its hits use')
  expect(used).not.toContain('Hydro')
  expect(unused).toContain('Hydro')

  act(() => {
    for (const art of database.arts.values)
      if (art.location === charKeyToLocCharKey('Bennett'))
        database.arts.set(art.id, { location: '' })
  })
  await waitFor(
    () => expect(received('Arlecchino')).toContain('ATK+25%'),
    settled
  )
})

it('is not there for a member alone', async () => {
  const { database, teamId } = testTeam([{ key: 'Arlecchino' }])
  await openTeam({ database, teamId })
  await act(() => new Promise((resolve) => setTimeout(resolve, 1500)))
  expect(document.querySelector('[data-member="Arlecchino"]')).not.toBeNull()
  expect(head('Arlecchino')).toBeUndefined()
})
