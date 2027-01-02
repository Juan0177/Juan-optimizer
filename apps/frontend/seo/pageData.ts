import type { Picture } from './markup'
import type { Texts } from './texts'

/** The event on the page's document with each answer, for the counts (seo/count.ts) */
export const CALCULATED = 'stellar-calculated'

/** What the calculator's page has in it for its script (made by seo/calculator.mts) */
export interface PageData {
  /** Where a namespace of the game's texts is, from the site's root */
  texts: string
  characters: PageCharacter[]
  /** By weapon type, best rarity first */
  weapons: Record<string, PageWeapon[]>
  /** By their English names */
  sets: Record<string, PageSet>
  /** On a page that is not in English */
  words?: PageWords
}

/** What the script says in the page's language, and the game's names there: by the English ones */
export interface PageWords {
  live: Texts['live']
  legend: Texts['legend']
  elements: Record<string, string>
  enemy: string
  /** "C{{count}}" and "R{{count}}" */
  constellation: string
  refinement: string
  percent: string
  /** By their keys, e.g. "enerRech_" */
  stats: Record<string, string>
  /** …and as short as main stats are written */
  shortStats: Record<string, string>
}

export interface PageCharacter {
  key: string
  name: string
  /** …in the page's language, where that is not English */
  own?: string
  /** …and as short as players say it, in English: "Kazuha" */
  short?: string
  /** What else players call them, where no part of the name gives it away */
  also?: string[]
  element: string
  rarity: number
  weapon: string
  /** The one they are usually calculated with */
  constellation: number
  /** Their page's address, from the site's root, as all here are */
  page: string
  /** The portrait */
  icon: string
  /** The splash art, cut upright */
  art?: string
}

export interface PageWeapon extends Picture {
  name: string
  own?: string
}
export interface PageSet extends Picture {
  own?: string
}
