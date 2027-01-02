/**
 * The pictures of the static pages. Long lists have a hundred faces and weapons, so they get small
 * ones of their own, and the splash art is also cut around the face: upright, for phones, and for
 * where a link to a page is shown. Made with `cwebp` as the app's images are (vite-plugin-webp.mts),
 * and kept in the same cache. Without it, the pages show the app's own, which are larger.
 */
import { execFile, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import type { Rolldown } from 'vite'
import { LOC, PREVIEW, ROOT, readJson } from './shell.mts'

const APP = resolve(ROOT, 'apps/frontend')
const CACHE = resolve(ROOT, 'node_modules/.cache/go-webp/pages')
const ICONS = 'libs/gi/assets/src/gen'
const CARDS = 'libs/gi/char-cards/src'
const SETTINGS = ['-quiet', '-m', '6', '-alpha_q', '90']
/** For screens with two pixels where the page has one */
const FACE = ['-q', '82', '-resize', '160', '160']
const GEAR = ['-q', '82', '-resize', '96', '96']
const NAMECARD = ['-q', '68', '-resize', '560', '0']
/** Of the splash art, which is this large */
const SPLASH = { width: 2048, height: 1024 }
/** What the pictures cut out of it show, and where the face is in them */
const UPRIGHT = { width: 480, height: 600, faceY: 0.3 }
const PHONE = { width: 1280, height: 1024, faceY: 0 }
const SHARED = {
  width: 1460,
  height: (1460 * PREVIEW.height) / PREVIEW.width,
  faceY: 0.36,
}
/** What is behind it in the previews */
const GROUND = '#1b1517'
const JPEG_QUALITY = 84
/** `--ink` in pages.css */
const PAGE_GROUND = '0x08080a'

interface Splash {
  /** Addresses from the site's root, the smaller one first */
  small: string
  large: string
  /** Only what the narrow pages of phones show of it, on their ground: a third of the size */
  phone: string
  /** Where the face is in it, of its width and height */
  face: [number, number]
}

/** Addresses from the site's root, or the smallest ones whole (`data:`) */
export interface Art {
  /** By the character's key */
  face: (key: string) => string
  upright: (key: string) => string
  /** Their namecard, wide. The Traveler has none */
  namecard: (key: string) => string | undefined
  splash: (key: string) => Splash
  /** What a link to their page is shown with, as `PREVIEW` is large (JPEG: not every site takes WebP) */
  preview: (key: string) => string
  /** By its key in the game's data: "skill", "passive1", "constellation2" */
  talent: (key: string, talent: string) => string
  weaponType: (type: string) => string
  /** By their English names */
  weapon: (name: string) => string
  set: (name: string) => string
}

const isAvailable = () => {
  try {
    execFileSync('cwebp', ['-version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/** The image an index file of the game's art imports under the first of `names` it has */
function importedImage(folder: string, names: readonly string[]) {
  const index = readFileSync(resolve(ROOT, folder, 'index.ts'), 'utf8')
  for (const name of names) {
    const [, file] = index.match(`import ${name} from '\\./(.+)'`) ?? []
    if (file) return `${folder}/${file}`
  }
  throw new Error(`[seo-pages] no picture in ${folder}`)
}

/** Keys by what the game calls them in English */
const keysByName = (file: string) =>
  new Map(
    Object.entries<string>(readJson(`${LOC}${file}_gen.json`)).map(
      ([key, name]) => [name, key]
    )
  )

function facesInSplashes() {
  const code = readFileSync(resolve(ROOT, CARDS, 'splashFaces.ts'), 'utf8')
  return new Map(
    [...code.matchAll(/(\w+): \[([\d.]+), ([\d.]+)\]/g)].map(
      ([, key, x, y]): [string, [number, number]] => [
        key,
        [Number(x), Number(y)],
      ]
    )
  )
}

/** The Traveler's art is by gender */
const artKey = (key: string) => (key.startsWith('Traveler') ? 'TravelerF' : key)

const within = (value: number, most: number) =>
  Math.round(Math.min(most, Math.max(0, value)))

const toWebp = (source: string, args: readonly string[], out: string) =>
  new Promise<void>((done, fail) =>
    execFile('cwebp', [...SETTINGS, ...args, source, '-o', out], (error) =>
      error ? fail(error) : done()
    )
  )

async function toPreview(
  source: string,
  [left, top, width, height]: readonly [number, number, number, number],
  out: string
) {
  const canvas = createCanvas(PREVIEW.width, PREVIEW.height)
  const context = canvas.getContext('2d')
  context.fillStyle = GROUND
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(
    await loadImage(source),
    left,
    top,
    width,
    height,
    0,
    0,
    canvas.width,
    canvas.height
  )
  writeFileSync(out, await canvas.encode('jpeg', JPEG_QUALITY))
}

/** The files a picture of the build was made from (it may have been converted before) */
export type OriginalsOf = (file: string) => readonly string[]

/** `files` are the ones the pages asked for, once all of them are written */
export function createArt(
  bundle: Rolldown.OutputBundle,
  originalsOf: OriginalsOf
) {
  const canMake = isAvailable()
  const built = new Map(
    Object.values(bundle).flatMap((file) =>
      file.type === 'asset'
        ? file.originalFileNames
            .flatMap((name) => originalsOf(resolve(APP, name)))
            .map((source) => [relative(ROOT, source), file.fileName] as const)
        : []
    )
  )
  const inBuild = (source: string) => {
    const file = built.get(source)
    if (!file) throw new Error(`[seo-pages] ${source} is not in the build`)
    return file
  }
  /** (a build has the smallest ones in its scripts) */
  const ofApp = (source: string) =>
    built.get(source) ??
    `data:image/png;base64,${readFileSync(resolve(ROOT, source), 'base64')}`
  const faces = facesInSplashes()
  const weapons = keysByName('weaponNames')
  const sets = keysByName('artifactNames')
  /** By the picture's address: writes it to a file */
  const jobs = new Map<string, (out: string) => Promise<void>>()
  const made = new Map<string, string>()

  function add(
    name: string,
    type: string,
    source: string,
    settings: readonly unknown[],
    job: (out: string) => Promise<void>
  ) {
    const known = made.get(name)
    if (known) return known
    const hash = createHash('sha1')
      .update(readFileSync(resolve(ROOT, source)))
      .update(settings.join(' '))
      .digest('hex')
      .slice(0, 8)
    const file = `assets/${name}-${hash}.${type}`
    jobs.set(file, job)
    made.set(name, file)
    return file
  }

  const make = (name: string, source: string, args: string[]) =>
    canMake
      ? add(name, 'webp', source, [...SETTINGS, ...args], (out) =>
          toWebp(resolve(ROOT, source), args, out)
        )
      : inBuild(source)

  const iconOf = (key: string) =>
    importedImage(`${ICONS}/chars/${artKey(key)}`, ['icon'])
  const splashOf = (key: string) => `${CARDS}/splash/${artKey(key)}.webp`
  const faceIn = (key: string) => faces.get(artKey(key)) ?? [0.5, 0.3]
  /** Left, top, width and height of a part of their splash art with the face in its middle */
  function cut(key: string, { width, height, faceY }: typeof UPRIGHT) {
    const [x, y] = faceIn(key)
    return [
      within(x * SPLASH.width - width / 2, SPLASH.width - width),
      within(y * SPLASH.height - height * faceY, SPLASH.height - height),
      width,
      height,
    ] as const
  }

  const art: Art = {
    face: (key) => make(`face-${key}`, iconOf(key), FACE),
    upright(key) {
      if (!canMake) return inBuild(iconOf(key))
      return make(`art-${key}`, splashOf(key), [
        ...['-q', '80', '-crop', ...cut(key, UPRIGHT).map(String)],
        ...['-resize', '400', '500'],
      ])
    },
    namecard: (key) =>
      key.startsWith('Traveler')
        ? undefined
        : make(
            `namecard-${key}`,
            importedImage(`${ICONS}/chars/${key}`, ['banner']),
            NAMECARD
          ),
    splash: (key) => ({
      small: inBuild(`${CARDS}/splash-1024/${artKey(key)}.webp`),
      large: inBuild(splashOf(key)),
      phone: make(`phone-${key}`, splashOf(key), [
        ...['-q', '78', '-blend_alpha', PAGE_GROUND],
        ...['-crop', ...cut(key, PHONE).map(String)],
        ...['-resize', '1000', '800'],
      ]),
      face: faceIn(key),
    }),
    preview(key) {
      const source = splashOf(key)
      const part = cut(key, SHARED)
      return add(
        `preview-${key}`,
        'jpg',
        source,
        [...part, PREVIEW.width, PREVIEW.height, GROUND, JPEG_QUALITY],
        (out) => toPreview(resolve(ROOT, source), part, out)
      )
    },
    talent: (key, talent) =>
      ofApp(importedImage(`${ICONS}/chars/${key}`, [talent])),
    weaponType: (type) => ofApp(`libs/gi/assets/src/assets/icon_${type}.png`),
    weapon(name) {
      const key = weapons.get(name)
      return make(
        `weapon-${key}`,
        importedImage(`${ICONS}/weapons/${key}`, ['awakenIcon', 'icon']),
        GEAR
      )
    },
    set(name) {
      const key = sets.get(name)
      return make(
        `set-${key}`,
        importedImage(`${ICONS}/artifacts/${key}`, ['flower', 'circlet']),
        GEAR
      )
    },
  }

  async function convert(file: string) {
    const out = join(CACHE, file.slice('assets/'.length))
    if (!existsSync(out)) {
      const part = `${out}.${process.pid}.tmp`
      await jobs.get(file)!(part)
      renameSync(part, out)
    }
    return [file, readFileSync(out)] as const
  }

  async function files() {
    mkdirSync(CACHE, { recursive: true })
    const waiting = [...jobs.keys()]
    const done: (readonly [string, Uint8Array])[] = []
    await Promise.all(
      Array.from(
        { length: Math.max(1, Math.min(6, availableParallelism() - 2)) },
        async () => {
          for (let file = waiting.pop(); file; file = waiting.pop())
            done.push(await convert(file))
        }
      )
    )
    return done
  }

  return { art, files }
}
