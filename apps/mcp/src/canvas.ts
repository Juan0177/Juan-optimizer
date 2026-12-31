import { readFile } from 'node:fs/promises'
import type { PictureTools } from '@genshin-optimizer/gi/share-picture'
import { SITE_URL } from './site'

type CanvasPackage = typeof import('@napi-rs/canvas')

/** (an app that installs no packages has none) */
const canvasPackage = (): Promise<CanvasPackage | undefined> =>
  import('@napi-rs/canvas').catch(() => undefined)

const PATIENCE_MS = 15_000

async function fetched(path: string) {
  const answer = await fetch(`${SITE_URL}${path}`, {
    signal: AbortSignal.timeout(PATIENCE_MS),
  })
  if (!answer.ok) throw new Error(`${path}: ${answer.status}`)
  return answer
}

/**
 * A canvas for the site's share pictures outside of a browser, with the art from the site: its
 * `art.json` says which file is which. `font`: the file of the pictures' font.
 */
export async function nodePictureTools(font: string | URL) {
  const canvas = await canvasPackage()
  if (!canvas) return undefined
  const { createCanvas, GlobalFonts, Image } = canvas
  let artList: Promise<Record<string, string>> | undefined
  const listed = () => {
    artList ??= fetched('/art.json').then(
      (answer) => answer.json() as Promise<Record<string, string>>
    )
    artList.catch(() => {
      artList = undefined
    })
    return artList
  }
  /** The art that could not be had since it was last asked */
  let missing = 0

  const tools: PictureTools = {
    canvas: (width, height) =>
      createCanvas(width, height) as unknown as HTMLCanvasElement,
    async image(src) {
      try {
        const name = /^art:(.*)/.exec(src)?.[1]
        const file = name && (await listed())[name]
        if (name && !file) throw new Error(`no ${name}`)
        const image = new Image()
        image.src = Buffer.from(
          await (await fetched(file ? `/${file}` : src)).arrayBuffer()
        )
        await image.decode()
        return image as unknown as HTMLImageElement
      } catch {
        missing++
        return undefined
      }
    },
    async font() {
      GlobalFonts.register(await readFile(font), 'Inter', {
        weight: '100 900',
      })
    },
  }
  return {
    tools,
    createCanvas,
    missed() {
      const count = missing
      missing = 0
      return count
    },
  }
}
