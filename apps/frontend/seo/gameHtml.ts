/** The game's own texts about a talent, as HTML to read */
// biome-ignore lint/style/noRestrictedImports: build-time Node code reads the game's texts as the tools do
import type { GameText } from '../../../libs/gi/agent/src/gameText'
import { esc } from './words'

const ELEMENT = /^(?:pyro|hydro|anemo|electro|dendro|cryo|geo)$/
/** `<tooltip ns=tooltips_gen baseKey18=11420001 values=[]>` around a term the game explains */
const TERM = /ns=tooltips_gen baseKey18=(\d+)/
/** For a Traveler who is a woman, as the one in the pictures is, and for one who is a man */
const GENDERED = /\{([FM])#([^}]*)\}/g
/** What the game puts in by itself: "from {LINK#TE382}it", "at 04:00 {TIMEZONE}." */
const FILLED_IN = /\{[A-Z]+(?:#\w+)?\}|\s+\{[A-Z]+\}(?=[.,;)\s]|$)/g
const IS_SENTENCE = /[.!?]\W*$/

/** The terms of the game's glossary a text has, by their ids */
export const termsIn = (texts: unknown) =>
  new Set(
    JSON.stringify(texts)
      .match(new RegExp(TERM, 'g'))
      ?.map((term) => term.match(TERM)![1]!)
  )

interface Line {
  text: string
  isItem: boolean
}

const linesOf = (text: GameText, isItem = false): Line[] => {
  if (text === undefined) return []
  if (typeof text === 'string')
    return text
      .split(/<br\s*\/?>|\\n|\n/)
      .map((line) => ({ text: line.trim(), isItem }))
  return Object.values(text).flatMap((part) =>
    linesOf(part, isItem || Array.isArray(text))
  )
}

/** …without what it quotes (`<i>`), which can go over several lines */
function withoutQuotes(lines: readonly Line[]) {
  const rest = lines
    .map(({ text }) => text)
    .join('\n')
    .replace(/<i>[\s\S]*?<\/i>/g, (quote) => quote.replace(/[^\n]/g, ''))
    .split('\n')
  return lines.map((line, i) => ({
    ...line,
    // (a quotation mark can be left of one)
    text: /[\p{L}\p{N}]/u.test(rest[i]!) ? rest[i]! : '',
  }))
}

function inline(text: string) {
  const ends: string[] = []
  const start = (html: string, end: string) => {
    ends.push(end)
    return html
  }
  return text
    .replace(GENDERED, (_, gender, words) => (gender === 'F' ? words : ''))
    .replace(FILLED_IN, '')
    .split(/(<[^>]+>)/)
    .map((part, i) => {
      if (i % 2 === 0) return esc(part)
      const [, isEnd, name = '', rest = ''] =
        part.match(/^<(\/?)(\w+)(.*)>$/) ?? []
      if (isEnd) return ends.pop() ?? ''
      if (name === 'strong') return start('<strong>', '</strong>')
      if (ELEMENT.test(name)) return start(`<b class="${name}">`, '</b>')
      const [, term] = rest.match(TERM) ?? []
      return term
        ? start(
            `<button type="button" class="term" popovertarget="term-${term}">`,
            '</button>'
          )
        : start('', '')
    })
    .join('')
}

/** A line that is a title of what follows */
const isTitle = (text: string) =>
  /^<strong>[^<]*<\/strong>$/.test(text) &&
  !IS_SENTENCE.test(text.replace(/<[^>]+>/g, ''))

export function gameHtml(...texts: GameText[]) {
  const parts: Line[][] = [[]]
  const lines = texts.flatMap((text) => [...linesOf(text), ...linesOf('')])
  for (const line of withoutQuotes(lines))
    if (line.text) parts.at(-1)!.push(line)
    else parts.push([])
  return parts
    .filter((lines) => lines.length)
    .map(
      (lines) =>
        `<div>${lines
          .map(({ text, isItem }) => {
            if (isItem) return `<li>${inline(text)}</li>`
            return isTitle(text)
              ? `<h4>${inline(text.replace(/<[^>]+>/g, ''))}</h4>`
              : `<p>${inline(text)}</p>`
          })
          .join('')
          .replace(
            /(?:<li>.*?<\/li>)+/g,
            (items) => `<ul>${items}</ul>`
          )}</div>`
    )
    .join('\n')
}
