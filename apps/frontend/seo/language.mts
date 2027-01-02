/**
 * The languages the pages of numbers are in (`isInEveryLanguage`): `/genshin-dps-ranking/` in English,
 * `/ja/genshin-dps-ranking/` in Japanese. Our texts are in texts/, what the game names is in its own
 * words. All other pages are in English only.
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  ARTIFACTS_PATH,
  CALCULATOR_PATH,
  ENERGY_PATH,
  folderOf,
  GUIDES_PATH,
  NUMBER_PATHS,
  RANKING_PATH,
  TEAMS_PATH,
  WEAPONS_PATH,
} from './paths'
import type { SiteCharacter } from './teams.mts'
import { fill, LINK, type Texts, type Values } from './texts'
import { decimal, esc, STAT_NAMES } from './words'

/** `code`: what the app calls it. `lang`: browsers, search engines and our addresses */
export const LANGUAGES = [
  { code: 'en', lang: 'en', name: 'English' },
  { code: 'ar', lang: 'ar', name: 'العربية' },
  { code: 'de', lang: 'de', name: 'Deutsch' },
  { code: 'es', lang: 'es', name: 'Español' },
  { code: 'fr', lang: 'fr', name: 'Français' },
  { code: 'id', lang: 'id', name: 'Bahasa Indonesia' },
  { code: 'it', lang: 'it', name: 'Italiano' },
  { code: 'ja', lang: 'ja', name: '日本語' },
  { code: 'ko', lang: 'ko', name: '한국어' },
  { code: 'pl', lang: 'pl', name: 'Polski' },
  { code: 'pt', lang: 'pt', name: 'Português' },
  { code: 'ru', lang: 'ru', name: 'Русский' },
  { code: 'th', lang: 'th', name: 'ภาษาไทย' },
  { code: 'tr', lang: 'tr', name: 'Türkçe' },
  { code: 'uk', lang: 'uk', name: 'Українська' },
  { code: 'vi', lang: 'vi', name: 'Tiếng Việt' },
  { code: 'chs', lang: 'zh-Hans', name: '简体中文' },
  { code: 'cht', lang: 'zh-Hant', name: '繁體中文' },
] as const
type Known = (typeof LANGUAGES)[number]

