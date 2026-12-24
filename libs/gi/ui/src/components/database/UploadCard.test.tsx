// @vitest-environment jsdom

import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import type { IWeapon } from '@genshin-optimizer/gi/good'
import { theme } from '@genshin-optimizer/gi/theme'
import { randomizeArtifact } from '@genshin-optimizer/gi/util'
import { ThemeProvider } from '@mui/material'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import i18n from 'i18next'
import { useState } from 'react'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UploadCard } from './UploadCard'

// juanlab: l'import da Enka/Akasha e il box di gc-web non servono qui: si prova solo il caricamento
vi.mock('../../juanlab/EnkaUidImport', () => ({ EnkaUidImport: () => null }))
vi.mock('../../juanlab/GcwebLink', () => ({ GcwebSettingsBox: () => null }))

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    ns: ['settings'],
    defaultNS: 'settings',
    resources: {
      en: {
        settings: {
          uploadCard: {
            title: 'Database upload',
            replaceDatabase: 'Update database',
            hint: 'Load your JSON file here...',
            hintPaste: '...or paste your data below.',
            dbSource: 'Data source:',
            pastedData: 'Pasted JSON',
            error: {
              jsonParse: 'Unable to parse JSON file.',
              unknown: 'Unknown file format.',
              goInvalid: 'Invalid backup file format.',
              fileRead: 'Unable to read the selected file.',
            },
            buttons: {
              open: 'Open',
              clear: 'Clear',
              detectDups: 'Detect updates/dupes',
              delWepArtiNotInImport: 'Delete weapons/artifacts not in import',
              delCharNotInImport: 'Delete characters not in import',
            },
            tooltip: {
              detectdup: 'detect',
              ignoreDup: 'ignore',
              delWepArtiNotInImport: 'del',
              keepWepArtiNotInImport: 'keep',
              delCharNotInImport: 'delChar',
              keepCharNotInImport: 'keepChar',
            },
          },
          count: {
            chars: 'Characters:',
            arts: 'Artifacts:',
            weapons: 'Weapons:',
            teams: 'Teams:',
            loadouts: 'Loadouts:',
            builds: 'Builds:',
            buildTcs: 'TC Builds:',
            new: 'New:',
            unchanged: 'Unchanged:',
            upgraded: 'Upgraded:',
            removed: 'Removed:',
            notInImport: 'Not in Import:',
            dbTotal: 'Merged Total:',
            invalid: 'Invalid:',
          },
        },
      },
    },
  })
}

function renderUploadCard(initialDb?: ArtCharDatabase, onReplace = vi.fn()) {
  const db0 = initialDb ?? new ArtCharDatabase(1, new SandboxStorage())
  const dbs = [
    db0,
    new ArtCharDatabase(2, new SandboxStorage()),
    new ArtCharDatabase(3, new SandboxStorage()),
    new ArtCharDatabase(4, new SandboxStorage()),
  ]
  let latestDb = db0
  function Harness() {
    const [databases, setDatabases] = useState(dbs)
    const setDatabase = (idx: number, next: ArtCharDatabase) => {
      const copy = [...databases]
      copy[idx] = next
      latestDb = next
      setDatabases(copy)
    }
    return (
      <ThemeProvider theme={theme}>
        <I18nextProvider i18n={i18n}>
          <DatabaseContext.Provider
            value={{
              databases,
              database: databases[0],
              setDatabase,
            }}
          >
            <UploadCard index={0} onReplace={onReplace} />
          </DatabaseContext.Provider>
        </I18nextProvider>
      </ThemeProvider>
    )
  }
  function TeamsPage() {
    const { state } = useLocation()
    return (
      <p>Teams import: {state?.openImportModal ? state.teamData : 'closed'}</p>
    )
  }
  const view = render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<Harness />} />
        <Route path="/teams" element={<TeamsPage />} />
      </Routes>
    </MemoryRouter>
  )
  return { ...view, onReplace, getLatestDb: () => latestDb, dbs }
}

