/**
 * The characters' best builds (see characterTeams.mts) the other way round, for whom each weapon
 * and artifact set is best: `/genshin-weapons/` and `/genshin-artifact-sets/`
 */
import { bestBuild } from './characterTeams.mts'
import type { GearFacts, Gear as GearFile } from './facts'
import { ENGLISH, type Language } from './language.mts'
import {
  alsoCalled,
  at,
  beside,
  finder,
  type Site,
  setTiles,
  user,
  type View,
  viewIn,
  weaponTile,
} from './parts.mts'
import {
  ARTIFACTS_PATH,
  BUILDS_PATH,
  esc,
  page,
  slugify,
  WEAPONS_PATH,
} from './shell.mts'
import { method } from './teamPages.mts'
import type { SiteCharacter, TeamMember, Teams } from './teams.mts'
import { fill } from './texts'

/** Whoever keeps less than this of their best one's team DPS (%) is left out */
const GOOD = 90
/** As many as a row names besides those it is best for */
const NAMED = 8

type RankedGear = { percentOfBest: number; missesEnergyNeeds?: boolean }
interface User {
  character: SiteCharacter
  percent: number
}
interface Gear<T> {
  gear: T
  /** those it is the best for, then those it is good for */
  best: User[]
  good: User[]
}

type Built = { character: SiteCharacter } & NonNullable<
  ReturnType<typeof bestBuild>
>
const builtCharacters = (
  data: Teams,
  characters: readonly SiteCharacter[]
): Built[] =>
  characters.flatMap((character) => {
    const best = bestBuild(character.name, data)
    return best ? [{ character, ...best }] : []
  })

/** Every weapon or set in `rankingOf` a character, with its users: the one most need comes first */
function byGear<T extends RankedGear>(
  built: Built[],
  rankingOf: (member: TeamMember) => T[],
  nameOf: (gear: T) => string
): Gear<T>[] {
  const all = new Map<string, Gear<T>>()
  for (const { character, member } of built)
    for (const [i, gear] of rankingOf(member).entries()) {
      const { percentOfBest: percent, missesEnergyNeeds } = gear
      if (i > 0 && (percent < GOOD || missesEnergyNeeds)) continue
      const entry = all.get(nameOf(gear)) ?? { gear, best: [], good: [] }
      ;(i === 0 ? entry.best : entry.good).push({ character, percent })
      all.set(nameOf(gear), entry)
    }
  for (const { good } of all.values())
    good.sort((a, b) => b.percent - a.percent)
  return [...all.values()].sort(
    (a, b) =>
      b.best.length - a.best.length ||
      b.good.length - a.good.length ||
      nameOf(a.gear).localeCompare(nameOf(b.gear))
  )
}

/** `label`: what a narrow screen, which has no heads, says over them */
const usersCell = (
  view: View,
  label: string,
  users: readonly User[],
  isShared: boolean
) =>
  `<td data-at="${esc(label)}">${
    users.length
      ? `<span class="users">${users
          .map(({ character, percent }) =>
            user(
              view,
              character,
              isShared ? view.language.percent(percent) : ''
            )
          )
          .join('')}</span>`
      : '–'
  }</td>`

const everyone = ({ best, good }: Omit<Gear<unknown>, 'gear'>) =>
  [...best, ...good].map(({ character }) => character.name)

/** `idOf` a gear is what a link to its row ends in; `cell` shows it */
function gearTable<T>(
  view: View,
  what: string,
  rows: readonly Gear<T>[],
  idOf: (gear: T) => string,
  cell: (gear: T) => string
) {
  const { gear: t } = view.language.texts
  return `<table class="gear"><thead><tr><th>${what}</th><th>${t.bestFor}</th><th>${t.goodFor}</th></tr></thead><tbody>
${rows
  .map(
    (each) =>
      `<tr data-also="${alsoCalled(view, everyone(each))}"><td id="${slugify(idOf(each.gear))}">${cell(each.gear)}</td>${usersCell(view, t.bestFor, each.best, false)}${usersCell(view, t.goodFor, each.good.slice(0, NAMED), true)}</tr>`
  )
  .join('\n')}
</tbody></table>`
}

const namesOf = (users: User[], { list, character }: Language) =>
  list(users.map((user) => character(user.character.name)))

const notes = ({ html, texts: { gear } }: Language) =>
  `<p class="note">${html(gear.percent, { least: GOOD })} ${html(gear.oneTeam)}</p>`

type Weapon = TeamMember['bestWeapons'][number]
const weaponName = ({ weapon }: Weapon) => weapon
const originOf = (
  { rarity, refinement, from }: Weapon,
  { refinement: nameOf, texts } = ENGLISH
) =>
  `${rarity}★ ${nameOf(refinement)}, ${texts.from[from as keyof typeof texts.from]}`
const weaponCell = (view: View) => (weapon: Weapon) =>
  beside(
    weaponTile(view, weapon.weapon, 52),
    `<b>${esc(view.language.weapon(weapon.weapon))}</b><small>${esc(originOf(weapon, view.language))}</small>`
  )

/** Each character's best weapon that is not from a limited banner, by weapon */
const freeWeapons = (built: Built[]) =>
  byGear(
    built.flatMap((each) =>
      each.freeWeapon
        ? [
            {
              ...each,
              member: { ...each.member, bestWeapons: [each.freeWeapon] },
            },
          ]
        : []
    ),
    (member) => member.bestWeapons,
    weaponName
  )

