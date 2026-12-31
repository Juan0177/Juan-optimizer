import { mkdir, stat, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import type { AgentPicture } from '@genshin-optimizer/gi/agent/catalog'
import { AgentError } from '@genshin-optimizer/gi/agent/catalog'
import type { VersionsCardData } from '@genshin-optimizer/gi/share-picture'
import {
  DEFAULT_SHARE_STYLE,
  drawPicturesWith,
  joinNotes,
  renderKqmCard,
  renderVersionsCard,
  TEAM_LAYOUT_IDS,
  VERSIONS_LAYOUT_IDS,
} from '@genshin-optimizer/gi/share-picture'
import type { Canvas } from '@napi-rs/canvas'
import { nodePictureTools } from './canvas'
import { packagedFile } from './packaged'
import type { PictureInput } from './pictureInput'

type Asked = Omit<PictureInput, 'team' | 'compareWith'>

declare const __VERSION__: string

const stamp = () =>
  `Stellar Optimizer v${__VERSION__} · ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`

function layoutOf<Id extends string>(
  asked: string | undefined,
  ids: readonly Id[],
  usual: Id,
  of: string
) {
  if (!asked) return usual
  const id = ids.find((one) => one === asked)
  if (id) return id
  throw new AgentError(
    `A picture of ${of} has no layout "${asked}": ${ids.join(', ')}.`
  )
}

/** What the teams' pictures say, once where it is the same for all: "1: Lv. 100, 2: Lv. 110" */
const saidOf = (said: readonly (string | undefined)[]) =>
  said.every((one) => one === said[0])
    ? said[0]
    : said.flatMap((one, i) => (one ? [`${i + 1}: ${one}`] : [])).join('\n')

/** Teams beside each other, the best first, as the site compares a team's versions */
function comparison(
  pictures: readonly AgentPicture[],
  { title = '', notes }: Asked
): VersionsCardData {
  const ranked = [...pictures].sort((a, b) => b.dps - a.dps)
  return {
    title,
    ranked: true,
    teams: ranked.map(({ card, dps }) => ({
      members: card.members,
      dps: card.dps ?? card.total,
      value: dps,
      seconds: card.seconds?.replace(/s rotation$/, ' s'),
      rotations: card.rotations,
    })),
    notes:
      notes ??
      saidOf(
        ranked.map(({ card }) =>
          joinNotes([card.enemy && `Enemy ${card.enemy}`, card.notes])
        )
      ) ??
      '',
    labels: {
      dps: 'DPS',
      share: 'Share',
      field: 'Field',
      er: 'ER',
      stamp: stamp(),
    },
  }
}

const isFolder = (path: string) =>
  stat(path).then(
    (found) => found.isDirectory(),
    () => false
  )

/** "Raiden National" → "raiden-national" */
const fileName = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'team'

/** Saves a picture under a name that is free; where that can't be, the picture is only shown */
async function saved(png: Buffer, name: string, folder?: string) {
  const asked = folder?.trim().replace(/^~(?=$|[/\\])/, homedir())
  if (asked && !isAbsolute(asked))
    throw new AgentError(
      `Give "folder" in full, from the root: "${folder}" is not.`
    )
  const downloads = join(homedir(), 'Downloads')
  const into =
    asked ??
    ((await isFolder(downloads))
      ? downloads
      : join(tmpdir(), 'stellar-optimizer'))
  try {
    await mkdir(into, { recursive: true })
  } catch {
    return undefined
  }
  for (let n = 1; n < 1000; n++) {
    const file = join(into, `${name}${n > 1 ? `-${n}` : ''}.png`)
    try {
      await writeFile(file, png, { flag: 'wx' })
      return file
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') return undefined
    }
  }
  return undefined
}

/** An agent looks at it, the player gets the file: it need not be large */
const SHOWN_WIDTH = 1280
const SHOWN_QUALITY = 85

const ownCanvas = (() => {
  let canvas: ReturnType<typeof nodePictureTools> | undefined
  return () => {
    canvas ??= nodePictureTools(packagedFile('inter.woff2'))
    return canvas
  }
})()

/** The site's share picture of a team, or of several compared; undefined: nothing here can draw */
export async function drawPicture(
  pictures: readonly AgentPicture[],
  input: Asked,
  canvas = ownCanvas()
) {
  const [one, ...others] = pictures
  const { title = '', notes, colors = DEFAULT_SHARE_STYLE.colors } = input
  const layouts = others.length
    ? layoutOf(
        input.layout,
        VERSIONS_LAYOUT_IDS,
        DEFAULT_SHARE_STYLE.versions,
        'several teams'
      )
    : layoutOf(
        input.layout,
        TEAM_LAYOUT_IDS,
        DEFAULT_SHARE_STYLE.team,
        'one team'
      )
  const own = await canvas
  if (!own || !one) return undefined
  drawPicturesWith(own.tools)
  own.missed()
  const drawn = (await (others.length
    ? renderVersionsCard(comparison(pictures, input), {
        layout: layouts as (typeof VERSIONS_LAYOUT_IDS)[number],
        colors,
      })
    : renderKqmCard(
        {
          ...one.card,
          name: title,
          ...(notes !== undefined && { notes }),
          labels: { ...one.card.labels, siteName: stamp() },
        },
        { layout: layouts as (typeof TEAM_LAYOUT_IDS)[number], colors }
      ))) as unknown as Canvas
  const scale = Math.min(1, SHOWN_WIDTH / drawn.width)
  const small = own.createCanvas(
    Math.round(drawn.width * scale),
    Math.round(drawn.height * scale)
  )
  const ctx = small.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(drawn, 0, 0, small.width, small.height)
  const members = one.card.members.map(({ name }) => name.split(' ').at(-1))
  return {
    shown: await small.encode('jpeg', SHOWN_QUALITY),
    file: await saved(
      await drawn.encode('png'),
      fileName(
        `${title || members.join(' ')}${others.length ? ' compared' : ''}`
      ),
      input.folder
    ),
    lacksArt: own.missed() > 0,
  }
}
