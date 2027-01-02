/** What the static pages show the same way everywhere: faces, gear, bars, teams and rotations */
import type { Art } from './art.mts'
import { ENGLISH, type Language } from './language.mts'
import { bar, icon, rotationTurns, tile, tilesOfSets } from './markup'
import type { Setting } from './settings'
import { esc, fmtInt, type Options, readJson, scriptTag } from './shell.mts'
import {
  NICKNAMES,
  names,
  type SiteCharacter,
  shortName,
  type Team,
  type TeamMember,
  type Teams,
  teamLabel,
  teamName,
  teamPath,
  teamsWith,
} from './teams.mts'

export { bar, beside, icon, mainStats } from './markup'

/** The site as its pages see it */
export interface Site {
  opts: Options
  /** The numbers of the usual fight, or of the one a page is drawn for (switched.mts) */
  data: Teams
  /** …and of each of them */
  fights: Record<Setting, Teams>
  characters: readonly SiteCharacter[]
  art: Art
  /** The file with all about the weapons and artifact sets in a language (gearTips.mts) */
  tips: (language: Language) => string
}
/** …from one page: in its language, with addresses as they are from there */
export interface View extends Site {
  language: Language
  to: (path: string) => string
}

export const viewIn = (site: Site, language: Language): View => ({
  ...site,
  language,
  to: language.to,
})
/** From a page in English, `depth` folders below the site's root */
export const viewAt = (site: Site, depth: number): View => ({
  ...site,
  language: ENGLISH,
  to: (path) => `${'../'.repeat(depth)}${path}`,
})

export function characterOf({ characters }: Site, name: string) {
  const character = characters.find((each) => each.name === name)
  if (!character) throw new Error(`[seo-pages] ${name} has no page`)
  return character
}

/** …for `page()`, from a page that shows some of them */
export const tipsOf = (view: View) => view.to(view.tips(view.language))

/** A picture's address, from the page */
export const at = ({ to }: View, address: string) =>
  address.startsWith('data:') ? address : to(address)

/** The class that gives what is in it a character's color */
export const colorOf = (site: Site, name: string) =>
  characterOf(site, name).element

interface Shown {
  /** In pixels of the page */
  size: number
  /** Whether a text beside it has the name */
  isNamed?: boolean
}

export const face = (
  view: View,
  name: string,
  { size, isNamed = false }: Shown
) => {
  const { key, rarity } = characterOf(view, name)
  return tile(
    { icon: view.to(view.art.face(key)), rarity },
    size,
    isNamed ? '' : view.language.character(name)
  )
}

const stats = readJson('engine/packages/data/stats/src/allStat_gen.json')
const rarities = {
  weapon: new Map<string, number>(),
  set: new Map<string, number>(),
}
const keysOf = (file: string): Record<string, string> =>
  readJson(`libs/gi/dm-localization/assets/locales/en/${file}_gen.json`)
for (const [key, name] of Object.entries(keysOf('weaponNames')))
  rarities.weapon.set(name, stats.weapon.data[key]?.rarity ?? 5)
for (const [key, name] of Object.entries(keysOf('artifactNames')))
  rarities.set.set(name, Math.max(...(stats.art.data[key]?.rarities ?? [5])))

export const weaponRarity = (name: string) => rarities.weapon.get(name) ?? 5
export const setRarity = (name: string) => rarities.set.get(name) ?? 5

/** `nameOf`: where no text beside it has the name */
export const weaponTile = (
  view: View,
  { name, refinement }: { name: string; refinement: number },
  size: number,
  nameOf = (_: string) => ''
) =>
  tile(
    {
      icon: view.to(view.art.weapon(name)),
      rarity: weaponRarity(name),
      gear: `${name} R${refinement}`,
    },
    size,
    nameOf(name)
  )

export const setTiles = (
  view: View,
  sets: string,
  size: number,
  nameOf?: (name: string) => string
) =>
  tilesOfSets(
    sets,
    size,
    (name) => ({
      icon: view.to(view.art.set(name)),
      rarity: setRarity(name),
    }),
    nameOf
  )

/** The team's faces, each with its share of the damage */
export const crew = (view: View, team: Team, size: number) =>
  `<span class="crew">${team.members
    .map(
      ({ character, sharePercent }) =>
        `<span>${face(view, character, { size })}<small>${view.language.percent(Math.round(sharePercent))}</small></span>`
    )
    .join('')}</span>`

/** Teams as the rows of a table: who is in them, what players call them, how much they do */
export function teamRows(
  view: View,
  teams: readonly Team[],
  {
    /** The bars are parts of this, usually the most of them */
    most = Math.max(...teams.map(({ dps }) => dps)),
    /** Their numbers, where they are numbered */
    rank = (_, i) => i + 1,
    isRanked = true,
    /** More cells before the DPS */
    cells = () => '',
    below = () => '',
  }: {
    most?: number
    rank?: (team: Team, index: number) => number
    isRanked?: boolean
    cells?: (team: Team) => string
    below?: (team: Team) => string
  } = {}
) {
  const { language, to } = view
  return teams
    .map((team, i) => {
      return `<tr data-also="${alsoCalled(view, names(team))}">${isRanked ? `<td class="r">${rank(team, i)}</td>` : ''}<td class="who"><a href="${to(teamPath(team))}">${crew(view, team, 48)}<span><b>${esc(teamLabel(team, language))}</b><small>${esc(teamName(team, language))}</small>${below(team)}</span></a></td>${cells(team)}<td class="n"><b>${fmtInt(team.dps)}</b>${bar((team.dps / most) * 100)}</td></tr>`
    })
    .join('\n')
}

