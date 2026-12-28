import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { i18n } from './i18n'

/** English sentence, with {{0}}, {{1}}… where the engine fills something in → its translation */
type SimTexts = Record<string, string>

const FILLED = /\{\{(\d+)\}\}/

interface Pattern {
  test: RegExp
  text: string
  /** How many of its characters are fixed: of two that fit, the more exact one is meant */
  fixed: number
}
interface Reader {
  texts: SimTexts
  patterns: Pattern[]
  read: Map<string, string>
}
const readers = new WeakMap<SimTexts, Reader>()

function readerOf(texts: SimTexts): Reader {
  let reader = readers.get(texts)
  if (!reader) {
    const patterns = Object.entries(texts).flatMap(([english, text]) => {
      const parts = english.split(FILLED)
      if (parts.length < 2) return []
      const literal = parts.filter((_, i) => i % 2 === 0)
      const source = literal
        .map((s) => s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'))
        .join('([\\s\\S]*?)')
      return [
        {
          test: new RegExp(`^${source}$`),
          text,
          fixed: literal.join('').length,
        },
      ]
    })
    patterns.sort((a, b) => b.fixed - a.fixed)
    reader = { texts, patterns, read: new Map() }
    readers.set(texts, reader)
  }
  return reader
}

/**
 * A sentence of the engine (English) in the texts' language: what it fills in (a character, another
 * sentence) is put in that language too, with `name` for a character's key. As it is when it has no
 * translation.
 */
export function translateSimText(
  message: string,
  texts: SimTexts | undefined,
  name: (word: string) => string = (word) => word
): string {
  if (!texts || !message) return message
  const reader = readerOf(texts)
  const known = reader.read.get(message)
  if (known !== undefined) return known
  let text = message in texts ? texts[message] : undefined
  if (text === undefined)
    for (const pattern of reader.patterns) {
      const found = pattern.test.exec(message)
      if (!found) continue
      text = pattern.text.replace(/\{\{(\d+)\}\}/g, (_, k) => {
        const value = found[Number(k) + 1] ?? ''
        return value === message ? value : translateSimText(value, texts, name)
      })
      break
    }
  const result = text ?? name(message)
  if (reader.read.size > 2000) reader.read.clear()
  if (i18n.hasLoadedNamespace('charNames_gen')) reader.read.set(message, result)
  return result
}

const characterName = (word: string) =>
  /^[A-Z][A-Za-z]+$/.test(word)
    ? i18n.t(`charNames_gen:${word}`, { defaultValue: word })
    : word

/** The simulator's, the parser's and the optimizers' sentences in the site's language */
export const simText = (message: string): string =>
  i18n.language === 'en'
    ? message
    : translateSimText(
        message,
        i18n.getResourceBundle(i18n.language, 'simText'),
        characterName
      )

/** `simText`, for a component: its texts are loaded, and it draws again when they are there */
export function useSimText() {
  useTranslation(['simText', 'charNames_gen'], {
    useSuspense: false,
  })
  const loaded = i18n.getResourceBundle?.(i18n.language, 'simText')
  return useCallback((message: string) => simText(message), [loaded])
}
