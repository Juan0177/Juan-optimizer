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
  within,
} from '@testing-library/react'
import i18n from 'i18next'
import { StrictMode, useState } from 'react'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UploadCard } from './UploadCard'

// juanlab: l'import da Enka/Akasha e il box di gc-web non servono qui: si prova solo il caricamento
vi.mock('../../juanlab/EnkaUidImport', () => ({ EnkaUidImport: () => null }))
vi.mock('../../juanlab/GcwebLink', () => ({ GcwebSettingsBox: () => null }))

void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  ns: ['settings'],
  defaultNS: 'settings',
  resources: {
    en: {
      // (what the lists name)
      weaponNames_gen: {},
      artifactNames_gen: {},
      artifact: {},
      charNames_gen: {},
      keymap: {},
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
          updated: 'Updated:',
          removed: 'Removed:',
          notInImport: 'Not in Import:',
          dbTotal: 'Merged Total:',
          invalid: 'Invalid:',
        },
      },
    },
  },
})

/** (jsdom's files have no `text`) */
const fileOf = (text: string) =>
  Object.assign(new File([text], 'data.json', { type: 'application/json' }), {
    text: async () => text,
  })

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
  // (as on a development server: mounted twice)
  const view = render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<Harness />} />
        <Route path="/teams" element={<TeamsPage />} />
      </Routes>
    </MemoryRouter>,
    { wrapper: StrictMode }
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

  it('reads a chosen file without a FileReader, which an iPhone in Lockdown Mode lacks', async () => {
    vi.stubGlobal('FileReader', undefined)
    const { container } = renderUploadCard()
    const json = JSON.stringify({ format: 'GOOD', version: 3, dbVersion: 999 })
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [fileOf(json)] },
    })
    await waitFor(() =>
      expect(
        screen.getByText('Database version 999 is not supported')
      ).toBeTruthy()
    )
    vi.unstubAllGlobals()
  })

  it('shows a parse error and Clear button for a 0-byte uploaded file', async () => {
    const { container } = renderUploadCard()
    const input = container.querySelector('input[type="file"]')!
    const emptyFile = fileOf('')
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

  const box = (name: string) =>
    screen.getByRole('checkbox', { name }) as HTMLInputElement
  const KEEP_EQUIPPED = 'Keep what is equipped here'
  const DEL_GEAR = 'Delete weapons/artifacts not in import'
  const DEL_CHARS = 'Delete characters not in import'
  const paste = (value: string) =>
    fireEvent.change(screen.getByRole('textbox'), { target: { value } })
  const updateWith = async (name: string | RegExp) => {
    const button = (await screen.findByRole(
      'button',
      { name },
      { timeout: 10_000 }
    )) as HTMLButtonElement
    await waitFor(() => expect(button.disabled).toBe(false), {
      timeout: 10_000,
    })
    return button
  }
  /** Uploads to a database, and gives it back as it is after */
  async function upload(
    database: ArtCharDatabase,
    file: string,
    button: string | RegExp,
    choose: () => void = () => {}
  ) {
    const { onReplace, getLatestDb } = renderUploadCard(database)
    paste(file)
    await updateWith(/^Update/)
    choose()
    fireEvent.click(await updateWith(button))
    await waitFor(() => expect(onReplace).toHaveBeenCalledTimes(1))
    cleanup()
    return getLatestDb()
  }
  const equipped = () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    database.chars.getWithInitWeapon('Albedo')
    database.weapons.new({ ...favonius(), location: 'Albedo' })
    database.weapons.new({ ...favonius(), key: 'Azurelight' })
    return database
  }
  const swapped = JSON.stringify({
    format: 'GOOD',
    version: 3,
    source: 'Irminsul',
    weapons: [
      favonius(),
      { ...favonius(), key: 'Azurelight', location: 'Albedo' },
    ],
  })
  const wielded = (database: ArtCharDatabase) =>
    database.weapons.get(database.chars.get('Albedo')!.equippedWeapon)?.key

  it('keeps what is equipped here if told so, and remembers it for this database’s next upload', async () => {
    const asInFile = await upload(equipped(), swapped, /^Update/)
    expect(wielded(asInFile)).toBe('Azurelight')
    expect(asInFile.dbMeta.get().importOptions).toBeUndefined()

    const kept = await upload(equipped(), swapped, /^Update/, () => {
      expect(box(KEEP_EQUIPPED).checked).toBe(false)
      fireEvent.click(box(KEEP_EQUIPPED))
    })
    expect(wielded(kept)).toBe('FavoniusSword')
    expect(kept.dbMeta.get().importOptions).toEqual({ keepEquipped: true })

    const again = await upload(kept, swapped, /^Update/, () =>
      expect(box(KEEP_EQUIPPED).checked).toBe(true)
    )
    expect(wielded(again)).toBe('FavoniusSword')

    const off = await upload(again, swapped, /^Update/, () =>
      fireEvent.click(box(KEEP_EQUIPPED))
    )
    expect(wielded(off)).toBe('Azurelight')
    expect(off.dbMeta.get().importOptions).toBeUndefined()
  })

  it('remembers nothing of an upload that is not done', async () => {
    const database = equipped()
    renderUploadCard(database)
    paste(swapped)
    await updateWith(/^Update/)
    fireEvent.click(box(KEEP_EQUIPPED))
    await updateWith(/^Update/)
    cleanup()
    expect(database.dbMeta.get().importOptions).toBeUndefined()
  })

  it('remembers to keep gear, but never to delete it: a partial file keeps it whatever was chosen before', async () => {
    const kept = await upload(
      inventory(20, 0),
      scannerFile(17),
      'Update database',
      () => fireEvent.click(box(DEL_GEAR))
    )
    expect(kept.weapons.values).toHaveLength(20)
    expect(kept.dbMeta.get().importOptions).toEqual({ keepGear: true })
    // (a whole file too)
    const again = await upload(kept, scannerFile(17), 'Update database', () =>
      expect(box(DEL_GEAR).checked).toBe(false)
    )
    expect(again.weapons.values).toHaveLength(20)

    // told to delete with a partial file, for that file only
    const deleted = await upload(
      again,
      scannerFile(6),
      'Update and remove 14 weapons',
      () => fireEvent.click(box(DEL_GEAR))
    )
    expect(deleted.weapons.values).toHaveLength(6)
    expect(deleted.dbMeta.get().importOptions).toBeUndefined()
    const next = await upload(deleted, scannerFile(2), 'Update database', () =>
      expect(box(DEL_GEAR).checked).toBe(false)
    )
    expect(next.weapons.values).toHaveLength(6)
  })

  it('remembers to delete characters, but not for a file with only a few of them', async () => {
    const keys = ['Albedo', 'Bennett', 'Amber', 'Xiangling', 'Diluc'] as const
    const database = new ArtCharDatabase(1, new SandboxStorage())
    for (const key of keys) database.chars.getWithInitWeapon(key)
    const file = (count: number) =>
      JSON.stringify({
        format: 'GOOD',
        version: 3,
        source: 'Irminsul',
        characters: keys.slice(0, count).map((key) => database.chars.get(key)),
      })
    const four = await upload(
      database,
      file(4),
      'Update and remove 1 character',
      () => {
        expect(box(DEL_CHARS).checked).toBe(false)
        fireEvent.click(box(DEL_CHARS))
      }
    )
    expect(four.chars.keys).toHaveLength(4)
    expect(four.dbMeta.get().importOptions).toEqual({ deleteChars: true })

    const partial = await upload(four, file(1), 'Update database', () =>
      expect(box(DEL_CHARS).checked).toBe(false)
    )
    expect(partial.chars.keys).toHaveLength(4)
    expect(partial.dbMeta.get().importOptions).toEqual({ deleteChars: true })

    const three = await upload(
      partial,
      file(3),
      'Update and remove 1 character',
      () => expect(box(DEL_CHARS).checked).toBe(true)
    )
    expect(three.chars.keys).toHaveLength(3)
  })

  it('opens what a number counts, the best first', async () => {
    const database = inventory(0, 2)
    database.weapons.new({ ...favonius(), level: 20, ascension: 1 })
    database.weapons.new({ ...favonius(), key: 'Azurelight' })
    for (let i = 0; i < 5; i++) database.weapons.new(favonius())
    renderUploadCard(database)
    paste(scannerFile(5))
    await updateWith('Update and remove 2 weapons')
    // (nothing to list: a plain number)
    expect(screen.queryByRole('button', { name: /^Weapons · New/ })).toBeNull()
    fireEvent.click(
      screen.getByRole('button', { name: 'Weapons · Removed: 2' })
    )
    const dialog = screen.getByRole('dialog', { name: 'Weapons · Removed 2' })
    // (the names load in it: the page behind stays)
    expect(screen.getByText('Database upload')).toBeTruthy()
    const lines = await within(dialog).findAllByRole('listitem')
    expect(lines.map((line) => line.textContent)).toEqual([
      expect.stringContaining('Lv. 90'),
      expect.stringContaining('Lv. 20'),
    ])
    expect(within(lines[0]).getByAltText('5★')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: /close/i }))
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(
      screen.getByRole('button', { name: 'Artifacts · Not in Import: 2' })
    )
    expect(
      await within(screen.getByRole('dialog')).findAllByRole('listitem')
    ).toHaveLength(2)
  })

  it('tells what became of each kind of the file’s entries, in numbers that add up', async () => {
    const database = inventory(2, 0)
    database.teams.new({ name: 'Same' })
    const changed = database.teams.new({ name: 'Changed since' })
    database.chars.getWithInitWeapon('Albedo')
    const file = database.exportGOOD()
    database.teams.set(changed, { description: 'an edit' })
    database.chars.set('Albedo', { constellation: 3 })
    database.teams.remove(database.teams.keys[0])
    renderUploadCard(database)
    paste(JSON.stringify(file))
    await updateWith(/^Update/)

    const labels = screen
      .getAllByRole('columnheader')
      .map((header) => header.textContent)
    const row = (kind: string) => {
      const header = screen.getByRole('rowheader', { name: kind })
      const cells = within(header.closest('tr')!).getAllByRole('cell')
      return Object.fromEntries(
        cells.map((cell, i) => [labels[i + 1], cell.textContent])
      )
    }
    expect(row('Teams')).toEqual({
      'In the file': '2',
      New: '1',
      Updated: '1',
      Unchanged: '0',
      'Merged Total': '1 → 2',
    })
    expect(row('Characters')).toMatchObject({ Updated: '1', Unchanged: '0' })
    expect(row('Weapons')).toMatchObject({ Updated: '0', Unchanged: '3' })
  })

  it('takes along what was saved after the file was read (a search that ended)', async () => {
    const database = equipped()
    const after = await upload(database, swapped, /^Update/, () => {
      database.teams.new({ name: 'Saved meanwhile' })
    })
    expect(after.teams.values.map(({ name }) => name)).toEqual([
      'Saved meanwhile',
    ])
    expect(wielded(after)).toBe('Azurelight')
  })
})