describe('UploadCard', () => {
  afterEach(() => {
    cleanup()
  })

  it('handles null, invalid JSON, unknown formats, and unsupported dbVersion without crashing', async () => {
    renderUploadCard()
    const textarea = screen.getByRole('textbox')

    fireEvent.change(textarea, { target: { value: 'null' } })
    await waitFor(() =>
      expect(screen.getByText('Unable to parse JSON file.')).toBeTruthy()
    )

    fireEvent.change(textarea, { target: { value: '{not json' } })
    await waitFor(() =>
      expect(screen.getByText('Unable to parse JSON file.')).toBeTruthy()
    )

    fireEvent.change(textarea, { target: { value: '{"format":"OTHER"}' } })
    await waitFor(() =>
      expect(screen.getByText('Unknown file format.')).toBeTruthy()
    )

    fireEvent.change(textarea, {
      target: { value: '{"format":"GOOD","version":3,"dbVersion":999}' },
    })
    await waitFor(() =>
      expect(
        screen.getByText('Database version 999 is not supported')
      ).toBeTruthy()
    )
    // Toggling an import option must keep rejecting the unsupported dbVersion.
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Detect updates/dupes' })
    )
    await waitFor(() =>
      expect(
        screen.getByText('Database version 999 is not supported')
      ).toBeTruthy()
    )
  })

  it('shows a parse error and Clear button for a 0-byte uploaded file', async () => {
    const { container } = renderUploadCard()
    const input = container.querySelector('input[type="file"]')!
    const emptyFile = new File([''], 'empty.json', { type: 'application/json' })
    fireEvent.change(input, { target: { files: [emptyFile] } })

    await waitFor(() =>
      expect(screen.getByText('Unable to parse JSON file.')).toBeTruthy()
    )
    const clearBtn = screen.getByRole('button', { name: 'Clear' })
    fireEvent.click(clearBtn)
    await waitFor(() =>
      expect(screen.queryByText('Unable to parse JSON file.')).toBeNull()
    )
    expect(screen.getByRole('textbox')).toBeTruthy()
  })

  it('still commits replacement if backup copy fails, and surfaces takeStorageFrom errors', async () => {
    const goodPayload = JSON.stringify({
      format: 'GOOD',
      version: 3,
      dbVersion: 26,
      source: 'Genshin Optimizer',
      dbMeta: { name: 'Committed DB' },
    })

    // Case 1: backup copy fails -> DB replacement still commits and closes.
    const backupSpy = vi
      .spyOn(ArtCharDatabase.prototype, 'toExtraLocalDBAsync')
      .mockRejectedValueOnce(new Error('Backup quota exceeded'))
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const { onReplace, getLatestDb } = renderUploadCard()
      fireEvent.change(screen.getByRole('textbox'), {
        target: { value: goodPayload },
      })
      const updateBtn = screen.getByRole('button', { name: 'Update database' })
      await waitFor(() =>
        expect((updateBtn as HTMLButtonElement).disabled).toBe(false)
      )
      fireEvent.click(updateBtn)
      await waitFor(() => expect(onReplace).toHaveBeenCalledTimes(1))
      expect(getLatestDb().dbMeta.get().name).toBe('Committed DB')
    } finally {
      backupSpy.mockRestore()
      errSpy.mockRestore()
    }

    cleanup()

    // Case 2: takeStorageFrom throws -> error alert is shown and DB is not replaced.
    const takeSpy = vi
      .spyOn(ArtCharDatabase.prototype, 'takeStorageFrom')
      .mockImplementationOnce(() => {
        throw new Error('Storage full')
      })
    const errSpy2 = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const { onReplace, getLatestDb } = renderUploadCard()
      fireEvent.change(screen.getByRole('textbox'), {
        target: { value: goodPayload },
      })
      const updateBtn = screen.getByRole('button', { name: 'Update database' })
      await waitFor(() =>
        expect((updateBtn as HTMLButtonElement).disabled).toBe(false)
      )
      fireEvent.click(updateBtn)
      await waitFor(() => expect(screen.getByText('Storage full')).toBeTruthy())
      expect(onReplace).not.toHaveBeenCalled()
      expect(getLatestDb().dbMeta.get().name).toBe('Database 1')
    } finally {
      takeSpy.mockRestore()
      errSpy2.mockRestore()
    }
  })

  it('names a team file and opens it in Teams → Import team, leaving the database alone', async () => {
    const exporter = new ArtCharDatabase(1, new SandboxStorage())
    exporter.chars.getWithInitWeapon('RaidenShogun')
    const teamId = exporter.teams.new({
      name: 'Raiden team',
      loadoutData: [
        { teamCharId: exporter.teamChars.new('RaidenShogun') },
      ] as LoadoutDatum[],
    })
    const teamFile = JSON.stringify(
      exporter.teams.export(teamId, [
        {
          convertEquipped: true,
          convertbuilds: [],
          convertTcBuilds: [],
          exportCustomMultiTarget: [],
        },
      ])
    )
    const { onReplace, dbs } = renderUploadCard()
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: teamFile },
    })
    await waitFor(() =>
      expect(
        screen.getByText(
          'This is a team’s file, not a database backup. Import it in Teams → Import team.'
        )
      ).toBeTruthy()
    )
    expect(screen.queryByText('Unknown file format.')).toBeNull()
    expect(
      (
        screen.getByRole('button', {
          name: 'Update database',
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)

    fireEvent.click(screen.getByRole('link', { name: 'Open in Import team' }))
    expect(screen.getByText(`Teams import: ${teamFile}`)).toBeTruthy()
    expect(onReplace).not.toHaveBeenCalled()
    expect(dbs[0].teams.keys).toHaveLength(0)
  })

  it('ignores drops without files without throwing', () => {
    renderUploadCard()
    const card = screen.getByText('Database upload').closest('div')!
    expect(() =>
      fireEvent.drop(card, { dataTransfer: { files: [] } })
    ).not.toThrow()
  })

  it('intercepts large pastes (> 64 KB) without putting them in the textarea and imports cleanly', async () => {
    const { onReplace, getLatestDb } = renderUploadCard()
    const textarea = screen.getByRole('textbox')
    const bigGood = JSON.stringify({
      format: 'GOOD',
      version: 3,
      dbVersion: 26,
      source: 'Genshin Optimizer',
      characters: [
        {
          key: 'Albedo',
          level: 90,
          constellation: 0,
          ascension: 6,
          talent: { auto: 9, skill: 9, burst: 9 },
        },
      ],
      dbMeta: { name: 'Big Pasted DB', description: 'x'.repeat(70_000) },
    })
    expect(bigGood.length).toBeGreaterThan(64 * 1024)

    fireEvent.paste(textarea, {
      clipboardData: { getData: () => bigGood },
    })

    // Large paste hides the raw textarea and displays a compact summary header instead.
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
    expect(screen.getByText(/Pasted JSON/)).toBeTruthy()

    const updateBtn = screen.getByRole('button', { name: 'Update database' })
    await waitFor(() =>
      expect((updateBtn as HTMLButtonElement).disabled).toBe(false)
    )

    fireEvent.click(updateBtn)
    await waitFor(() => expect(onReplace).toHaveBeenCalledTimes(1))
    expect(getLatestDb().chars.get('Albedo')?.level).toBe(90)
    expect(getLatestDb().dbMeta.get().name).toBe('Big Pasted DB')
  })

  const favonius = (): IWeapon => ({
    key: 'FavoniusSword',
    level: 90,
    ascension: 6,
    refinement: 5,
    location: '',
    lock: false,
  })
  function inventory(weapons: number, artifacts: number) {
    const db = new ArtCharDatabase(1, new SandboxStorage())
    for (let i = 0; i < weapons; i++) db.weapons.new(favonius())
    for (let i = 0; i < artifacts; i++) db.arts.new(randomizeArtifact())
    return db
  }
  const scannerFile = (weapons: number) =>
    JSON.stringify({
      format: 'GOOD',
      version: 2,
      source: 'Irminsul',
      weapons: Array.from({ length: weapons }, favonius),
      artifacts: [],
    })

  it('keeps missing gear by default for a file with 6 of 555 weapons and no artifacts, with the counts at the action', async () => {
    const { onReplace, getLatestDb } = renderUploadCard(inventory(555, 30))
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: scannerFile(6) },
    })

    await waitFor(
      () =>
        expect(
          screen.getByText(
            'Weapons not in this file: 549 of your 555 (the file has 6).'
          )
        ).toBeTruthy(),
      { timeout: 10_000 }
    )
    const del = screen.getByRole('checkbox', {
      name: 'Delete weapons/artifacts not in import',
    }) as HTMLInputElement
    expect(del.checked).toBe(false)
    expect(
      screen.getByText(
        'This file has no artifacts, so your artifacts (30) are kept.'
      )
    ).toBeTruthy()
    const keep = screen.getByRole('button', { name: 'Update database' })
    await waitFor(() =>
      expect((keep as HTMLButtonElement).disabled).toBe(false)
    )

    fireEvent.click(del)
    const remove = await screen.findByRole(
      'button',
      { name: 'Update and remove 549 weapons' },
      { timeout: 10_000 }
    )
    expect(del.checked).toBe(true)
    await waitFor(() =>
      expect((remove as HTMLButtonElement).disabled).toBe(false)
    )
    fireEvent.click(remove)
    await waitFor(() => expect(onReplace).toHaveBeenCalledTimes(1))
    expect(getLatestDb().weapons.values).toHaveLength(6)
    expect(getLatestDb().arts.values).toHaveLength(30)
  })

  it('still deletes by default for a full export missing a few items, and names the count on the button', async () => {
    renderUploadCard(inventory(20, 0))
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: scannerFile(17) },
    })

    const remove = await screen.findByRole(
      'button',
      { name: 'Update and remove 3 weapons' },
      { timeout: 10_000 }
    )
    await waitFor(() =>
      expect((remove as HTMLButtonElement).disabled).toBe(false)
    )
    const del = screen.getByRole('checkbox', {
      name: 'Delete weapons/artifacts not in import',
    }) as HTMLInputElement
    expect(del.checked).toBe(true)
    expect(screen.queryByText(/not in this file/)).toBeNull()
  })
})