export function weaponsPage(site: Site, language: Language) {
  const { opts, data, characters, art } = site
  const view = viewIn(site, language)
  const { texts, html, to } = language
  const { weapons: t, words, shell } = texts
  const { game } = data
  const cell = weaponCell(view)
  const built = builtCharacters(data, characters)
  const free = freeWeapons(built)
  const all = byGear(built, (member) => member.bestWeapons, weaponName)
  const typeOf = ({ best, good }: Gear<Weapon>) =>
    [...best, ...good][0].character.weaponType
  const types = Object.entries(t.types)
  const typeIcon = (type: string) =>
    `<img class="type" src="${at(view, art.weaponType(type))}" alt="" width="28" height="28" />`
  const body = `<section class="opening plain">
<h1>${html(t.heading)}</h1>
<p class="lead">${html(t.lead, {
    count: built.length,
    game,
    weapon: language.weapon(free[0].gear.weapon),
    characters: namesOf(free[0].best, language),
  })}</p>
</section>
${finder(view, `<nav class="jump">${types.map(([type, title]) => `<a href="#${type}">${typeIcon(type)}${title}</a>`).join('')}</nav>`)}
<section data-group>
<h2>${html(t.free)}</h2>
<p class="note">${html(t.freeText)}</p>
<table class="gear free"><thead><tr><th>${words.weapon}</th><th>${t.bestOfThese}</th></tr></thead><tbody>
${free
  .map(
    (each) =>
      `<tr data-also="${alsoCalled(view, everyone(each))}"><td>${cell(each.gear)}</td>${usersCell(
        view,
        t.bestOfThese,
        [...each.best].sort((a, b) => b.percent - a.percent),
        true
      )}</tr>`
  )
  .join('\n')}
</tbody></table>
</section>
${types
  .map(
    ([type, title]) => `<section id="${type}" data-group>
<h2 class="with-icon">${typeIcon(type)}${title}</h2>
${gearTable(
  view,
  words.weapon,
  all.filter((each) => typeOf(each) === type),
  weaponName,
  cell
)}
</section>`
  )
  .join('\n')}
${notes(language)}
<h2>${html(words.howCalculated)}</h2>
${method(data, language)}
<p>${html(t.how, {}, [to(ARTIFACTS_PATH), to(BUILDS_PATH)])}</p>`
  return page({
    opts,
    path: WEAPONS_PATH,
    language,
    title: fill(t.title, { game }),
    description: fill(t.description, { game }),
    body,
    dateModified: data.generated,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: shell.weapons, path: WEAPONS_PATH },
    ],
  })
}

type Sets = TeamMember['bestSets'][number]
const setsName = ({ sets }: Sets) => sets.replace(/^4 /, '')
const isMixed = ({ gear }: Gear<Sets>) => gear.sets.includes(' + ')

export function artifactsPage(site: Site, language: Language) {
  const { opts, data, characters } = site
  const view = viewIn(site, language)
  const { texts, html, to } = language
  const { artifacts: t, words, shell } = texts
  const { game } = data
  const built = builtCharacters(data, characters)
  const all = byGear(built, (member) => member.bestSets, setsName)
  const whole = all.filter((each) => !isMixed(each))
  const cell = ({ sets }: Sets) =>
    beside(
      setTiles(view, sets, 52),
      `<b>${esc(language.sets(sets).replace(/^4 /, ''))}</b>`
    )
  const body = `<section class="opening plain">
<h1>${html(t.heading)}</h1>
<p class="lead">${html(t.lead, {
    count: built.length,
    game,
    set: language.setName(setsName(whole[0].gear)),
    characters: namesOf(whole[0].best, language),
  })}</p>
</section>
${finder(view)}
<section data-group>
<h2>${html(t.whole)}</h2>
${gearTable(view, t.set, whole, setsName, cell)}
</section>
<section data-group>
<h2>${html(t.halves)}</h2>
${gearTable(view, t.sets, all.filter(isMixed), setsName, cell)}
</section>
${notes(language)}
<h2>${html(t.farm)}</h2>
<p>${html(t.farmText, { site: opts.siteName }, [to('')])}</p>
<h2>${html(words.howCalculated)}</h2>
${method(data, language)}
<p>${html(t.how, {}, [to(WEAPONS_PATH), to(BUILDS_PATH)])}</p>`
  return page({
    opts,
    path: ARTIFACTS_PATH,
    language,
    title: fill(t.title, { game }),
    description: fill(t.description, { game }),
    body,
    dateModified: data.generated,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: shell.artifacts, path: ARTIFACTS_PATH },
    ],
  })
}

/** The same for programs */
export function gearFile(
  data: Teams,
  characters: readonly SiteCharacter[]
): GearFile {
  const built = builtCharacters(data, characters)
  const factsOf = (
    name: string,
    { best, good }: Omit<Gear<unknown>, 'gear'>
  ): GearFacts => ({
    name,
    bestFor: best.map(({ character }) => character.name),
    goodFor: good.map(({ character, percent }) => ({
      character: character.name,
      percentOfBest: percent,
    })),
  })
  return {
    game: data.game,
    weapons: byGear(built, (member) => member.bestWeapons, weaponName).map(
      ({ gear, ...users }) => ({
        ...factsOf(gear.weapon, users),
        about: originOf(gear),
      })
    ),
    sets: byGear(built, (member) => member.bestSets, setsName).map(
      ({ gear, ...users }) => factsOf(setsName(gear), users)
    ),
  }
}
