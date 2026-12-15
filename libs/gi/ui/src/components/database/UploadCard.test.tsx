// @vitest-environment jsdom

import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { theme } from '@genshin-optimizer/gi/theme'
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
            title: 'Database Upload',
            replaceDatabase: 'Update Database',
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
              detectDups: 'Detect Updates/Dupes',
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
  const view = render(<Harness />)
  return { ...view, onReplace, getLatestDb: () => latestDb }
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
      screen.getByRole('button', { name: 'Detect Updates/Dupes' })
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
      const updateBtn = screen.getByRole('button', { name: 'Update Database' })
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
      const updateBtn = screen.getByRole('button', { name: 'Update Database' })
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

  it('ignores drops without files without throwing', () => {
    renderUploadCard()
    const card = screen.getByText('Database Upload').closest('div')!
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

    const updateBtn = screen.getByRole('button', { name: 'Update Database' })
    await waitFor(() =>
      expect((updateBtn as HTMLButtonElement).disabled).toBe(false)
    )

    fireEvent.click(updateBtn)
    await waitFor(() => expect(onReplace).toHaveBeenCalledTimes(1))
    expect(getLatestDb().chars.get('Albedo')?.level).toBe(90)
    expect(getLatestDb().dbMeta.get().name).toBe('Big Pasted DB')
  })
})
