// @vitest-environment jsdom
import { fileTime } from '@genshin-optimizer/common/util'
import type {
  KqmCardData,
  VersionsCardData,
} from '@genshin-optimizer/gi/share-picture'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { TeamPictureDialog, VersionsPictureDialog } from './SharePictureDialogs'

type Picture = { name: string; notes: string }
/** What was drawn, the thumbnails left out, and what was saved */
const seen = vi.hoisted(() => ({
  drawn: [] as { name: string; notes: string }[],
  saved: [] as { file: string; picture: { name: string; notes: string } }[],
}))
const pictures = vi.hoisted(() => {
  const of = new WeakMap<object, { name: string; notes: string }>()
  return {
    of,
    draw: async (picture: { name: string; notes: string }, small: boolean) => {
      await new Promise((resolve) => setTimeout(resolve, small ? 0 : 30))
      const canvas = document.createElement('canvas')
      of.set(canvas, picture)
      if (!small) seen.drawn.push(picture)
      return canvas
    },
  }
})
// (the members' art, their builds and the site's data have no part in this)
vi.mock('@genshin-optimizer/gi/share-picture', async (own) => ({
  ...(await own<object>()),
  onLateShareFont: () => () => {},
  KQM_CARD_RATIO: '1280 / 800',
  teamCardHue: () => '#4cc2f1',
  renderKqmCard: (
    { name, notes }: KqmCardData,
    style: { name?: boolean },
    _scale: number,
    small = false
  ) => pictures.draw({ name: style.name === false ? '' : name, notes }, small),
  versionsCardHue: () => '#4cc2f1',
  renderVersionsCard: (
    { title, notes }: VersionsCardData,
    style: { name?: boolean },
    _scale: number,
    small = false
  ) => pictures.draw({ name: style.name === false ? '' : title, notes }, small),
}))
vi.mock('@genshin-optimizer/gi/db-ui', () => ({ useDatabase: () => ({}) }))
vi.mock('../../artifact/SubstatToggle', () => ({ SubstatToggle: () => null }))
vi.mock('./buildCardData', () => ({ useBuildCardData: () => undefined }))
vi.mock('./renderBuildCard', () => ({ CARD_WIDTH: 1600, CARD_HEIGHT: 958 }))
vi.mock('./shareWatermark', () => ({
  embedWatermark: async () => {},
  pngWithRecord: async (blob: Blob) => blob,
}))

const AUTOMATIC = 'KQM Standard · Talents 10/10/10'
const team = {
  name: 'Neuvillette Hypercarry',
  members: [],
  rotations: [],
  total: '1',
  notes: AUTOMATIC,
  labels: {},
} as unknown as KqmCardData
const versions = {
  title: 'Neuvillette Hypercarry',
  teams: [],
  notes: AUTOMATIC,
  labels: {},
} as unknown as VersionsCardData

const watermark = vi.fn((named: boolean) => ({ named }))
const openTeam = (teamId: string, data = team, kind = 'kqm') =>
  render(
    <TeamPictureDialog
      title="Team card"
      alt="The builds"
      kind={kind}
      teamId={teamId}
      data={data}
      watermark={watermark}
      onClose={() => {}}
    />
  )
const last = (): Picture | undefined => seen.drawn[seen.drawn.length - 1]
/** (a busy machine draws late) */
const until = (check: () => void) => waitFor(check, { timeout: 8000 })
const drawnWith = (picture: Partial<Picture>) =>
  until(() => expect(last()).toMatchObject(picture))
const field = () => screen.getByLabelText<HTMLTextAreaElement>('Notes')
const type = (value: string) => fireEvent.change(field(), { target: { value } })
const download = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Download PNG' }))
const today = fileTime().slice(0, 10)

