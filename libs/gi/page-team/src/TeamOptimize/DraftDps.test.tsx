/** The draft's DPS in the rotation window, beside the tab's own */
import type { WrittenRotation } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DraftDps } from './DraftDps'
import type { DraftPlayArgs, RotationDps } from './draftPlay'
import { kqmDraftDps, teamDraftDps } from './draftPlay'
import type { TabDps } from './useDraftDps'

vi.mock('./draftPlay', () => ({ kqmDraftDps: vi.fn(), teamDraftDps: vi.fn() }))
vi.mock('./MemberAvatar', () => ({ MemberAvatar: () => null }))
vi.mock('./useWrittenPace', () => ({ useWrittenPace: () => undefined }))
vi.mock('@genshin-optimizer/gi/db-ui', () => ({ useTeam: () => undefined }))
vi.mock('react-i18next', async () => ({
  ...(await vi.importActual<object>('react-i18next')),
  useTranslation: () => ({
    t: (_: string, text: string | { defaultValue: string }) =>
      typeof text === 'string' ? text : text?.defaultValue,
  }),
}))
vi.mock('./RotationSearchRows', () => ({ RotationView: () => null }))

const keys: CharacterKey[] = ['HuTao', 'Bennett']
const play = {
  teamId: 'team',
  members: [],
  names: keys.map((characterKey) => ({ characterKey, name: characterKey })),
} as unknown as DraftPlayArgs
const dps = (HuTao: number, Bennett: number, seconds: number): RotationDps => ({
  evaluation: { total: HuTao + Bennett, members: { HuTao, Bennett } },
  seconds,
})
/** 100,000 DPS: 90,000 and 10,000 */
const tab: TabDps = dps(1_800_000, 200_000, 20)
const result = () => ({ sim: {} }) as WrittenRotation

/** The plays asked for, answered by the test */
let answers: ((of: RotationDps | undefined) => void)[]
const answer = (of: RotationDps | undefined) =>
  act(async () => answers.at(-1)!(of))
beforeEach(() => {
  answers = []
  for (const work of [teamDraftDps, kqmDraftDps])
    vi.mocked(work)
      .mockReset()
      .mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
})
afterEach(cleanup)

const view = (props: Partial<Parameters<typeof DraftDps>[0]>) => (
  <DraftDps
    play={play}
    result={undefined}
    isKqm={false}
    isChanged
    isPending={false}
    length={25}
    savedText="HuTao E"
    tab={tab}
    {...props}
  />
)
const figure = () => screen.queryByTestId('draft-dps')?.textContent
const busy = () => !!document.querySelector('[aria-busy]')
// (also behind its own window)
const comparison = () =>
  screen.queryByRole('button', { name: /vs saved/, hidden: true })

it('shows the tab’s own number while nothing is changed, and compares nothing', () => {
  render(view({ isChanged: false, result: result() }))
  expect(figure()).toBe('100,000DPS')
  expect(busy()).toBe(false)
  expect(comparison()).toBeNull()
  expect(teamDraftDps).not.toHaveBeenCalled()
})

it('shows the draft’s once it is worked out, and what is different by member', async () => {
  const first = result()
  const { rerender } = render(view({ result: first }))
  expect(figure()).toBe('100,000DPS')
  expect(busy()).toBe(true)
  expect(comparison()).toBeNull()
  await answer(dps(2_500_000, 125_000, 25))
  expect(figure()).toBe('105,000DPS')
  expect(busy()).toBe(false)
  expect(comparison()!.textContent).toContain('+5.0%')
  fireEvent.click(comparison()!)
  const table = screen.getByRole('table')
  expect(
    within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => [...row.children].map((cell) => cell.textContent))
  ).toEqual([
    ['Team DPS', '100,000', '105,000', '+5.0%'],
    ['HuTao', '90,000', '100,000', '+11%'],
    ['Bennett', '10,000', '5,000', '−50%'],
    ['Rotation length', '20.0 s', '25.0 s', '+5.0 s'],
  ])
  // (typing on: the last number stays, dimmed, until the next is there)
  rerender(view({ result: first, isPending: true }))
  expect(figure()).toBe('105,000DPS')
  expect(busy()).toBe(true)
  rerender(view({ result: result() }))
  expect(busy()).toBe(true)
  await answer(dps(1_800_000, 200_000, 20))
  expect(figure()).toBe('100,000DPS')
  expect(comparison()!.textContent).toContain('±0%')
  // (put back as it was)
  rerender(view({ result: first, isChanged: false }))
  expect(comparison()).toBeNull()
})

it('has nothing to compare with before the tab has a rotation', async () => {
  render(view({ tab: undefined, result: result() }))
  expect(figure()).toBeUndefined()
  await answer(dps(1_000_000, 0, 20))
  expect(figure()).toBe('50,000DPS')
  expect(comparison()).toBeNull()
})

it('falls back to the tab’s number when the draft can’t be worked out', async () => {
  render(view({ result: result() }))
  await answer(undefined)
  expect(figure()).toBe('100,000DPS')
  expect(comparison()).toBeNull()
})

it('goes by the KQM result shown, and shows nothing without one', async () => {
  const kqmRun = {} as TabDps['kqmRun']
  const { rerender } = render(
    view({ isKqm: true, tab: undefined, result: result() })
  )
  expect(figure()).toBeUndefined()
  expect(kqmDraftDps).not.toHaveBeenCalled()
  rerender(view({ isKqm: true, tab: { ...tab, kqmRun }, result: result() }))
  await answer(dps(1_900_000, 200_000, 20))
  expect(figure()).toBe('105,000DPS')
  expect(comparison()!.textContent).toContain('+5.0%')
  expect(teamDraftDps).not.toHaveBeenCalled()
})
