/**
 * The characters' best builds (see characterTeams.mts) the other way round, for whom each weapon
 * and artifact set is best: `/genshin-weapons/` and `/genshin-artifact-sets/`
 */
import { bestBuild } from './characterTeams.mts'
import type { GearFacts, Gear as GearFile } from './facts'
import { ENGLISH, type Language } from './language.mts'
import {
  ARTIFACTS_PATH,
  BUILDS_PATH,
  esc,
  type Options,
  page,
  slugify,
  WEAPONS_PATH,
} from './shell.mts'
import { method } from './teamPages.mts'
import {
  rowsOf,
  type SiteCharacter,
  type TeamMember,
  type Teams,
} from './teams.mts'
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
const builtCharacters = (data: Teams, characters: SiteCharacter[]): Built[] =>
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

const link = ({ name, path }: SiteCharacter, { to, character }: Language) =>
  `<a href="${to(path)}">${esc(character(name))}</a>`
const bestCell = (best: User[], language: Language) =>
  `<td>${language.row(best.map(({ character }) => link(character, language))) || '–'}</td>`
const shareCell = (users: User[], language: Language) =>
  `<td>${
    language.row(
      users.map(
        ({ character, percent }) =>
          `${link(character, language)}&nbsp;${language.percent(percent)}`
      )
    ) || '–'
  }</td>`

/** `idOf` a gear is what a link to its row ends in; `cell` shows it */
function gearTable<T>(
  what: string,
  rows: Gear<T>[],
  idOf: (gear: T) => string,
  cell: (gear: T) => string,
  language: Language
) {
  const { gear: t } = language.texts
  return `<table class="gear"><thead><tr><th>${what}</th><th>${t.bestFor}</th><th>${t.goodFor}</th></tr></thead><tbody>
${rowsOf(
  rows,
  ({ gear, best, good }) =>
    `<td id="${slugify(idOf(gear))}">${cell(gear)}</td>${bestCell(best, language)}${shareCell(good.slice(0, NAMED), language)}`
)}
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
const weaponCell = (language: Language) => (weapon: Weapon) =>
  `${esc(language.weapon(weapon.weapon))}<small>${esc(originOf(weapon, language))}</small>`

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

export function weaponsPage(
  opts: Options,
  data: Teams,
  characters: SiteCharacter[],
  language: Language
) {
  const { texts, html, to } = language
  const { weapons: t, words, shell } = texts
  const { game } = data
  const cell = weaponCell(language)
  const built = builtCharacters(data, characters)
  const free = freeWeapons(built)
  const all = byGear(built, (member) => member.bestWeapons, weaponName)
  const typeOf = ({ best, good }: Gear<Weapon>) =>
    [...best, ...good][0].character.weaponType
  const body = `<h1>${html(t.heading)}</h1>
<p class="lead">${html(t.lead, {
    count: built.length,
    game,
    weapon: language.weapon(free[0].gear.weapon),
    characters: namesOf(free[0].best, language),
  })}</p>
<h2>${html(t.free)}</h2>
<p>${html(t.freeText)}</p>
<table class="gear"><thead><tr><th>${words.weapon}</th><th>${t.bestOfThese}</th></tr></thead><tbody>
${rowsOf(
  free,
  ({ gear, best }) =>
    `<td>${cell(gear)}</td>${shareCell(
      [...best].sort((a, b) => b.percent - a.percent),
      language
    )}`
)}
</tbody></table>
${Object.entries(t.types)
  .map(
    ([type, title]) => `<h2>${title}</h2>
${gearTable(
  words.weapon,
  all.filter((each) => typeOf(each) === type),
  weaponName,
  cell,
  language
)}`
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

export function artifactsPage(
  opts: Options,
  data: Teams,
  characters: SiteCharacter[],
  language: Language
) {
  const { texts, html, to } = language
  const { artifacts: t, words, shell } = texts
  const { game } = data
  const built = builtCharacters(data, characters)
  const all = byGear(built, (member) => member.bestSets, setsName)
  const whole = all.filter((each) => !isMixed(each))
  const cell = (sets: Sets) => esc(language.sets(sets.sets).replace(/^4 /, ''))
  const body = `<h1>${html(t.heading)}</h1>
<p class="lead">${html(t.lead, {
    count: built.length,
    game,
    set: language.setName(setsName(whole[0].gear)),
    characters: namesOf(whole[0].best, language),
  })}</p>
<h2>${html(t.whole)}</h2>
${gearTable(t.set, whole, setsName, cell, language)}
<h2>${html(t.halves)}</h2>
${gearTable(t.sets, all.filter(isMixed), setsName, cell, language)}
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
export function gearFile(data: Teams, characters: SiteCharacter[]): GearFile {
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
