// @vitest-environment jsdom
/** The rotation search beside "Write rotation" and in the rotation window, and what that window has */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { cleanup, fireEvent, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import {
  rotationIdOf,
  storageKey,
  writeStored,
} from '../TeamOptimize/rotationStore'
import {
  replayTeam,
  withMemoryLocalStorage,
} from '../TeamOptimize/tests/replayTeam'
import { click, control, dialog, text } from './onPage'
import { openTeam, standInForBrowser } from './openTeam'

vi.mock('../featureFlags', () => ({ kqmTheorycraftingEnabled: true }))
withMemoryLocalStorage()
// (whole pages: slow on a busy machine)
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)
afterEach(cleanup)

const MEMBERS: CharacterKey[] = ['Columbina', 'Linnea', 'Zibai', 'Illuga']
const ROTATION =
  'Linnea E -> Columbina E Q -> Illuga Q E -> Zibai E N1 Q N4 E N4 E N4 E'
const SEARCH = 'Search rotations'
const TILE = 'Find the best rotation'

const open = async (tab: string, kqmRotation?: string) => {
  const team = replayTeam(MEMBERS, ROTATION)
  if (kqmRotation)
    writeStored(
      team.database,
      storageKey(rotationIdOf(team.teamId, true)),
      kqmRotation
    )
  team.database.weapons.ensureEquipments()
  team.apply(tab === 'kqm')
  await openTeam(team, tab)
}
const windows = () => document.querySelectorAll('[role="dialog"]').length
const isSearch = () =>
  dialog()?.querySelector('[role="dialog"]')?.getAttribute('aria-label') ===
  SEARCH
const closeSearch = async () => {
  click('Close', dialog())
  await waitFor(() => expect(isSearch()).toBe(false))
}
const written = () =>
  dialog().querySelector<HTMLTextAreaElement>(
    'textarea[aria-label="Rotation"]'
  )!

it.each([
  'optimize',
  'kqm',
])('searches rotations from the tab “%s” and from its rotation window', async (tab) => {
  await open(tab)
  expect(control('KQM Theorycrafting')?.textContent).toMatch(
    /^KQM( Theorycrafting)?$/
  )
  click(SEARCH)
  await waitFor(() => expect(isSearch()).toBe(true))
  await closeSearch()

  expect(control('Burst scenarios')).toBeTruthy()
  click('Write rotation')
  await waitFor(() => expect(written().value).toBe(ROTATION))
  expect(control('Burst scenarios', dialog())).toBeUndefined()
  expect(control(/export to gcsim/i, dialog())).toBeUndefined()
  // (beside the window's title, which stays in view, not in what scrolls)
  const header = document.getElementById('rotation-writer-title')!
    .parentElement!.parentElement!
  expect(header.contains(control(SEARCH, dialog())!)).toBe(true)
  expect(header.contains(written())).toBe(false)
  click(SEARCH, dialog())
  await waitFor(() => expect(isSearch()).toBe(true))
  expect(windows()).toBe(2)
  await closeSearch()
  expect(written().value).toBe(ROTATION)
})

it('starts a rotation from gcsim, or from the other tab’s while nothing is written', async () => {
  const other = 'Columbina E Q -> Zibai E N4'
  await open('optimize', other)
  const ways = () =>
    [...dialog().querySelectorAll('[role="group"][aria-label="Start from"] *')]
      .filter((way) => way.matches('.MuiButtonBase-root'))
      .map((way) => way.textContent)
  click('Write rotation')
  await waitFor(() => expect(written().value).toBe(ROTATION))
  expect(ways()).toEqual(['Import from gcsim'])

  fireEvent.change(written(), { target: { value: '' } })
  await waitFor(() =>
    expect(ways()).toEqual([
      'Import from gcsim',
      'Copy from KQM Theorycrafting',
    ])
  )
  click('Copy from KQM Theorycrafting', dialog())
  await waitFor(() => expect(written().value).toBe(other))
  expect(ways()).toEqual(['Import from gcsim'])
})

it('offers the search in the rotation window while nothing is written', async () => {
  await open('optimize')
  click('Write rotation')
  await waitFor(() => expect(written().value).toBe(ROTATION))
  // (a rotation on its first play: its timeline is on its way)
  expect(text(dialog())).toContain('Playing the rotation')
  expect(control(TILE, dialog())).toBeUndefined()

  fireEvent.change(written(), { target: { value: '' } })
  await waitFor(() => expect(control(TILE, dialog())).toBeTruthy())
  click(TILE, dialog())
  await waitFor(() => expect(isSearch()).toBe(true))
  expect(windows()).toBe(2)
})
