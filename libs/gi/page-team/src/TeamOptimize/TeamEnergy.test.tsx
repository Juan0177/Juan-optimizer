// @vitest-environment jsdom
import { previewFavoniusCrit } from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterEach, expect, it, vi } from 'vitest'
import { savedPlayedRotationKey, setWrittenRotation } from './rotationStore'
import { useTeamEnergy } from './TeamEnergy'
import { replayTeam } from './tests/replayTeam'
import { useTeamOpt } from './useTeamOpt'

vi.mock('@genshin-optimizer/engine/optimizers/team', async (original) => ({
  ...(await original<
    typeof import('@genshin-optimizer/engine/optimizers/team')
  >()),
  previewFavoniusCrit: vi.fn(),
}))

afterEach(cleanup)

const keys: CharacterKey[] = ['Columbina', 'Linnea', 'Zibai', 'Illuga']
const rotations = [
  'Linnea E -> Columbina E Q -> Illuga Q E -> Zibai E N1 Q N4 E N4',
  'Linnea E -> Columbina E -> Illuga E -> Zibai E N1 Q N4 E N4',
]

it('is up to date only once the written rotation’s ER is saved, the Favonius CRIT chances included', async () => {
  const i18n = createInstance()
  await i18n.init({
    lng: 'en',
    resources: {
      en: { charNames_gen: Object.fromEntries(keys.map((k) => [k, k])) },
    },
  })
  const { members, teamId, database, apply } = replayTeam(keys, rotations[0])
  const steps: ((chances: Record<string, number>) => void)[] = []
  vi.mocked(previewFavoniusCrit).mockImplementation(
    () => new Promise((resolve) => steps.push(resolve))
  )
  const saved = () => database.teams.get(teamId)?.teamOpt
  apply()
  const open = () =>
    renderHook(() => useTeamEnergy(teamId, members, ...useTeamOpt(teamId)), {
      wrapper: ({ children }) => (
        <DatabaseContext.Provider
          value={{ database, databases: [database], setDatabase: vi.fn() }}
        >
          <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
        </DatabaseContext.Provider>
      ),
    })
  const { result, unmount } = open()
  for (const text of rotations) {
    act(() => {
      setWrittenRotation(database, teamId, { text, opener: '', timing: '{}' })
    })
    const asked = steps.length
    expect(result.current.updating).toBe(true)
    await waitFor(() => expect(steps.length).toBeGreaterThan(asked), {
      timeout: 20_000,
    })
    expect(result.current.fromRotation).toBe(true)
    expect(result.current.updating).toBe(true)
    await act(async () => steps.at(-1)!({ Columbina: 0.5 }))
    await waitFor(() => expect(result.current.updating).toBe(false))
    expect(saved()).toMatchObject({
      energySource: 'calculator',
      energyRotation: savedPlayedRotationKey(database, teamId),
      energyCalculator: { favoniusCrit: { Columbina: 0.5 } },
    })
  }
  unmount()

  // (the same rotation, saved when it was measured otherwise: right again once opened)
  const right = saved()!.energyCalculator!
  database.teams.set(teamId, (team) => {
    team.teamOpt!.energyCalculator!.rotationTime = right.rotationTime + 11.5
  })
  const asked = steps.length
  open()
  await waitFor(() => expect(steps.length).toBeGreaterThan(asked), {
    timeout: 20_000,
  })
  await act(async () => steps.at(-1)!({ Columbina: 0.5 }))
  await waitFor(() => expect(saved()!.energyCalculator).toEqual(right))
}, 60_000)
