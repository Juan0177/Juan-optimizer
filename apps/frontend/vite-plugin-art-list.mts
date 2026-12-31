import { relative, resolve } from 'node:path'
import type { Plugin } from 'vite'

const LIBS = resolve(import.meta.dirname, '../../libs/gi')
const IMAGE = /\.(png|webp|jpe?g|svg)$/

/** Where the site says which of its files is which piece of art */
export const ART_LIST = 'art.json'

/** The art that share pictures are drawn with: members' faces and splash art, weapons, sets */
const DRAWN =
  /^(assets\/src\/gen\/(chars\/[^/]+\/UI_AvatarIcon_(?!Side_)|weapons\/|artifacts\/)|char-cards\/src\/(splash|splash-1024|art)\/)/

const pathOf = (file: string) =>
  relative(LIBS, file.replace(/\?.*$/, '')).replaceAll('\\', '/')

/** An image's name, however its file is called in a build: "char-cards/src/splash/HuTao" */
function artName(file: string) {
  const path = pathOf(file)
  return IMAGE.test(path) && DRAWN.test(path)
    ? path.replace(IMAGE, '')
    : undefined
}

/**
 * Writes `art.json` beside the site: the name of each piece of art that share pictures are drawn
 * with, and its file here. The MCP server draws them too, on the player's computer, and has none.
 */
export function artListPlugin(
  /** The files an image was made from (it may have been converted before it came here) */
  originalsOf: (file: string) => readonly string[]
): Plugin {
  let root = ''
  return {
    name: 'art-list',
    apply: 'build',
    configResolved(config) {
      root = config.root
    },
    generateBundle(_, bundle) {
      const files = Object.values(bundle).flatMap((output) =>
        output.type === 'asset'
          ? output.originalFileNames
              .flatMap((name) => originalsOf(resolve(root, name)))
              .flatMap((file) => {
                const name = artName(file)
                return name ? [[name, output.fileName] as const] : []
              })
          : []
      )
      if (!files.length) this.error('No art was found for art.json')
      this.emitFile({
        type: 'asset',
        fileName: ART_LIST,
        source: JSON.stringify(
          Object.fromEntries(files.sort(([a], [b]) => (a < b ? -1 : 1)))
        ),
      })
    },
  }
}

/** Imports art as its name in the site's `art.json` instead of as a file; other images as none */
export const artNamesPlugin = (): Plugin => ({
  name: 'art-names',
  enforce: 'pre',
  load(id) {
    const path = pathOf(id)
    if (path.startsWith('..') || !IMAGE.test(path)) return undefined
    const name = artName(id)
    return `export default ${JSON.stringify(name ? `art:${name}` : '')}`
  },
})
