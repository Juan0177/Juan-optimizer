// @vitest-environment jsdom
/** The variants' share window: which teams are on the picture, in what order, and what it says of them */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { VersionsPictureDialog } from '@genshin-optimizer/gi/ui'
import { act, configure, fireEvent, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import {
  kqmRotationId,
  setWrittenRotation,
} from '../TeamOptimize/rotationStore'
import { withMemoryLocalStorage } from '../TeamOptimize/tests/replayTeam'
import { kqmSetupKey } from '../TeamOptimize/useKqmRun'
import { VersionsShare } from '../TeamOptimize/VersionsShare'
import { rowOf } from '../TeamOptimize/versionRows'
import { InApp, standInForBrowser } from './openTeam'

vi.mock('@genshin-optimizer/gi/ui', async (original) => ({
  ...(await original<typeof import('@genshin-optimizer/gi/ui')>()),
  VersionsPictureDialog: vi.fn(({ children }: { children?: ReactNode }) => (
    <div role="dialog">{children}</div>
  )),
}))

configure({ asyncUtilTimeout: 20_000 })
withMemoryLocalStorage()
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)
beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

const ROTATION = 'Hu Tao E N1C -> Xingqiu E Q -> Hu Tao'

/** An original and a variant for each further DPS (none: it has not run) */
async function shareWindow(...dps: (number | undefined)[]) {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const root = { id: '' }
  const ids = dps.map((value, i) => {
    const id = database.teams.new({
      name: `Team ${i}`,
      ...(i && { versionOf: root.id, versionCons: { HuTao: i } }),
      loadoutData: (['HuTao', 'Xingqiu'] as CharacterKey[]).map((key) => ({
        teamCharId: database.teamChars.new(key),
      })) as LoadoutDatum[],
    })
    if (!i) root.id = id
    setWrittenRotation(database, kqmRotationId(id), {
      text: ROTATION,
      opener: i === 1 ? 'Hu Tao E N1C -> Xingqiu E' : '',
    })
    if (value)
      database.teamKqmResults.setSummary(id, {
        savedAt: 1,
        total: value * 20,
        rotationTime: 20,
        members: ['HuTao', 'Xingqiu'],
        memberTotals: { HuTao: value * 15, Xingqiu: value * 5 },
        gear: {},
        settings: '',
        rotation: '',
        setupKey: kqmSetupKey(database, id),
      })
    return id
  })
  const view = render(
    <InApp database={database}>
      <MemoryRouter>
        <VersionsShare
          rows={ids.map((id) => rowOf(database, id, 'Team 0'))}
          rootId={root.id}
        />
      </MemoryRouter>
    </InApp>
  )
  const button = (name: string | RegExp) => view.getByRole('button', { name })
  const press = (el: HTMLElement) => act(async () => fireEvent.click(el))
  return {
    ...view,
    button,
    press,
    open: () => press(button('Share')),
    pick: (name: string) => press(view.getByRole('radio', { name })),
    tick: (name: string) => view.getByRole('checkbox', { name }),
    data: () => vi.mocked(VersionsPictureDialog).mock.lastCall![0].data,
    /** The teams on the picture, by DPS */
    teams: () =>
      vi
        .mocked(VersionsPictureDialog)
        .mock.lastCall![0].data.teams.map((team) => team.value),
  }
}

it('needs two teams that have run', async () => {
  const { button } = await shareWindow(1000, undefined)
  expect(button('Share').hasAttribute('disabled')).toBe(true)
})

it('has them best first, the best few on one press, and never none', async () => {
  const { open, teams, data, pick, press, tick, getByText } = await shareWindow(
    1000,
    1500,
    900,
    undefined,
    1200,
    1100
  )
  await open()
  expect(teams()).toEqual([1500, 1200, 1100, 1000, 900])
  expect(data().ranked).toBe(true)
  getByText('Teams: 5 of 5')
  getByText('1 not run yet is left out')
  await pick('Best 4')
  expect(teams()).toEqual([1500, 1200, 1100, 1000])
  getByText('Teams: 4 of 5')
  for (const name of ['Team 1', 'Team 4', 'Team 5'])
    await press(tick(`${name} on the picture`))
  expect(teams()).toEqual([1000])
  expect(tick('Team 0 on the picture').hasAttribute('disabled')).toBe(true)
  await pick('All')
  expect(teams()).toHaveLength(5)
})

it('keeps the order arranged by hand, unnumbered', async () => {
  const { open, teams, data, pick, press, getAllByRole } = await shareWindow(
    1000,
    1500,
    900
  )
  await open()
  await pick('Your order')
  expect(teams()).toEqual([1500, 1000, 900])
  expect(data().ranked).toBe(false)
  await press(getAllByRole('button', { name: 'Move down' })[0])
  expect(teams()).toEqual([1000, 1500, 900])
  await press(getAllByRole('button', { name: 'Move up' })[2])
  expect(teams()).toEqual([1000, 900, 1500])
  await pick('By DPS')
  expect(teams()).toEqual([1500, 1000, 900])
})

it('says of each its members, shares and rotation without the swap back, under its first one where that is another', async () => {
  const { open, data } = await shareWindow(1000, 1500)
  await open()
  const [best, original] = data().teams
  expect(best).toMatchObject({ dps: '1,500', seconds: '20.0 s' })
  expect(best.members.map((m) => [m.constellation, m.share])).toEqual([
    [1, 0.75],
    [6, 0.25],
  ])
  const said = ({ rotations }: typeof best) =>
    rotations.map(({ label, turns }) => [label, ...turns.map((r) => r.text)])
  const rotation = ['Rotation', 'Hu Tao E N1C', 'Xingqiu E Q']
  expect(said(best)).toEqual([
    ['First rotation', 'Hu Tao E N1C', 'Xingqiu E'],
    rotation,
  ])
  expect(said(original)).toEqual([rotation])
})
