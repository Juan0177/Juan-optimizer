// @vitest-environment jsdom

import { i18n } from '@genshin-optimizer/gi/i18n'
import { theme } from '@genshin-optimizer/gi/theme'
import { ThemeProvider } from '@mui/material'
import { cleanup, render, screen } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { TeamLinks } from './TeamCard'

vi.mock('@genshin-optimizer/gi/i18n', async () => ({
  i18n: (await import('i18next')).createInstance(),
  Translate: () => null,
}))
vi.mock('@genshin-optimizer/gi/char-cards', () => ({ splash: () => '' }))
vi.mock('../../util/featureFlags', () => ({
  kqmTheorycraftingEnabled: true,
}))

beforeAll(async () => {
  await i18n.init({ lng: 'en', resources: { en: {} } })
})
afterEach(cleanup)

const links = () =>
  screen
    .getAllByRole('link')
    .map((link) => [link.textContent, link.getAttribute('href')])

function renderLinks(props: Omit<Parameters<typeof TeamLinks>[0], 'teamId'>) {
  render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <TeamLinks teamId="team_7" {...props} />
        </MemoryRouter>
      </I18nextProvider>
    </ThemeProvider>
  )
}

it('leads to Team optimize and to KQM, each with its last DPS', () => {
  renderLinks({ dps: { teamOpt: 688260, kqm: undefined } })
  expect(links()).toEqual([
    ['Team optimize688K DPS', '/teams/team_7/optimize'],
    ['KQM', '/teams/team_7/kqm'],
  ])
})

it('keeps to short names on a line with little room', () => {
  renderLinks({ dps: { teamOpt: undefined, kqm: undefined }, short: true })
  expect(links().map(([text]) => text)).toEqual(['Optimize', 'KQM'])
})
