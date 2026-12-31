import type { PageData, PageWords } from '../../seo/pageData'
import { fill } from '../../seo/texts'
import {
  elements,
  words as general,
  legend,
  live,
} from '../../seo/texts/en.json'
import { decimal, pct, setsText, stat } from '../../seo/words'

type Name = (name: string) => string

/** What the calculator says, and how it calls what the engine names in English */
export interface Words
  extends Pick<PageWords, 'live' | 'legend' | 'elements' | 'enemy'> {
  /** "C2", "R1" */
  constellation: (count: number) => string
  refinement: (count: number) => string
  percent: (n: number) => string
  stat: Name
  weapon: Name
  sets: (sets: Record<string, number>) => string
  /** A sentence of the engine */
  said: Name
}

const asIs: Name = (name) => name

export const ENGLISH: Words = {
  live,
  legend,
  elements,
  enemy: general.enemy,
  constellation: (count) => fill(general.constellation, { count }),
  refinement: (count) => fill(general.refinement, { count }),
  percent: pct,
  stat,
  weapon: asIs,
  sets: setsText,
  said: asIs,
}

/** The sentence a pattern as `{{0}} needs {{1}}%.` was filled in for, by what stands in its places */
function placesIn(pattern: string, sentence: string) {
  const sign = pattern.replace(/[.?()]/g, '\\$&').replace(/{{\d}}/g, '(.+)')
  return new RegExp(`^${sign}$`).exec(sentence)?.slice(1)
}

/** Those of the page, which has its language's */
export function wordsOf({ words, characters, weapons }: PageData): Words {
  if (!words) return ENGLISH
  const { live, stats, sets } = words
  const names = new Map(
    [...characters, ...Object.values(weapons).flat()].map(
      ({ name, own = name }) => [name, own]
    )
  )
  const own: Name = (name) => names.get(name) ?? name
  return {
    ...words,
    constellation: (count) => fill(words.constellation, { count }),
    refinement: (count) => fill(words.refinement, { count }),
    percent: (n) => fill(words.percent, { value: decimal(n) }),
    stat: (key) => stats[key] ?? key,
    weapon: own,
    sets: (worn) =>
      setsText(
        Object.fromEntries(
          Object.entries(worn).map(([name, count]) => [
            sets[name] ?? name,
            count,
          ])
        )
      ),
    said(sentence) {
      for (const [english, translated] of Object.entries(live.said)) {
        const places = placesIn(english, sentence)
        if (places)
          return fill(
            translated,
            Object.fromEntries(places.map((place, i) => [i, own(place)]))
          )
      }
      return sentence
    },
  }
}
