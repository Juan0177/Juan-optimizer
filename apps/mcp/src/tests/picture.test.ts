import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { AgentPicture } from '@genshin-optimizer/gi/agent/catalog'
import {
  TEAM_LAYOUT_IDS,
  VERSIONS_LAYOUT_IDS,
} from '@genshin-optimizer/gi/share-picture'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nodePictureTools } from '../canvas'
import { drawPicture } from '../picture'

vi.stubGlobal('__VERSION__', '1.2.3')

const member = (name: string, share: number) => ({
  name,
  element: 'pyro',
  elementColor: '#ef7938',
  face: `art:faces/${name}`,
  splash: `art:splash/${name}`,
  constellation: 1,
  weapon: { name: 'A Weapon', refinement: 5, icon: 'art:weapons/One' },
  sets: [{ name: 'A Set', icon: 'art:sets/One' }],
  damage: '1,000,000',
  share,
  field: '5.0s',
  er: '140%',
})
const picture = (dps: number, enemy = 'Lv. 100 · 10% RES'): AgentPicture => ({
  dps,
  card: {
    name: '',
    members: [member('Hu Tao', 0.7), member('Yelan', 0.3)],
    total: '2,000,000',
    dps: dps.toLocaleString('en-US'),
    seconds: '20.0s rotation',
    rotations: [
      {
        label: 'Rotation',
        turns: [{ text: 'Yelan E Q', member: 1, actions: 'E Q' }],
      },
    ],
    enemy,
    notes: 'KQM-standard builds',
    labels: {
      team: 'Team',
      member: 'Member',
      weapon: 'Weapon',
      sets: 'Artifacts',
      damage: 'Damage',
      share: 'Share',
      field: 'Field',
      er: 'ER',
      total: 'Total',
      dpr: 'DPR',
      dps: 'DPS',
      enemy: 'Enemy',
      notes: 'Notes',
      siteName: '',
    },
  },
})

const names = ['faces/Hu Tao', 'faces/Yelan', 'splash/Hu Tao', 'splash/Yelan']
const artList = Object.fromEntries(
  [...names, 'weapons/One', 'sets/One'].map((name) => [
    name,
    `assets/${encodeURIComponent(name)}.png`,
  ])
)
const png = createCanvas(64, 64).toBuffer('image/png')
/** The site, as far as a picture needs it; `lost`: what it does not have */
const site = (lost: string[] = []) =>
  vi.fn(async (url: string) => {
    const path = new URL(url).pathname
    if (lost.includes(path)) return new Response('', { status: 404 })
    if (path === '/art.json') return Response.json(artList)
    return new Response(new Uint8Array(png))
  })

const font = resolve(__dirname, '../../fonts/inter.woff2')
let folder: string
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'pictures-'))
})
afterEach(async () => {
  vi.unstubAllGlobals()
  vi.stubGlobal('__VERSION__', '1.2.3')
  await rm(folder, { recursive: true })
})

describe('the share picture of a team', () => {
  it.each(TEAM_LAYOUT_IDS)('is drawn and saved as %s', async (layout) => {
    vi.stubGlobal('fetch', site())
    const made = await drawPicture(
      [picture(50_000)],
      { layout, folder, title: 'Vape: Hu Tao!' },
      nodePictureTools(font)
    )
    expect(made!.lacksArt).toBe(false)
    expect(made!.file).toBe(join(folder, 'vape-hu-tao.png'))
    const [file, shown] = await Promise.all([
      loadImage(await readFile(made!.file!)),
      loadImage(made!.shown),
    ])
    expect(shown.width).toBeLessThanOrEqual(1280)
    expect(file.width).toBeGreaterThan(shown.width)
    expect(file.width / file.height).toBeCloseTo(shown.width / shown.height, 1)
  })

  it.each(VERSIONS_LAYOUT_IDS)('compares several as %s', async (layout) => {
    vi.stubGlobal('fetch', site())
    const made = await drawPicture(
      [picture(50_000), picture(70_000, 'Lv. 110')],
      { layout, folder },
      nodePictureTools(font)
    )
    expect(made!.file).toBe(join(folder, 'tao-yelan-compared.png'))
  })

  it('never writes over another file', async () => {
    vi.stubGlobal('fetch', site())
    const tools = nodePictureTools(font)
    for (let i = 0; i < 3; i++)
      await drawPicture([picture(1)], { folder }, tools)
    expect((await readdir(folder)).sort()).toEqual([
      'tao-yelan-2.png',
      'tao-yelan-3.png',
      'tao-yelan.png',
    ])
  })

  it('is drawn without the art it can’t have, and says so', async () => {
    vi.stubGlobal('fetch', site(['/lost.png']))
    const { card, dps } = picture(1)
    const members = card.members.map((m) => ({ ...m, face: '/lost.png' }))
    const without = await drawPicture(
      [{ card: { ...card, members }, dps }],
      { folder },
      nodePictureTools(font)
    )
    expect(without!.lacksArt).toBe(true)
    expect(without!.file).toBeDefined()
  })

  it('says what is wrong with what was asked', async () => {
    const asked = (input: object) =>
      drawPicture([picture(1)], { folder, ...input })
    await expect(asked({ layout: 'ranking' })).rejects.toThrow(
      'A picture of one team has no layout "ranking": sheet, rows,'
    )
    await expect(
      drawPicture([picture(1), picture(2)], {
        layout: 'board',
      })
    ).rejects.toThrow('A picture of several teams has no layout "board"')
    await expect(asked({ folder: 'pictures' })).rejects.toThrow('in full')
  })
})
