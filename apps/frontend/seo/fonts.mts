/**
 * The headings' font: that of the site's wordmark, for the languages it has the letters of. It is PT
 * Serif Bold with only these letters, under another name, as its license asks (fonts/OFL.txt).
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const FAMILY = 'Stellar Serif'
const PARTS = {
  latin: 'U+0000-02FF,U+2000-206F,U+2212',
  cyrillic: 'U+0301,U+0400-045F,U+0490-0491,U+2116',
}
type Part = keyof typeof PARTS

const fonts = Object.keys(PARTS).map((part) => {
  const name = `StellarSerif-Bold-${part}`
  const source = readFileSync(
    resolve(import.meta.dirname, `fonts/${name}.woff2`)
  )
  const hash = createHash('sha1').update(source).digest('hex').slice(0, 8)
  return {
    part: part as Part,
    file: `assets/${name}-${hash}.woff2`,
    source,
  }
})

/** By address, from the site's root */
export const fontFiles = (): [string, Uint8Array][] =>
  fonts.map(({ file, source }) => [file, source])

const partOf = (lang: string): Part | undefined => {
  if (/^(ja|ko|zh|th|vi|ar)/.test(lang)) return undefined
  return /^(ru|uk)/.test(lang) ? 'cyrillic' : 'latin'
}

/** For a page's head; `up` leads from the page to the site's root */
export function fontTags(lang: string, up: string) {
  const first = partOf(lang)
  if (!first) return ''
  const faces = fonts.map(
    ({ part, file }) =>
      `@font-face{font-family:"${FAMILY}";font-weight:700;font-display:swap;src:url(${up}${file}) format("woff2");unicode-range:${PARTS[part]}}`
  )
  const { file } = fonts.find(({ part }) => part === first)!
  return `<link rel="preload" as="font" type="font/woff2" href="${up}${file}" crossorigin />
<style>${faces.join('')}</style>
`
}