export const allTeamsWith = ({ to, data }: View, name: string) =>
  `<a href="${to(teamsWith(name))}">All ${data.teams.filter((team) => names(team).includes(name)).length} teams with ${esc(name)}</a>`

export const rotationView = (
  view: View,
  members: readonly string[],
  rotation: string
) =>
  rotationTurns(
    rotation,
    members.map((name) => ({
      name: shortName(name),
      also: [name],
      element: colorOf(view, name),
      face: face(view, name, { size: 36, isNamed: true }),
    }))
  )

/** What else a search in a page in the language finds those with: their English names, and nicknames */
export const alsoCalled = ({ language }: View, characters: readonly string[]) =>
  esc(
    characters
      .flatMap((name) => [
        ...(language === ENGLISH ? [] : [name]),
        ...(NICKNAMES[name] ?? []),
      ])
      .join(' ')
  )

const FIND = scriptTag('find.js')
const findField = ({ language: { texts } }: View, end = '') =>
  `<label class="find">${icon('search')}<input type="search" placeholder="${esc(texts.live.searchCharacters)}" aria-label="${esc(texts.live.searchCharacters)}" autocomplete="off" enterkeyhint="search" />${end}</label>`
/** A field that leaves only the rows with `data-also` that have what is typed in them; `before`: links */
export const finder = (view: View, before = '') =>
  `<div class="tools" id="find">${before}${findField(view)}
<p class="nobody" role="status" hidden>${esc(view.language.texts.live.nobody)}</p></div>
${FIND}`

interface FilterGroup {
  name: string
  options: {
    /** One of the words in the rows' `data-is` */
    is: string
    /** As HTML */
    shown: string
    /** Where what is shown does not say it */
    name?: string
    /** Its color */
    kind?: string
  }[]
}
/** …and with buttons that leave only those that are one of what is pressed in each group */
export const filters = (
  view: View,
  {
    groups,
    none,
    clear,
  }: { groups: FilterGroup[]; none: string; clear: string }
) =>
  `<div class="tools filters">${findField(view, '<output></output><kbd>/</kbd>')}
${groups
  .map(
    ({ name, options }) =>
      `<div role="group" aria-label="${esc(name)}">${options.map(({ is, shown, name: title, kind }) => `<button type="button"${kind ? ` class="${kind}"` : ''} aria-pressed="false" data-only="${is}"${title ? ` title="${esc(title)}" aria-label="${esc(title)}"` : ''}>${shown}</button>`).join('')}</div>`
  )
  .join('\n')}
<button type="button" class="clear" title="${esc(clear)}" aria-label="${esc(clear)}" disabled>${icon('reset')}</button></div>
<p class="nobody" role="status" hidden>${esc(none)}</p>
${FIND}`

/** Someone in a cell with many: their face, what players call them, and what is said of them there */
export function user(view: View, { name, path }: SiteCharacter, below: string) {
  const { language, to } = view
  const own = language.character(name)
  return `<a href="${to(path)}" title="${esc(own)}">${face(view, name, { size: 44, isNamed: true })}${below && `<small>${below}</small>`}<span>${esc(own === name ? shortName(name) : own)}</span></a>`
}

/** One character as a tile that leads to their page */
export const characterTile = (view: View, { name, path }: SiteCharacter) =>
  `<a class="person" href="${view.to(path)}">${face(view, name, { size: 72, isNamed: true })}<span>${esc(view.language.character(name))}</span></a>`

export const characterTiles = (
  view: View,
  characters: readonly SiteCharacter[]
) =>
  `<ul class="people">${characters.map((each) => `<li data-also="${alsoCalled(view, [each.name])}">${characterTile(view, each)}</li>`).join('')}</ul>`

/** The splash art of a page's character, wide */
export function splash(view: View, name: string) {
  const { key } = characterOf(view, name)
  const { small, large, phone, face: at } = view.art.splash(key)
  // (the picture is about 1.8 times as wide as its place, which is to have the face in its middle)
  const x = Math.min(1, Math.max(0, (1.8 * at[0] - 0.5) / 0.8))
  // (its height on a phone is 80% of the width up to there: pages.css)
  return `<picture class="splash"><source media="(max-width:525px)" srcset="${view.to(phone)}" /><img src="${view.to(small)}" srcset="${view.to(small)} 1024w, ${view.to(large)} 2048w" sizes="(max-width:800px) 840px, 1000px" alt="${esc(view.language.character(name))}" width="1024" height="512" fetchpriority="high" style="object-position:${(x * 100).toFixed(0)}% 50%" /></picture>`
}

/** The splash art of a team's member, upright */
export function portrait(view: View, member: TeamMember, isFirst = true) {
  const { key } = characterOf(view, member.character)
  return `<img class="art" src="${view.to(view.art.upright(key))}" alt="" width="400" height="500" ${isFirst ? '' : 'loading="lazy" '}decoding="async" />`
}

export const withoutName = (team: Team, name: string) =>
  names(team).filter((member) => member !== name)
