// @vitest-environment jsdom
/** A variant or its original renamed in the variants panel */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import {
  act,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { KqmVersions } from '../TeamOptimize/KqmVersionList'
import { withMemoryLocalStorage } from '../TeamOptimize/tests/replayTeam'
import { kqmSetupKey, kqmSummaryFresh } from '../TeamOptimize/useKqmRun'
import { InApp, standInForBrowser } from './openTeam'

configure({ asyncUtilTimeout: 20_000 })
withMemoryLocalStorage()
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

const AUTO = 'Hu Tao | Yelan'

async function panel() {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const add = (name: string, keys: CharacterKey[], versionOf?: string) =>
    database.teams.new({
      name,
      versionOf,
      loadoutData: keys.map((key) => ({
        teamCharId: database.teamChars.new(key),
      })) as LoadoutDatum[],
    })
  const root = add('Vape', ['HuTao', 'Xingqiu'])
  const variant = add(AUTO, ['HuTao', 'Yelan'], root)
  for (const [i, id] of [root, variant].entries())
    database.teamKqmResults.setSummary(id, {
      savedAt: 1,
      total: 1_000_000 * (2 - i),
      rotationTime: 20,
      members: ['HuTao', i ? 'Yelan' : 'Xingqiu'],
      memberTotals: {},
      gear: {},
      settings: '',
      rotation: '',
      setupKey: kqmSetupKey(database, id),
    })
  const left = vi.fn()
  await act(async () => {
    render(
      <InApp database={database}>
        <MemoryRouter>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: stands in for the dialog */}
          <div onKeyDown={left}>
            <KqmVersions teamId={root} />
          </div>
        </MemoryRouter>
      </InApp>
    )
  })
  const more = (row: number) =>
    screen.getAllByRole('button', { name: 'More' })[row]
  const field = () => screen.queryByLabelText<HTMLInputElement>('Team name')
  const rename = async (row: number, typed: string, key = 'Enter') => {
    await act(async () => fireEvent.click(more(row)))
    await act(async () =>
      fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }))
    )
    await waitFor(() => expect(field()).toBeTruthy())
    // (the menu closing took the focus back)
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(document.activeElement).toBe(field())
    expect(field()!.closest('button, [role="button"]')).toBeNull()
    await act(async () => {
      fireEvent.change(field()!, { target: { value: typed } })
    })
    await act(async () => {
      fireEvent.keyDown(field()!, { key })
    })
    expect(field()).toBeNull()
    expect(document.activeElement).toBe(more(row))
  }
  const name = (id: string) => database.teams.get(id)!.name
  return { database, root, variant, rename, name, left }
}

it('renames a variant and the original without a run', async () => {
  const { database, root, variant, rename, name } = await panel()
  expect(kqmSummaryFresh(database, variant)).toBe(true)
  await rename(1, 'With Yelan')
  expect(name(variant)).toBe('With Yelan')
  expect(screen.getByText('With Yelan')).toBeTruthy()
  await rename(0, 'Hu Tao Vape')
  expect(name(root)).toBe('Hu Tao Vape')
  expect(kqmSummaryFresh(database, root)).toBe(true)
  expect(kqmSummaryFresh(database, variant)).toBe(true)
  expect(screen.queryByRole('button', { name: 'Run' })).toBeNull()
})

it('gives a variant left without a name its members’, and keeps the original’s', async () => {
  const { root, variant, rename, name } = await panel()
  await rename(1, 'With Yelan')
  await rename(1, ' ')
  expect(name(variant)).toMatch(/Tao.*Yelan/)
  await rename(0, '')
  expect(name(root)).toBe('Vape')
})

it('leaves the name, and the panel open, on Escape', async () => {
  const { variant, rename, name, left } = await panel()
  await rename(1, 'Other', 'Escape')
  expect(name(variant)).toBe(AUTO)
  expect(left).not.toHaveBeenCalled()
})
