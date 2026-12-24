// @vitest-environment jsdom
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { TeamOptEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { act, cleanup, render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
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

// juanlab: i numeri seguono la lingua del sito (separatore delle migliaia)
// 63,592 DPS and 31,796 DPS over a 20 s rotation
const evaluation: TeamOptEvaluation = {
  total: 1_907_760,
  members: { Bennett: 1_271_840, Xiangling: 635_920 },
  attacks: {},
  unmet: {},
}
/** The share in a site of that language (its texts are the defaults) */
const renderShare = (language: string) => {
  const i18n = i18next.createInstance()
  void i18n.use(initReactI18next).init({
    lng: language,
    fallbackLng: language,
    resources: {},
    initImmediate: false,
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  })
  return render(
    <InApp database={new ArtCharDatabase(1, new SandboxStorage())}>
      <I18nextProvider i18n={i18n}>
        <DamageShare
          members={['Bennett', 'Xiangling']}
          evaluation={evaluation}
          attacks={{}}
          teamData={undefined}
          rotationTime={20}
        />
      </I18nextProvider>
    </InApp>
  )
}

describe('DamageShare', () => {
  it('writes the damage as English does', () => {
    renderShare('en')
    expect(screen.getByText('95,388')).toBeTruthy()
    expect(screen.getByText('63,592')).toBeTruthy()
    expect(screen.getByLabelText('Damage share')).toBeTruthy()
  })

  it('keeps aria-label off the ring’s parts (the svg names them all)', () => {
    const { container } = renderShare('en')
    const svg = container.querySelector('svg[role="img"]')
    expect(svg?.getAttribute('aria-label')).toBeTruthy()
    const parts = svg?.querySelectorAll('path, circle') ?? []
    expect(parts.length).toBeGreaterThan(0)
    for (const part of parts)
      expect(part.hasAttribute('aria-label')).toBe(false)
  })

  it('writes the damage as the site’s language does', () => {
    renderShare('it')
    expect(screen.getByText('95.388')).toBeTruthy()
    expect(screen.getByText('63.592')).toBeTruthy()
  })
})
