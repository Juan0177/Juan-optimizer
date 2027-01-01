/** `/guides/`: everyone's page, the newest first, with what they play and wear in their best team */
// biome-ignore lint/style/noRestrictedImports: build-time Node code, in the order of the app's character picker
import * as release from '../../../libs/gi/ui/src/components/character/characterRelease'
import { bestBuild, rolesOf } from './characterTeams.mts'
import { ENGLISH, type Language, readGameText } from './language.mts'
import { icon } from './markup'
import {
  alsoCalled,
  at,
  filters,
  type Site,
  setTiles,
  tipsOf,
  type View,
  viewIn,
  weaponTile,
} from './parts.mts'
import { ELEMENTS, esc, GUIDES_PATH, page } from './shell.mts'
import type { SiteCharacter } from './teams.mts'
import { fill } from './texts'

const WEAPON_TYPES = ['sword', 'claymore', 'polearm', 'bow', 'catalyst']
const RARITIES = [5, 4]
const ROLES = ['dps', 'subDps', 'support'] as const

type Released = keyof typeof release.characterRelease
const releaseOf = ({ key }: SiteCharacter) =>
  release.characterRelease[key as Released]
const newestFirst = (a: SiteCharacter, b: SiteCharacter) =>
  release.compareRelease(a.key as Released, b.key as Released, false) ||
  b.rarity - a.rarity ||
  a.name.localeCompare(b.name)

const KINDS = {
  DPS: 'dps',
  'sub-DPS': 'subDps',
  driver: 'driver',
  support: 'support',
} as const

/** As many of the cards as a phone's first screen has: their pictures come before all others */
const FIRST = 8

function card(view: View, character: SiteCharacter, i: number) {
  const { language, to, data, art } = view
  const { elements, weapons, builds: t } = language.texts
  const { key, name, path, element, weaponType, rarity, isUpcoming } = character
  const kinds = rolesOf(name, data).map(({ kind }) => KINDS[kind])
  const best = bestBuild(name, data)
  const banner = art.namecard(key)
  const isOfType = (type: string): type is keyof typeof weapons.types =>
    type in weapons.types
  const gear = best && [best.weapon.weapon, best.sets.sets]
  const has = [
    elements[element],
    isOfType(weaponType) ? weapons.types[weaponType] : '',
    ...(language === ENGLISH
      ? []
      : [ENGLISH.texts.elements[element], ...(gear ?? [])]),
  ]
  // (who is on the field for the reactions is found as a DPS: the team is built around them)
  const roles = kinds.map((kind) => (kind === 'driver' ? 'dps' : kind))
  const loading = `${i < FIRST ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"`
  return `<li class="${element}" data-is="${[element, weaponType, rarity, ...roles].join(' ')}" data-also="${alsoCalled(view, [name])}" data-has="${esc(has.join(' '))}"><a href="${to(path)}">${banner ? `<img class="banner" src="${to(banner)}" alt="" ${loading} />` : ''}<img class="face" src="${to(art.face(key))}" alt="" width="104" height="104" ${loading} />
<span><b>${icon(element, elements[element])}<span>${esc(language.character(name))}</span></b>
<small>${kinds.map((kind) => t.roles[kind]).join(' · ')}</small>
${best ? `<span class="wearing">${weaponTile(view, { name: best.weapon.weapon, refinement: best.weapon.refinement }, 34, language.weapon)}${setTiles(view, best.sets.sets, 34, language.setName)}</span>` : ''}</span>
<i${isUpcoming ? ' class="beta"' : ''}>${releaseOf(character)}${isUpcoming ? ' <span>beta</span>' : ''}</i></a></li>`
}

export function hubPage(site: Site, language: Language) {
  const { opts, data, characters, art } = site
  const view = viewIn(site, language)
  const { texts } = language
  const { builds: t, elements, weapons, words, shell } = texts
  const { game } = data
  const { picker } = readGameText<{ picker: Record<string, string> }>(
    'page_character',
    language.code
  )
  const { sortMap } = readGameText<{ sortMap: Record<string, string> }>(
    'ui',
    language.code
  )
  const body = `<section class="opening plain short">
<h1>${esc(t.short)}</h1>
</section>
${filters(view, {
  none: picker.noResults,
  clear: picker.clear,
  groups: [
    {
      name: picker.element,
      options: ELEMENTS.map((element) => ({
        is: element,
        name: elements[element],
        shown: icon(element),
        kind: element,
      })),
    },
    {
      name: words.weapon,
      options: WEAPON_TYPES.map((type) => ({
        is: type,
        name: weapons.types[type as keyof typeof weapons.types],
        shown: `<img src="${at(view, art.weaponType(type))}" alt="" width="23" height="23" />`,
      })),
    },
    {
      name: sortMap.rarity,
      options: RARITIES.map((stars) => ({
        is: String(stars),
        name: fill(picker.rarity, { count: stars }),
        shown: `${stars}★`,
        kind: `stars${stars}`,
      })),
    },
    {
      name: t.role,
      options: ROLES.map((role) => ({ is: role, shown: t.roles[role] })),
    },
  ],
})}
<ul class="everyone">
${[...characters]
  .sort(newestFirst)
  .map((each, i) => card(view, each, i))
  .join('\n')}
</ul>`
  return page({
    opts,
    path: GUIDES_PATH,
    language,
    title: fill(t.title, { game }),
    description: fill(t.description, { game }),
    body,
    tips: tipsOf(view),
    dateModified: data.generated,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: shell.builds, path: GUIDES_PATH },
    ],
  })
}
