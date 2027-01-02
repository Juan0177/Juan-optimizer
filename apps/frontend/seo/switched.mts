/**
 * The parts of a page that are other numbers in another fight (settings.ts). The page has them for
 * the usual one, and for all of them there is a file beside it that its script reads once another
 * is chosen (fight.js). Every fight's are drawn by the same code.
 */
import { gzipSync } from 'node:zlib'
import type { Site } from './parts.mts'
import { SETTINGS, type Setting } from './settings'
import { spaced } from './shell.mts'

const [OPEN, CLOSE] = ['<!--[-->', '<!--]-->']
/** Marks what of a page is such a part: between comments, so that nothing else about it changes */
export const numbers = (html: string) => `${OPEN}${html}${CLOSE}`

const partsOf = (body: string) =>
  body
    .split(OPEN)
    .slice(1)
    .map((part) => part.slice(0, part.indexOf(CLOSE)))

/** What the file has, compressed: each line of the parts once, and for each fight which ones they are */
export interface Packed {
  lines: string[]
  fights: Record<Setting, number[][]>
}

/** Without its numbers: the same line in another fight is next to it, which compresses well */
const kindOf = (line: string) => line.replace(/\d+(\.\d+)?/g, '')

export function pack(bodies: Record<Setting, string>): Packed {
  const parts = Object.entries(bodies).map(
    ([setting, body]) =>
      [setting, partsOf(body).map((part) => part.split('\n'))] as const
  )
  const counts = new Set(parts.map(([, each]) => each.length))
  if (counts.size > 1)
    throw new Error('[seo-pages] a page has other parts in another fight')
  const lines = [...new Set(parts.flatMap(([, each]) => each.flat()))]
    .map((line) => [kindOf(line), line] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, line]) => line)
  const at = new Map(lines.map((line, i) => [line, i]))
  return {
    lines,
    fights: Object.fromEntries(
      parts.map(([setting, each]) => [
        setting,
        each.map((part) => part.map((line) => at.get(line)!)),
      ])
    ) as Packed['fights'],
  }
}

/** Where the file is, from the page's folder */
export const NUMBERS_FILE = 'numbers.bin'
/** A page, and the file beside it */
export interface SwitchedPage {
  html: string
  numbers: Uint8Array
}

/** `render`: a page's body from the site's numbers in a fight. The rest of it is the usual one's */
export function switched(
  site: Site,
  render: (site: Site) => string,
  page: (parts: { body: string; drawn: string }) => string
): SwitchedPage {
  const bodies = Object.fromEntries(
    SETTINGS.map((setting) => [
      setting,
      spaced(render({ ...site, data: site.fights[setting] })),
    ])
  ) as Record<Setting, string>
  const all = Object.values(bodies)
  return {
    html: page({ body: all[0]!, drawn: all.join('\n') }),
    numbers: gzipSync(JSON.stringify(pack(bodies)), { level: 9 }),
  }
}
