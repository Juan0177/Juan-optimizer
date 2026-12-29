// @vitest-environment jsdom
/** What the variants panel's buttons set going: runs, searches, and nothing where there is nothing to run */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  defaultTeamOptKqm,
  initTeamOpt,
  initTeamOptAttack,
} from '@genshin-optimizer/gi/db'
import {
  act,
  configure,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { KqmVersions } from '../TeamOptimize/KqmVersionList'
import type { VersionWork } from '../TeamOptimize/kqmVersionQueue'
import {
  dropVersionJobs,
  queueVersionJobs,
  useVersionWork,
} from '../TeamOptimize/kqmVersionQueue'
import {
  kqmRotationId,
  setWrittenRotation,
} from '../TeamOptimize/rotationStore'
import { withMemoryLocalStorage } from '../TeamOptimize/tests/replayTeam'
import { kqmSetupKey } from '../TeamOptimize/useKqmRun'
import { InApp, standInForBrowser } from './openTeam'

vi.mock('../TeamOptimize/kqmVersionQueue', async (original) => ({
  ...(await original<typeof import('../TeamOptimize/kqmVersionQueue')>()),
  queueVersionJobs: vi.fn(),
  dropVersionJobs: vi.fn(),
  useVersionWork: vi.fn(),
}))

configure({ asyncUtilTimeout: 20_000 })
withMemoryLocalStorage()
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)

const doing = (...jobs: VersionWork['jobs']) =>
  vi
    .mocked(useVersionWork)
    .mockReturnValue({ jobs, done: [], triesToCome: 0, isStopping: false })
beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  doing()
})

const ROTATION = 'Hu Tao E N1C -> Xingqiu E Q'

/** An original that has run, and a variant of it with or without a rotation */
async function panel(variantRotation: string) {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const add = (name: string, rotation: string, versionOf?: string) => {
    const id = database.teams.new({
      name,
      versionOf,
      ...(versionOf && { versionCons: { HuTao: 1 } }),
      loadoutData: (['HuTao', 'Xingqiu'] as CharacterKey[]).map((key) => ({
        teamCharId: database.teamChars.new(key),
      })) as LoadoutDatum[],
    })
    if (rotation)
      setWrittenRotation(database, kqmRotationId(id), {
        text: rotation,
        opener: '',
      })
    return id
  }
  const root = add('Vape', ROTATION)
  const variant = add('With C1', variantRotation, root)
  database.teamKqmResults.setSummary(root, {
    savedAt: 1,
    total: 1_000_000,
    rotationTime: 20,
    members: ['HuTao', 'Xingqiu'],
    memberTotals: {},
    gear: {},
    settings: '',
    rotation: '',
    setupKey: kqmSetupKey(database, root),
  })
  const read = vi.spyOn(database.teamKqmResults, 'getRun')
  let container!: HTMLElement
  await act(async () => {
    ;({ container } = render(
      <InApp database={database}>
        <MemoryRouter>
          <KqmVersions teamId={root} />
        </MemoryRouter>
      </InApp>
    ))
  })
  const row = (id: string) =>
    within(container.querySelector<HTMLElement>(`[data-key="${id}"]`)!)
  return {
    database,
    root,
    variant,
    read,
    row,
    press: (button: HTMLElement) => act(async () => fireEvent.click(button)),
    write: async (text: string) => {
      await act(async () =>
        fireEvent.click(
          row(variant).getByRole('button', { name: 'Edit its rotation' })
        )
      )
      await act(async () =>
        fireEvent.change(row(variant).getByLabelText('Rotation'), {
          target: { value: text },
        })
      )
    },
  }
}
const queued = () => vi.mocked(queueVersionJobs).mock.calls.map((c) => c[1])

it('looks for the rotation of a team that has none, and runs the others', async () => {
  const { root, variant, row, press } = await panel('')
  expect(row(variant).getByText(/^No rotation yet/)).toBeTruthy()
  expect(row(root).queryByRole('button', { name: 'Run' })).toBeNull()
  await press(screen.getByRole('button', { name: 'Run 1' }))
  expect(queued()).toEqual([[{ id: variant, search: { seconds: 60 } }]])
  await press(row(variant).getByRole('button', { name: 'Find rotation' }))
  await press(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Find rotation',
    })
  )
  expect(queued()[1]).toMatchObject([{ id: variant, search: { seconds: 60 } }])
})

it('runs a rotation written by hand as it is, also for a team that had none', async () => {
  const { database, variant, row, press, write } = await panel('')
  await write(ROTATION)
  await press(row(variant).getByRole('button', { name: 'Save and run' }))
  expect(database.teams.get(variant)?.rotationDocuments?.kqm?.Text).toBe(
    ROTATION
  )
  expect(dropVersionJobs).toHaveBeenCalledWith([variant])
  expect(queued()).toEqual([[{ id: variant }]])
})

it('does not save a rotation taken out', async () => {
  const { variant, row, write } = await panel(ROTATION)
  const save = () =>
    row(variant).getByRole<HTMLButtonElement>('button', {
      name: 'Save and run',
    })
  await write('Hu Tao E')
  expect(save().disabled).toBe(false)
  await act(async () =>
    fireEvent.change(row(variant).getByLabelText('Rotation'), {
      target: { value: ' ' },
    })
  )
  expect(save().disabled).toBe(true)
})

it('runs attacks entered by hand as they are, with no rotation written', async () => {
  const { database, variant, row, press } = await panel('')
  await act(async () => {
    database.teams.set(variant, (team) => {
      const teamOpt = team.teamOpt ?? initTeamOpt()
      team.teamOpt = {
        ...teamOpt,
        kqm: {
          ...(teamOpt.kqm ?? defaultTeamOptKqm),
          attacks: { HuTao: [initTeamOptAttack(['burst', 'dmg'], 1)] },
        },
      }
    })
  })
  await press(row(variant).getByRole('button', { name: 'Run' }))
  expect(queued()).toEqual([[{ id: variant }]])
})

it('lists teams without reading their results, which take megabytes each', async () => {
  const { root, read, row } = await panel(ROTATION)
  expect(row(root).getByText('50,000')).toBeTruthy()
  expect(read).not.toHaveBeenCalledWith(root)
})
