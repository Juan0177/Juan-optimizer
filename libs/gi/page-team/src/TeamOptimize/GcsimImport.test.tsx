// @vitest-environment jsdom
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { createTheme, ThemeProvider } from '@mui/material'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { createInstance } from 'i18next'
import type { ReactNode } from 'react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GcsimImportDialog } from './GcsimImport'
import { useRotationWriter } from './RotationWriter'
import { replayTeam } from './tests/replayTeam'

vi.mock('./MemberAvatar', () => ({ MemberAvatar: () => null }))
vi.mock('./TimelineFigures', () => ({
  useMomentFigures: () => ({}),
  useTimelineFigures: () => ({}),
}))
vi.mock('./RotationTimeline', async () => ({
  ...(await vi.importActual<object>('./laneColors')),
  SHORT_SCREEN: '(max-height: 520px)',
  RotationTimeline: () => null,
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const theme = createTheme({ palette: { mode: 'dark' } })
const names = (['Xiangling', 'Bennett', 'Xingqiu', 'Sucrose'] as const).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const gcsim = `xiangling char lvl=90/90 cons=4 talent=9,9,9;
for let i = 0; i < 4; i = i + 1 {
  if i == 0 { bennett skill; }
  xingqiu skill, burst;
  if .bennett.burst.ready { bennett burst; } else { bennett attack; }
  yelan skill;
  xiangling burst, skill;
}`

async function i18nInstance(keys: readonly string[]) {
  const i18n = createInstance()
  await i18n.init({
    lng: 'en',
    resources: {
      en: { charNames_gen: Object.fromEntries(keys.map((k) => [k, k])) },
    },
  })
  return i18n
}

const preview = (name: 'Rotation' | 'First rotation only') =>
  (screen.getByRole('textbox', { name }) as HTMLTextAreaElement).value

/** A player request: import a gcsim rotation into the writer */
describe('Import from gcsim', () => {
  const renderDialog = async (
    props: Partial<Parameters<typeof GcsimImportDialog>[0]> = {}
  ) => {
    const onUse = vi.fn()
    const onClose = vi.fn()
    const i18n = await i18nInstance([])
    render(
      <I18nextProvider i18n={i18n}>
        <ThemeProvider theme={theme}>
          <GcsimImportDialog
            names={names}
            onUse={onUse}
            onClose={onClose}
            {...props}
          />
        </ThemeProvider>
      </I18nextProvider>
    )
    return { onUse, onClose }
  }

  it('loads a share link’s config into the box, saying where it came from', async () => {
    const fetch = vi.fn(
      async () => new Response(JSON.stringify({ config: gcsim }))
    )
    vi.stubGlobal('fetch', fetch)
    await renderDialog()
    fireEvent.change(screen.getByRole('textbox', { name: 'gcsim' }), {
      target: { value: 'https://gcsim.app/sh/gpHbNkdRwkc9' },
    })
    await waitFor(() =>
      expect(preview('Rotation')).toBe(
        'Xingqiu E Q -> Bennett Q?/N1 -> Xiangling Q E -> Xingqiu'
      )
    )
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(
      (screen.getByRole('textbox', { name: 'gcsim' }) as HTMLTextAreaElement)
        .value
    ).toBe(gcsim)
    expect(
      screen.getByText('The config from gcsim.app, loaded into the box')
    ).toBeTruthy()
    vi.unstubAllGlobals()
  })

  it('says why a link did not load, and tries again', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('{"error":"upstream_fail"}', { status: 502 })
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ config: gcsim })))
    vi.stubGlobal('fetch', fetch)
    await renderDialog({ initial: 'https://gcsim.app/sh/abc' })
    await screen.findByText(
      'gcsim.app could not be reached. Try again, or paste the config itself.'
    )
    expect(
      screen.getByRole('button', { name: 'Use this rotation' })
    ).toHaveProperty('disabled', true)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() =>
      expect(preview('Rotation')).toBe(
        'Xingqiu E Q -> Bennett Q?/N1 -> Xiangling Q E -> Xingqiu'
      )
    )
    vi.unstubAllGlobals()
  })

  it('shows the rotation as it is typed, who each name is and what was read differently', async () => {
    const { onUse } = await renderDialog()
    const use = screen.getByRole('button', { name: 'Use this rotation' })
    expect(use).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByRole('textbox', { name: 'gcsim' }), {
      target: { value: gcsim },
    })
    await waitFor(() =>
      expect(preview('Rotation')).toBe(
        'Xingqiu E Q -> Bennett Q?/N1 -> Xiangling Q E -> Xingqiu'
      )
    )
    expect(preview('First rotation only')).toBe(
      'Bennett E -> Xingqiu E Q -> Bennett Q?/N1 -> Xiangling Q E'
    )
    expect(screen.getByText('yelan')).toBeTruthy()
    expect(screen.getByText('not in this team')).toBeTruthy()
    expect(screen.getByText('→ Bennett')).toBeTruthy()
    const notes = screen.getByRole('region', { name: 'Read differently' })
    expect(within(notes).getByText('1 thing read differently')).toBeTruthy()
    expect(within(notes).getByText('Line 6')).toBeTruthy()
    expect(
      within(notes).getByText(
        '"yelan" is not in this team: its actions are left out'
      )
    ).toBeTruthy()
    fireEvent.click(use)
    expect(onUse).toHaveBeenCalledWith({
      rotation: 'Xingqiu E Q -> Bennett Q?/N1 -> Xiangling Q E -> Xingqiu',
      opener: 'Bennett E -> Xingqiu E Q -> Bennett Q?/N1 -> Xiangling Q E',
    })
  })

  it('says when all of it was read as written', async () => {
    await renderDialog({ initial: 'bennett burst, skill;\nxiangling burst;' })
    await waitFor(() =>
      expect(preview('Rotation')).toBe('Bennett Q E -> Xiangling Q -> Bennett')
    )
    expect(screen.getByText('All of it was read as written.')).toBeTruthy()
    expect(
      screen.queryByRole('textbox', { name: 'First rotation only' })
    ).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Paste it as written' })
    ).toBeNull()
  })

  it('offers to paste it as written when it was pasted into the rotation box, and says it replaces the draft', async () => {
    const onPasteAsWritten = vi.fn()
    await renderDialog({
      initial: 'bennett burst;',
      onPasteAsWritten,
      replaces: 'saved',
    })
    expect(screen.getByText(/looks like gcsim/)).toBeTruthy()
    expect(screen.getByText(/Replaces the rotation in the box/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Paste it as written' }))
    expect(onPasteAsWritten).toHaveBeenCalled()
  })

  it('cannot be used while nothing is played, and closes', async () => {
    const { onClose } = await renderDialog({ initial: 'yelan skill;' })
    await waitFor(() =>
      expect(screen.getByText('not in this team')).toBeTruthy()
    )
    expect(
      screen.getByRole('button', { name: 'Use this rotation' })
    ).toHaveProperty('disabled', true)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('the writer with gcsim', () => {
  const keys: CharacterKey[] = ['Columbina', 'Linnea', 'Zibai', 'Illuga']
  const written = 'Linnea E -> Columbina E Q -> Illuga Q E -> Zibai E N1 Q N4'
  const SETTLED = { timeout: 20_000 }

  const renderWriter = async (opens: 'writer' | 'gcsim' = 'writer') => {
    const i18n = await i18nInstance(keys)
    const { members, teamId, database, setTeamOpt } = replayTeam(keys, written)
    function Editor({ children }: { children?: ReactNode }) {
      const writer = useRotationWriter({ teamId, members, setTeamOpt })
      return (
        <>
          <button
            type="button"
            onClick={opens === 'gcsim' ? writer.openGcsim : writer.openWriter}
          >
            Open writer
          </button>
          {writer.element}
          {children}
        </>
      )
    }
    render(
      <DatabaseContext.Provider
        value={{ database, databases: [database], setDatabase: vi.fn() }}
      >
        <I18nextProvider i18n={i18n}>
          <ThemeProvider theme={theme}>
            <Editor />
          </ThemeProvider>
        </I18nextProvider>
      </DatabaseContext.Provider>
    )
    fireEvent.click(screen.getByText('Open writer'))
    return (await screen.findByRole(
      'textbox',
      { name: 'Rotation' },
      SETTLED
    )) as HTMLTextAreaElement
  }

  const paste = (input: HTMLTextAreaElement, text: string) =>
    fireEvent.paste(input, { clipboardData: { getData: () => text } })

  it('converts gcsim pasted into the rotation box, and uses it with its first rotation', async () => {
    const input = await renderWriter()
    paste(
      input,
      `for let i = 0; i < 9; i = i + 1 {
  if i == 0 { linnea skill; }
  columbina skill, burst;
  zibai skill, attack, burst, attack:4;
}`
    )
    const dialog = await screen.findByRole('dialog', {
      name: 'Import from gcsim',
    })
    await waitFor(() =>
      expect(
        (
          within(dialog).getByRole('textbox', {
            name: 'Rotation',
          }) as HTMLTextAreaElement
        ).value
      ).toBe('Columbina E Q -> Zibai E N1 Q N4 -> Columbina')
    )
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Use this rotation' })
    )
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Import from gcsim' })
      ).toBeNull()
    )
    expect(input.value).toBe('Columbina E Q -> Zibai E N1 Q N4 -> Columbina')
    expect(
      (
        screen.getByRole('textbox', {
          name: 'First rotation only',
        }) as HTMLTextAreaElement
      ).value
    ).toBe('Linnea E -> Columbina E Q -> Zibai E N1 Q N4')
    expect(screen.getByRole('button', { name: 'Discard draft' })).toBeTruthy()
  }, 60_000)

  it('leaves a paste of the writer’s own words alone, and pastes gcsim as written when asked', async () => {
    const input = await renderWriter()
    paste(input, 'Zibai E N1')
    expect(
      screen.queryByRole('dialog', { name: 'Import from gcsim' })
    ).toBeNull()
    fireEvent.change(input, { target: { value: 'Zibai E N1 -> Illuga Q' } })
    input.setSelectionRange(9, 9)
    paste(input, 'zibai skill;')
    const dialog = await screen.findByRole('dialog', {
      name: 'Import from gcsim',
    })
    // (a draft typed since: Discard would not bring it back)
    expect(
      within(dialog).getByText('Replaces your draft in the box')
    ).toBeTruthy()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Paste it as written' })
    )
    // (at the cursor, as a plain paste, the caret after it)
    await waitFor(() =>
      expect(input.value).toBe('Zibai E Nzibai skill;1 -> Illuga Q')
    )
    await waitFor(() => expect(input.selectionStart).toBe(21))
    expect(document.activeElement).toBe(input)
  }, 60_000)

  it('opens with the writer when the writer is opened importing from gcsim (the start screen)', async () => {
    await renderWriter('gcsim')
    const dialog = await screen.findByRole('dialog', {
      name: 'Import from gcsim',
    })
    expect(
      (
        within(dialog).getByRole('textbox', {
          name: 'gcsim',
        }) as HTMLTextAreaElement
      ).value
    ).toBe('')
  }, 60_000)

  it('opens from its button, empty', async () => {
    await renderWriter()
    fireEvent.click(screen.getByRole('button', { name: 'Import from gcsim' }))
    const dialog = await screen.findByRole('dialog', {
      name: 'Import from gcsim',
    })
    expect(
      (
        within(dialog).getByRole('textbox', {
          name: 'gcsim',
        }) as HTMLTextAreaElement
      ).value
    ).toBe('')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Import from gcsim' })
      ).toBeNull()
    )
  }, 60_000)
})
