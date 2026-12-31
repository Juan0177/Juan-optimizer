import type { Texts } from './texts'

/** What the calculator's page has in it for its script (made by seo/calculator.mts) */
export interface PageData {
  /** Where a namespace of the game's texts is, from the site's root */
  texts: string
  characters: PageCharacter[]
  /** By weapon type, best rarity first */
  weapons: Record<string, PageWeapon[]>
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
  sets: Record<string, string>
}

export interface PageCharacter {
  key: string
  name: string
  /** …in the page's language, where that is not English */
  own?: string
  /** What else players call them, where no part of the name gives it away */
  also?: string[]
  element: string
  rarity: number
  weapon: string
  /** The one they are usually calculated with */
  constellation: number
  /** The portrait's address, from the site's root */
  icon: string
}

export interface PageWeapon {
  name: string
  own?: string
  rarity: number
}
