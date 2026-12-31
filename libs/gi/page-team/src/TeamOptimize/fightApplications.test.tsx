/** The written rotation as a page's fight plays it (`useRotationApplications`) */
import type {
  TeamDataOverrides,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import { simulateWrittenAsync } from '@genshin-optimizer/engine/team'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useRotationApplications } from './fightHooks'

vi.mock('@genshin-optimizer/engine/team', async (orig) => ({
  ...(await orig<object>()),
  simulateWrittenAsync: vi.fn(async () => undefined),
}))
const database = {
  teams: { get: () => ({}) },
  teamChars: { get: () => undefined },
}
vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDatabase: () => database,
  useDBMeta: () => ({ gender: 'F' }),
}))
const settings = { opener: '', timing: {}, frameData: {} }
vi.mock('./rotationStore', () => ({
  rotationIdOf: (id: string) => id,
  useAppliedRotation: () => 'HuTao E',
  useRotationSettings: () => settings,
}))
const names = {}
const simTeam: unknown[] = []
vi.mock('./rotationReplay', () => ({
  useMemberNames: () => names,
  useSimTeam: () => simTeam,
}))

const play = vi.mocked(simulateWrittenAsync)
afterEach(() => {
  cleanup()
  play.mockClear()
})

it('KQM Theorycrafting’s rotation is played with the stats and switches of its builds, again when they change', async () => {
  const members = [
    { characterKey: 'HuTao', teamCharId: 'a' },
  ] as unknown as TeamOptMember[]
  const builds: TeamDataOverrides = { bonusStats: {} }
  const { rerender } = renderHook(
    ({ overrides }: { overrides: TeamDataOverrides | undefined }) =>
      useRotationApplications(
        'team',
        members,
        true,
        {} as TeamOptKqm,
        {},
        overrides
      ),
    { initialProps: { overrides: builds } }
  )
  await waitFor(() => expect(play).toHaveBeenCalledTimes(1))
  expect(play.mock.calls[0][0].calculation).toBe(builds)
  expect(play.mock.calls[0][0].buildConditionals).toBe(builds)

  rerender({ overrides: builds })
  const others: TeamDataOverrides = { bonusStats: {} }
  rerender({ overrides: others })
  await waitFor(() => expect(play).toHaveBeenCalledTimes(2))
  expect(play.mock.calls[1][0].calculation).toBe(others)
})