describe('the words of a share picture', { timeout: 30_000 }, () => {
  beforeEach(() => {
    localStorage.clear()
    seen.drawn.length = 0
    seen.saved.length = 0
    watermark.mockClear()
    let blob: Blob | undefined
    HTMLCanvasElement.prototype.toBlob = function (done) {
      done(Object.assign(new Blob(['']), { picture: pictures.of.get(this) }))
    }
    URL.createObjectURL = (made) => {
      blob = made as Blob
      return 'blob:picture'
    }
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      seen.saved.push({
        file: this.download,
        picture: (blob as Blob & { picture: Picture }).picture,
      })
    })
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('are the automatic notes until they are edited, drawn once typing pauses', async () => {
    openTeam('edited')
    await drawnWith({ notes: AUTOMATIC })
    expect(field().value).toBe(AUTOMATIC)
    expect(
      screen.queryByRole('button', { name: 'Back to the automatic notes' })
    ).toBeNull()
    const before = seen.drawn.length
    type('T')
    type('Two')
    type('Two targets ')
    expect(field().value).toBe('Two targets ')
    await drawnWith({ notes: 'Two targets' })
    expect(seen.drawn).toHaveLength(before + 1)
    fireEvent.click(
      screen.getByRole('button', { name: 'Back to the automatic notes' })
    )
    expect(field().value).toBe(AUTOMATIC)
    await drawnWith({ notes: AUTOMATIC })
  })

  it('can be none at all', async () => {
    openTeam('emptied')
    await drawnWith({ notes: AUTOMATIC })
    type('')
    await drawnWith({ notes: '' })
    expect(field().value).toBe('')
    expect(field().placeholder).toBe('None on the picture')
  })

  it('stay as edited when the picture is opened again, for its team and its run alone', async () => {
    openTeam('kept')
    type('Mine')
    cleanup()
    openTeam('kept')
    expect(field().value).toBe('Mine')
    await drawnWith({ notes: 'Mine' })
    for (const other of [
      () => openTeam('another team'),
      () =>
        openTeam('kept', { ...team, notes: 'KQM Standard · Talents 9/9/9' }),
      () => openTeam('kept', team, 'sheet'),
    ]) {
      cleanup()
      other()
      expect(field().value).toMatch(/^KQM Standard/)
    }
  })

  it('are in the file downloaded right after typing them', async () => {
    openTeam('quick')
    await drawnWith({ notes: AUTOMATIC })
    type('Typed last')
    fireEvent.blur(field())
    download()
    await until(() => expect(seen.saved).toHaveLength(1))
    expect(seen.saved[0]).toEqual({
      file: `NeuvilletteHypercarry-kqm-${today}.png`,
      picture: { name: team.name, notes: 'Typed last' },
    })
  })

  it('leave the team’s name out of the picture, its file and its record, for every picture after', async () => {
    openTeam('unnamed')
    await drawnWith({ name: team.name })
    const name = () => screen.getByRole('checkbox', { name: 'Team name' })
    expect((name() as HTMLInputElement).checked).toBe(true)
    fireEvent.click(name())
    await drawnWith({ name: '' })
    download()
    await until(() => expect(seen.saved).toHaveLength(1))
    expect(seen.saved[0]).toEqual({
      file: `team-kqm-${today}.png`,
      picture: { name: '', notes: AUTOMATIC },
    })
    expect(watermark).toHaveBeenLastCalledWith(false)
    cleanup()
    render(
      <VersionsPictureDialog
        title="Share versions"
        alt="The teams"
        kind="versions"
        teamId="unnamed"
        data={versions}
        onClose={() => {}}
      />
    )
    expect((name() as HTMLInputElement).checked).toBe(false)
    await until(() => expect(seen.drawn.length).toBeGreaterThan(1))
    expect(last()).toEqual({ name: '', notes: AUTOMATIC })
    fireEvent.click(name())
    await drawnWith({ name: versions.title })
  })
})

describe('copying a share picture', { timeout: 30_000 }, () => {
  /** As Safari has it: whatever goes wrong is "not allowed", also a copy the next one replaced */
  const refused = () => new DOMException('Not allowed', 'NotAllowedError')
  const items: Promise<Blob>[] = []
  let isMade = true
  beforeEach(() => {
    localStorage.clear()
    seen.drawn.length = 0
    items.length = 0
    isMade = true
    HTMLCanvasElement.prototype.toBlob = (done) => {
      setTimeout(() => done(isMade ? new Blob(['picture']) : null), 20)
    }
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(readonly data: Record<string, Promise<Blob>>) {}
      }
    )
    let replace = () => {}
    vi.stubGlobal(
      'navigator',
      Object.assign(Object.create(navigator), {
        clipboard: {
          write: ([item]: { data: Record<string, Promise<Blob>> }[]) => {
            replace()
            items.push(item.data['image/png'])
            return new Promise<void>((resolve, reject) => {
              replace = () => reject(refused())
              item.data['image/png'].then(
                () => resolve(),
                () => reject(refused())
              )
            })
          },
        },
      })
    )
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
  const copyButton = () => screen.getByRole('button', { name: /^Cop/ })

  it('tells of no error when a second tap takes the place of the first', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    openTeam('copied twice')
    await drawnWith({ notes: AUTOMATIC })
    fireEvent.click(copyButton())
    fireEvent.click(copyButton())
    await until(() => expect(copyButton().textContent).toBe('Copied'))
    expect(items).toHaveLength(2)
    expect(logged).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('tells why a picture could not be made, not what the clipboard said, and makes it at the next try', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    openTeam('not made')
    await drawnWith({ notes: AUTOMATIC })
    isMade = false
    fireEvent.click(copyButton())
    await until(() => expect(screen.getByRole('alert')).toBeTruthy())
    expect(logged).toHaveBeenCalledTimes(1)
    expect(String(logged.mock.calls[0][0])).not.toMatch(/NotAllowed/)
    isMade = true
    fireEvent.click(copyButton())
    await until(() => expect(copyButton().textContent).toBe('Copied'))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
