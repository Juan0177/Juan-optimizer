import type { PostProcessorModule } from 'i18next'
import { isRightToLeft } from './siteLanguage'

const ARABIC = /[\u0600-\u06ff]/
const LETTER = /\p{L}/u
const RIGHT_TO_LEFT_MARK = '\u200f'
/** Keeps what is between them together, from left to right */
const [ISOLATE, END_ISOLATE] = ['\u2066', '\u2069']

/** Does the arrow at `at` stand in words read from left to right (`N1 → C2`)? */
function isInLatin(text: string, at: number) {
  const before = text.slice(0, at).match(/\p{L}/gu)?.at(-1)
  if (!before || ARABIC.test(before)) return false
  const after = text.slice(at + 1).match(/[\p{L}\d]/u)?.[0]
  return !!after && !ARABIC.test(after)
}

/**
 * A sentence of a language written from right to left, for a browser to lay out as it is meant:
 * also one that begins with a Latin name, with its arrows the way it is read, and with the sign of
 * `+20%` on the number's left. (The page gives each element the direction of its first letter.)
 */
export function layRightToLeft(text: string) {
  if (!ARABIC.test(text)) return text
  const laid = text
    .replace(/[→←]/g, (arrow, at: number) =>
      isInLatin(text, at) ? arrow : arrow === '→' ? '←' : '→'
    )
    .replace(
      /(^|[\s(:،])([+\-−±×~≈]\d[\d.,]*%?)/g,
      `$1${ISOLATE}$2${END_ISOLATE}`
    )
    // (a number after a Latin word goes with the Arabic one it counts: `Sandrone 21 ثانية`)
    .replace(
      /([a-z]\S*[\s·,:،(]+)(?=\d[\d.,]*%?\s+[\u0600-\u06ff])/gi,
      `$1${RIGHT_TO_LEFT_MARK}`
    )
  const first = LETTER.exec(text)?.[0]
  return first && ARABIC.test(first) ? laid : RIGHT_TO_LEFT_MARK + laid
}

export const rightToLeftText: PostProcessorModule = {
  type: 'postProcessor',
  name: 'rightToLeftText',
  process: (value: string, _key, options, translator) =>
    typeof value === 'string' &&
    isRightToLeft(options.lng ?? translator.language ?? '')
      ? layRightToLeft(value)
      : value,
}
