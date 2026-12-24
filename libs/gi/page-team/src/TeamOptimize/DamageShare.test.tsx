import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { TeamOptEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { InApp, standInForBrowser } from '../tests/openTeam'
import { DamageShare } from './DamageShare'

vi.mock('@genshin-optimizer/gi/char-cards', () => ({ splash: () => '' }))

beforeAll(standInForBrowser)
afterEach(cleanup)

it('names the Traveler as the player’s own is called', async () => {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  render(
    <InApp database={database}>
      <DamageShare
        members={['TravelerPyro', 'Odette']}
        evaluation={
          {
            members: { TravelerPyro: 1000, Odette: 3000 },
          } as Partial<TeamOptEvaluation> as TeamOptEvaluation
        }
        attacks={{}}
        teamData={undefined}
      />
    </InApp>
  )
  expect(screen.getByText('Lumine')).toBeDefined()
  await act(async () => {
    database.dbMeta.set({ gender: 'M' })
  })
  expect(screen.getByText('Aether')).toBeDefined()
  expect(screen.queryByText(/Traveler/)).toBeNull()
})
