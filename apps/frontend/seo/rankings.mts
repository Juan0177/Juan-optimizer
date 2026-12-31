/**
 * What the computed teams (see teams.mts) say when all characters are put side by side:
 * `/genshin-dps-ranking/` and `/genshin-energy-recharge/`
 */
import {
  type CalculatorFiles,
  calculatorApp,
  calculatorParts,
} from './calculator.mts'
import {
  asMainDps,
  bestBuild,
  energyNeedOf,
  energyRange,
  gain,
  gainText,
  type OwnTeam,
  teamsOf,
} from './characterTeams.mts'
import { isFiveStar, type Upgrades } from './facts'
import type { Language } from './language.mts'
import {
  CALCULATOR_PATH,
  ENERGY_PATH,
  esc,
  fmtInt,
  type Options,
  page,
  RANKING_PATH,
  TEAMS_PATH,
} from './shell.mts'
import { method } from './teamPages.mts'
import {
  names,
  rowsOf,
  type SiteCharacter,
  type Team,
  type Teams,
  teamLabel,
  teamPath,
} from './teams.mts'
import { fill } from './texts'

/** As many as the lists of what adds most have */
const TOP = 10

interface Ranked {
  character: SiteCharacter
  team: Team
  upgrades: Upgrades
}

/** Everyone a team is built around, in the best one */
const mainCharacters = (data: Teams, characters: SiteCharacter[]): Ranked[] =>
  characters.flatMap((character) => {
    const best = asMainDps(character.name, data)
    return best ? [{ character, ...best }] : []
  })
/** Everyone in the team they are judged in, supports too */
const judgedCharacters = (data: Teams, characters: SiteCharacter[]): Ranked[] =>
  characters.flatMap((character) => {
    const team = bestBuild(character.name, data)?.team
    const upgrades = data.upgrades[character.name]
    return team ? [{ character, team, upgrades }] : []
  })
const isOfFiveStar = ({ character }: Ranked) => isFiveStar(character)

const characterLink = (
  { name, path }: SiteCharacter,
  { to, character }: Language
) => `<a href="${to(path)}">${esc(character(name))}</a>`
const teammates = (
  name: string,
  team: Team,
  { to, row, character }: Language
) =>
  `<small><a href="${to(teamPath(team))}">${esc(
    row(
      names(team)
        .filter((member) => member !== name)
        .map(character)
    )
  )}</a></small>`

const byDps = (ranked: Ranked[], at: number) =>
  [...ranked].sort((a, b) => b.upgrades.free[at] - a.upgrades.free[at])

/** By their team's DPS with their constellation `at` */
function rankingTable(ranked: Ranked[], at: number, language: Language) {
  const { words, ranking } = language.texts
  const rows = byDps(ranked, at)
  const more = (dps: number, base: number) =>
    `<td class="n">${fmtInt(dps)}<small>${gainText(dps, base, language)}</small></td>`
  return `<table><thead><tr><th></th><th>${words.characterAndTeam}</th>${[0, 2, 6].map((c) => `<th class="n">${language.constellation(c)}</th>`).join('')}<th class="n">${fill(ranking.withWeapon, { constellation: language.constellation(at) })}</th></tr></thead><tbody>
${rowsOf(rows, ({ character, team, upgrades: { free, withWeapon } }, i) => {
  const [base] = free
  return `<td class="r">${i + 1}</td><td>${characterLink(character, language)}${teammates(character.name, team, language)}</td><td class="n">${fmtInt(base)}</td>${more(free[2], base)}${more(free[6], base)}${withWeapon ? more(withWeapon[at], free[at]) : '<td class="n">–</td>'}`
})}
</tbody></table>`
}

/** Where something adds the most, over all characters, support or not */
function gainsTable(
  ranked: Ranked[],
  what: (ranked: Ranked) => { name?: string; dps: number } | undefined,
  language: Language
) {
  const { words, ranking } = language.texts
  const rows = ranked
    .flatMap((each) => {
      const more = what(each)
      return more
        ? [{ ...each, ...more, added: gain(more.dps, each.upgrades.free[0]) }]
        : []
    })
    .sort((a, b) => b.added - a.added)
    .slice(0, TOP)
  return `<table><thead><tr><th></th><th>${words.characterAndTeam}</th><th class="n">${ranking.adds}</th><th class="n">${words.teamDps}</th></tr></thead><tbody>
${rowsOf(
  rows,
  ({ character, team, name, dps, added }, i) =>
    `<td class="r">${i + 1}</td><td>${characterLink(character, language)}${name ? `: ${esc(language.weapon(name))}` : ''}${teammates(character.name, team, language)}</td><td class="n">+${language.percent(added)}</td><td class="n">${fmtInt(dps)}</td>`
)}
</tbody></table>`
}

