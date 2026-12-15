// @vitest-environment jsdom

import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { theme } from '@genshin-optimizer/gi/theme'
import { ThemeProvider } from '@mui/material'
import { act, cleanup, render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, describe, expect, it } from 'vitest'
import settings from '../../../../localization/assets/locales/en/settings.json'
import { DatabaseCard } from './DatabaseCard'

const i18n = i18next.createInstance()
void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  ns: ['settings'],
  defaultNS: 'settings',
  resources: { en: { settings } },
  initImmediate: false,
})

function renderCard(database: ArtCharDatabase) {
  const databases = [
    database,
    new ArtCharDatabase(2, new SandboxStorage()),
    new ArtCharDatabase(3, new SandboxStorage()),
    new ArtCharDatabase(4, new SandboxStorage()),
  ]
  return render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <DatabaseContext.Provider
          value={{ databases, database, setDatabase: () => {} }}
        >
          <DatabaseCard />
        </DatabaseContext.Provider>
      </I18nextProvider>
    </ThemeProvider>
  )
}
const teamsLine = () =>
  screen.getAllByText('Teams:')[0].closest('p')?.textContent?.trim()

afterEach(cleanup)

describe('DatabaseCard team count', () => {
  it('counts the teams the Teams tab lists and the hidden versions apart', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const original = database.teams.new({ name: 'Original' })
    database.teams.new({ name: 'Version', versionOf: original })
    database.teams.new({
      name: 'Pinned',
      versionOf: original,
      showInTeams: true,
    })
    database.teams.new({ name: 'Other' })
    renderCard(database)
    expect(teamsLine()).toBe('Teams: 3 + 1 version')
  })

  it('shows no versions part when none are hidden, and follows a version pinned to Teams', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const original = database.teams.new({ name: 'Original' })
    const version = database.teams.new({ name: 'Version', versionOf: original })
    renderCard(database)
    expect(teamsLine()).toBe('Teams: 1 + 1 version')
    act(() => {
      database.teams.set(version, { showInTeams: true })
    })
    expect(teamsLine()).toBe('Teams: 2')
  })
})