/** Those in every language: the home page and the pages of numbers */
export const PAGES = ['', ...NUMBER_PATHS]
export const isInEveryLanguage = (path: string) =>
  PAGES.includes(path.replace(/[?#].*/, ''))

/** Links to a page's versions in all languages, for search engines */
export const alternates = (site: string, path: string) =>
  [...LANGUAGES, undefined].map(
    (known) =>
      `<link rel="alternate" hreflang="${known?.lang ?? 'x-default'}" href="${site}${known ? folderOf(known.lang) : ''}${path}" />`
  )

type Plural = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }

export interface Language {
  /** What the app calls it */
  code: string
  lang: string
  /** Where its pages are, from the site's root: `''` for English, `'ja/'` */
  folder: string
  texts: Texts
  /** What the app calls these pages */
  guides: string
  /** As HTML. `links`: the addresses for the words in `<0>`, `<1>`… */
  html: (
    text: string | Plural,
    values?: Values,
    links?: readonly string[]
  ) => string
  /** "A, B and C" */
  list: (items: readonly string[]) => string
  /** "A, B, C" */
  row: (items: readonly string[]) => string
  /** The game's names, from the English ones this site has */
  character: (name: string) => string
  weapon: (name: string) => string
  setName: (name: string) => string
  /** …of "4 Emblem of Severed Fate" and "2 Gladiator's Finale + 2 Shimenawa's Reminiscence" */
  sets: (sets: string) => string
  /** …of "ER / Pyro / CRIT Rate" */
  mainStats: (stats: string) => string
  /** By their keys, as "enerRech_" */
  stats: Record<string, string>
  /** "C2" and "R1", as players of the language write them */
  constellation: (count: number) => string
  refinement: (count: number) => string
  percent: (n: number) => string
  /** From a page in this language to another page, in this language too where it is */
  to: (path: string) => string
}

const ROOT = resolve(import.meta.dirname, '../../..')
const readJson = (file: string) =>
  JSON.parse(readFileSync(resolve(ROOT, file), 'utf8'))
/** `code`: the app's for the language */
export const readTexts = (code: string): Texts =>
  readJson(`apps/frontend/seo/texts/${code}.json`)

/** What the links to the pages of numbers say */
export const numberLinks = ({ shell }: Texts) =>
  [
    [GUIDES_PATH, shell.builds],
    [TEAMS_PATH, shell.teams],
    [RANKING_PATH, shell.ranking],
    [WEAPONS_PATH, shell.weapons],
    [ARTIFACTS_PATH, shell.artifacts],
    [ENERGY_PATH, shell.energy],
    [CALCULATOR_PATH, shell.calculator],
  ] as const

/**
 * The game's words in a language, by their keys. Of one the game does not have: our own file, else
 * none (its players know them in English).
 */
export function readGameText<Text = Record<string, string>>(
  file: string,
  code: string
): Text {
  const own = ['dm-localization', 'localization']
    .map((lib) => `libs/gi/${lib}/assets/locales/${code}/${file}.json`)
    .find((path) => existsSync(resolve(ROOT, path)))
  return own ? readJson(own) : ({} as Text)
}

/** The game's word in the language, by its English one */
function gameNames(file: string, code: string) {
  const [english, own] = ['en', code].map((each) => readGameText(file, each))
  return new Map(
    Object.entries(english!).map(([key, name]) => [name, own![key] ?? name])
  )
}

const namesFrom = (names: Map<string, string>) => (name: string) => {
  const own = names.get(name)
  if (!own) throw new Error(`[seo-pages] no name in the language: ${name}`)
  return own
}

const asIs = (name: string) => name

function createLanguage(
  { code, lang }: Known,
  names: Pick<
    Language,
    'character' | 'weapon' | 'setName' | 'sets' | 'mainStats' | 'stats'
  >
): Language {
  const folder = folderOf(lang)
  const rules = new Intl.PluralRules(lang)
  // (without a comma before "and")
  const lists = new Intl.ListFormat(lang === 'en' ? 'en-GB' : lang)
  const comma = /^(ja|zh)/.test(lang) ? '、' : lang === 'ar' ? '، ' : ', '
  const texts = readTexts(code)
  return {
    ...names,
    code,
    lang,
    folder,
    texts,
    guides: readGameText<{ tabs: { guides: string } }>('ui', code).tabs.guides,
    constellation: (count) => fill(texts.words.constellation, { count }),
    refinement: (count) => fill(texts.words.refinement, { count }),
    percent: (n) => fill(texts.words.percent, { value: decimal(n) }),
    html(text, values = {}, links = []) {
      const form =
        typeof text === 'string'
          ? text
          : (text[rules.select(Number(values['count']))] ?? text.other)
      const escaped = Object.fromEntries(
        Object.entries(values).map(([name, value]) => [
          name,
          esc(String(value)),
        ])
      )
      return fill(form, escaped).replace(
        new RegExp(LINK, 'g'),
        (_, i: string, words: string) =>
          `<a href="${esc(links[Number(i)]!)}">${words}</a>`
      )
    },
    list: (items) => lists.format(items),
    row: (items) => items.join(comma),
    to: (path) =>
      `${folder ? '../../' : '../'}${isInEveryLanguage(path) ? folder : ''}${path}`,
  }
}

const [english, ...others] = LANGUAGES
export const ENGLISH = createLanguage(english, {
  character: asIs,
  weapon: asIs,
  setName: asIs,
  sets: asIs,
  mainStats: asIs,
  stats: STAT_NAMES,
})

/** All but English; `characters`: who is on the site */
export const otherLanguages = (
  characters: readonly SiteCharacter[]
): Language[] =>
  others.map((known) => {
    const { code } = known
    const { words, stats, elements } = readTexts(code)
    const [byKey, statNames] = ['charNames_gen', 'statKey_gen'].map((file) =>
      readGameText(file, code)
    )
    const setName = namesFrom(gameNames('artifactNames_gen', code))
    return createLanguage(known, {
      character: namesFrom(
        new Map(
          characters.map(({ key, name, element }) => [
            name,
            key.startsWith('Traveler')
              ? `${words.traveler} (${elements[element]})`
              : (byKey![key] ?? name),
          ])
        )
      ),
      weapon: namesFrom(gameNames('weaponNames_gen', code)),
      setName,
      sets: (sets) =>
        sets
          .split(' + ')
          .map((part) => `${part.slice(0, 2)}${setName(part.slice(2))}`)
          .join(' + '),
      mainStats: (text) =>
        text
          .split(' / ')
          .map((name) => stats[name as keyof Texts['stats']])
          .join(' / '),
      stats: Object.fromEntries(
        Object.entries(statNames!).map(([key, name]) => [
          key,
          /^(hp|atk|def)_$/.test(key) ? `${name}%` : name,
        ])
      ),
    })
  })