export function rankingPage(
  opts: Options,
  data: Teams,
  characters: SiteCharacter[],
  language: Language
) {
  const { texts, html, to } = language
  const { ranking: t, words, shell } = texts
  const { game } = data
  const mains = mainCharacters(data, characters)
  const fiveStars = mains.filter(isOfFiveStar)
  const others = mains.filter((each) => !isOfFiveStar(each))
  const judged = judgedCharacters(data, characters).filter(isOfFiveStar)
  const [at0, at2, at6] = [0, 2, 6].map((at) => {
    const [{ character, upgrades }] = byDps(fiveStars, at)
    return {
      name: language.character(character.name),
      dps: fmtInt(upgrades.free[at]),
    }
  })
  const isOne = at2.name === at0.name && at6.name === at0.name
  const most = html(isOne ? t.oneFirst : t.firsts, {
    name: at0.name,
    name0: at0.name,
    name2: at2.name,
    name6: at6.name,
    c0: at0.dps,
    c2: at2.dps,
    c6: at6.dps,
  })
  const body = `<h1>${html(t.heading)}</h1>
<p class="lead">${html(t.lead, { game })} ${most}</p>
<h2>${html(t.fiveStars)}</h2>
${rankingTable(fiveStars, 0, language)}
<p class="note">${html(t.note)}</p>
<h2>${html(t.fourStars)}</h2>
${rankingTable(others, 6, language)}
<h2>${html(t.firstC1)}</h2>
<p>${html(t.firstC1Text)}</p>
${gainsTable(judged, ({ upgrades }) => ({ dps: upgrades.free[1] }), language)}
<h2>${html(t.firstC2)}</h2>
${gainsTable(judged, ({ upgrades }) => ({ dps: upgrades.free[2] }), language)}
<h2>${html(t.firstWeapon)}</h2>
<p>${html(t.firstWeaponText)}</p>
${gainsTable(
  judged,
  ({ upgrades: { weapon, withWeapon } }) =>
    weapon?.isSignature && withWeapon
      ? { name: weapon.name, dps: withWeapon[0] }
      : undefined,
  language
)}
<p class="note">${html(t.noTierList)}</p>
<h2>${html(words.howCalculated)}</h2>
${method(data, language)}
<p>${html(t.more, { count: data.teams.length }, [to(TEAMS_PATH), to(CALCULATOR_PATH)])}</p>`
  return page({
    opts,
    path: RANKING_PATH,
    language,
    title: fill(t.title, { game }),
    description: fill(t.description, { game }),
    body,
    dateModified: data.generated,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: shell.ranking, path: RANKING_PATH },
    ],
  })
}

/** Those whose need is asked for most, as the page's first answer */
const ASKED = ['Bennett', 'Xiangling', 'Raiden Shogun', 'Furina']

export function energyPage(
  opts: Options,
  data: Teams,
  characters: SiteCharacter[],
  files: CalculatorFiles,
  language: Language
) {
  const { texts, html, to, list, character: nameOf } = language
  const { energy: t, words, shell } = texts
  const { game } = data
  const calculator = calculatorParts(data, files, 'energy', language)
  const rows = characters
    .map((character) => ({ character, own: teamsOf(character.name, data) }))
    .filter(({ own }) => own.length > 0)
    .sort((a, b) =>
      nameOf(a.character.name).localeCompare(
        nameOf(b.character.name),
        language.lang
      )
    )
  const inTeam = (each: OwnTeam) =>
    `<td class="n">${language.percent(energyNeedOf(each))}<small><a href="${to(teamPath(each.team))}">${esc(teamLabel(each.team, language))}</a></small></td>`
  const known = ASKED.flatMap((name) => {
    const row = rows.find(({ character }) => character.name === name)
    return row
      ? [
          fill(t.need, {
            name: nameOf(name),
            range: energyRange(row.own, language),
          }),
        ]
      : []
  })
  const body = `<h1>${html(t.heading)}</h1>
<p class="lead">${html(t.lead)} ${html(t.known, { needs: list(known), game })}</p>
${calculator.form}
<h2>${html(t.howMuch)}</h2>
<table><thead><tr><th>${words.character}</th><th class="n">${t.usually}</th><th class="n">${t.least}</th><th class="n">${t.most}</th></tr></thead><tbody>
${rowsOf(rows, ({ character, own }) => {
  const [least, ...others] = [...own].sort(
    (a, b) => energyNeedOf(a) - energyNeedOf(b)
  )
  const most = others.at(-1)
  return `<td>${characterLink(character, language)}<small>${html(t.teams, { count: own.length })}</small></td><td class="n">${energyRange(own, language)}</td>${inTeam(least)}${most && energyNeedOf(most) > energyNeedOf(least) ? inTeam(most) : '<td class="n">–</td>'}`
})}
</tbody></table>
<p class="note">${html(t.note)}</p>
<h2>${html(t.counted)}</h2>
<p>${html(t.countedText, { count: data.teams.length })}</p>
<h2>${html(t.differs)}</h2>
<p>${html(t.differsText)}</p>
<h2>${html(t.inGame)}</h2>
<p>${html(t.inGameText, { site: opts.siteName }, [to('')])}</p>
${calculator.data}`
  return page({
    opts,
    path: ENERGY_PATH,
    language,
    title: fill(t.title, { game }),
    description: fill(t.description, { game }),
    body,
    head: calculator.head,
    dateModified: data.generated,
    extraLd: [
      calculatorApp(
        t.heading,
        `${opts.siteUrl}${language.folder}${ENERGY_PATH}`,
        t.features
      ),
    ],
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: shell.energy, path: ENERGY_PATH },
    ],
  })
}
