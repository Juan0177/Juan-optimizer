import type { PageData, PageWords } from '../../seo/pageData'
import { fill } from '../../seo/texts'
import {
  elements,
  words as general,
  legend,
  live,
} from '../../seo/texts/en.json'
import { decimal, pct, setsText, shortStat, stat } from '../../seo/words'
import type { Energy } from './result'

type Name = (name: string) => string

/** What the calculator says, and how it calls what the engine names in English */
export interface Words
  extends Pick<PageWords, 'live' | 'legend' | 'elements' | 'enemy'> {
  /** "C2", "R1" */
  constellation: (count: number) => string
  refinement: (count: number) => string
  percent: (n: number) => string
  /** How much of it they have, and need where that is more than everyone has */
  energy: (energy: Energy) => string
  stat: Name
  /** "EM", "Pyro" */
  shortStat: Name
  weapon: Name
  sets: (sets: Record<string, number>) => string
  /** A sentence of the engine */
  said: Name
}

const asIs: Name = (name) => name

const energyIn =
  ({ live, percent }: Pick<Words, 'live' | 'percent'>) =>
  ({ has, needs }: Energy) => {
    if (has === undefined) return ''
    return typeof needs === 'number' && needs > 100
      ? fill(live.needs, { has: percent(has), needs: percent(needs) })
      : percent(has)
  }

export const ENGLISH: Words = {
  live,
  legend,
  elements,
  enemy: general.enemy,
  constellation: (count) => fill(general.constellation, { count }),
  refinement: (count) => fill(general.refinement, { count }),
  percent: pct,
  energy: energyIn({ live, percent: pct }),
  stat,
  shortStat,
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
export function wordsOf({ words, characters, weapons, sets }: PageData): Words {
  if (!words) return ENGLISH
  const { live, stats, shortStats } = words
  const percent = (n: number) => fill(words.percent, { value: decimal(n) })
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
    percent,
    energy: energyIn({ live, percent }),
    stat: (key) => stats[key] ?? key,
    shortStat: (key) => shortStats[key] ?? key,
    weapon: own,
    sets: (worn) =>
      setsText(
        Object.fromEntries(
          Object.entries(worn).map(([name, count]) => [
            sets[name]?.own ?? name,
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
