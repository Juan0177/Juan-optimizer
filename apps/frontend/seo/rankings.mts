/**
 * `/genshin-dps-ranking/`: everyone a team is built around, by what their best one does with them at
 * C0, C2 and C6, and what adds the most over all characters
 */
import { asMainDps, bestBuild, gain, gainText } from './characterTeams.mts'
import { isFiveStar, type Upgrades } from './facts'
import type { Language } from './language.mts'
import {
  alsoCalled,
  bar,
  beside,
  face,
  finder,
  type Site,
  splash,
  type View,
  viewIn,
  weaponTile,
} from './parts.mts'
import {
  CALCULATOR_PATH,
  esc,
  fmtInt,
  page,
  RANKING_PATH,
  TEAMS_PATH,
} from './shell.mts'
import { method } from './teamPages.mts'
import {
  names,
  type SiteCharacter,
  type Team,
  type Teams,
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
const mainCharacters = (
  data: Teams,
  characters: readonly SiteCharacter[]
): Ranked[] =>
  characters.flatMap((character) => {
    const best = asMainDps(character.name, data)
    return best ? [{ character, ...best }] : []
  })
/** Everyone in the team they are judged in, supports too */
const judgedCharacters = (
  data: Teams,
  characters: readonly SiteCharacter[]
): Ranked[] =>
  characters.flatMap((character) => {
    const team = bestBuild(character.name, data)?.team
    const upgrades = data.upgrades[character.name]
    return team ? [{ character, team, upgrades }] : []
  })
const isOfFiveStar = ({ character }: Ranked) => isFiveStar(character)

/** Who it is, with who is in the team with them below the name */
function whom(
  view: View,
  { character: { name, path }, team }: Ranked,
  size: number
) {
  const { to, language } = view
  const others = language.row(
    names(team)
      .filter((member) => member !== name)
      .map(language.character)
  )
  return beside(
    `<a href="${to(path)}" tabindex="-1">${face(view, name, { size, isNamed: true })}</a>`,
    `<a href="${to(path)}"><b>${esc(language.character(name))}</b></a><small><a href="${to(teamPath(team))}">${esc(others)}</a></small>`
  )
}

const byDps = (ranked: Ranked[], at: number) =>
  [...ranked].sort((a, b) => b.upgrades.free[at] - a.upgrades.free[at])

/** What each step adds to the one before, of the longest bar */
function stepsBar(steps: readonly number[], most: number) {
  let reached = 0
  const parts = steps.map((dps) => {
    const more = Math.max(0, dps - reached)
    reached = Math.max(reached, dps)
    return `<i style="width:${((more / most) * 100).toFixed(1)}%"${more ? '' : ' hidden'}></i>`
  })
  return `<span class="steps">${parts.join('')}</span>`
}

/** By their team's DPS with their constellation `at` */
function rankingTable(view: View, ranked: Ranked[], at: number) {
  const { language } = view
  const { words, ranking } = language.texts
  const rows = byDps(ranked, at)
  const levels = [0, 2, 6]
  const most = Math.max(...rows.flatMap(({ upgrades }) => upgrades.free))
  const [c0, c2, c6] = levels.map((c) => language.constellation(c))
  const plus = fill(ranking.withWeapon, {
    constellation: language.constellation(at),
  })
  const cell = (label: string, dps: number, base?: number) =>
    `<td class="n" data-at="${esc(label)}">${fmtInt(dps)}${base ? `<small>${gainText(dps, base, language)}</small>` : ''}</td>`
  return `<p class="legend"><span>${c0}</span><span>${c2}</span><span>${c6}</span></p>
<table class="ranking"><thead><tr><th></th><th>${words.characterAndTeam}</th><th></th><th class="n">${c0}</th><th class="n">${c2}</th><th class="n">${c6}</th><th class="n">${plus}</th></tr></thead><tbody>
${rows
  .map((each, i) => {
    const { character, team, upgrades } = each
    const { free, withWeapon } = upgrades
    const [base] = free
    const weapon = withWeapon?.[at]
    return `<tr class="${character.element}" data-also="${alsoCalled(view, names(team))}"><td class="r">${i + 1}</td><td class="whom">${whom(view, each, 48)}</td><td class="shown">${stepsBar(
      levels.map((c) => free[c]),
      most
    )}</td>${cell(c0!, base)}${cell(c2!, free[2], base)}${cell(c6!, free[6], base)}${weapon ? cell(plus, weapon, free[at]) : `<td class="n" data-at="${esc(plus)}">–</td>`}</tr>`
  })
  .join('\n')}
</tbody></table>`
}

/** Where something adds the most, over all characters, support or not: a constellation, or a `weapon` */
function gainsTable(
  view: View,
  ranked: Ranked[],
  what: (ranked: Ranked) => { weapon?: string; dps: number } | undefined
) {
  const { language } = view
  const { words, ranking } = language.texts
  const rows = ranked
    .flatMap((each) => {
      const more = what(each)
      return more
        ? [{ each, ...more, added: gain(more.dps, each.upgrades.free[0]) }]
        : []
    })
    .sort((a, b) => b.added - a.added)
    .slice(0, TOP)
  const most = rows[0]!.added
  const hasWeapons = rows.some(({ weapon }) => weapon)
  return `<table class="gains${hasWeapons ? ' armed' : ''}"><thead><tr><th></th><th>${words.characterAndTeam}</th>${hasWeapons ? `<th>${words.weapon}</th>` : ''}<th></th><th class="n">${ranking.adds}<small>${words.teamDps}</small></th></tr></thead><tbody>
${rows
  .map(
    ({ each, weapon, dps, added }, i) =>
      `<tr class="${each.character.element}"><td class="r">${i + 1}</td><td class="whom">${whom(view, each, 48)}</td>${weapon ? `<td class="with">${beside(weaponTile(view, weapon, 40), esc(language.weapon(weapon)))}</td>` : ''}<td class="shown">${bar((added / most) * 100)}</td><td class="n"><b>+${language.percent(added)}</b><small>${fmtInt(dps)}</small></td></tr>`
  )
  .join('\n')}
</tbody></table>`
}

export function rankingPage(site: Site, language: Language) {
  const { opts, data, characters } = site
  const view = viewIn(site, language)
  const { texts, html, to } = language
  const { ranking: t, words, shell } = texts
  const { game } = data
  const mains = mainCharacters(data, characters)
  const fiveStars = mains.filter(isOfFiveStar)
  const others = mains.filter((each) => !isOfFiveStar(each))
  const judged = judgedCharacters(data, characters).filter(isOfFiveStar)
  const [at0, at2, at6] = [0, 2, 6].map((at) => {
    const [{ character, upgrades }] = byDps(fiveStars, at)
    return { character, dps: fmtInt(upgrades.free[at]) }
  })
  const nameOf = ({ character }: typeof at0) =>
    language.character(character.name)
  const isOne = nameOf(at2) === nameOf(at0) && nameOf(at6) === nameOf(at0)
  const most = html(isOne ? t.oneFirst : t.firsts, {
    name: nameOf(at0),
    name0: nameOf(at0),
    name2: nameOf(at2),
    name6: nameOf(at6),
    c0: at0.dps,
    c2: at2.dps,
    c6: at6.dps,
  })
  const body = `<section class="hero titled ${at0.character.element}">
<h1>${html(t.heading)}</h1>
<p class="lead">${html(t.lead, { game })} ${most}</p>
${splash(view, at0.character.name)}
</section>
${finder(view)}
<section data-group>
<h2>${html(t.fiveStars)}</h2>
${rankingTable(view, fiveStars, 0)}
<p class="note">${html(t.note)}</p>
</section>
<section data-group>
<h2>${html(t.fourStars)}</h2>
${rankingTable(view, others, 6)}
</section>
<div class="halves">
<section>
<h2>${html(t.firstC1)}</h2>
<p class="note">${html(t.firstC1Text)}</p>
${gainsTable(view, judged, ({ upgrades }) => ({ dps: upgrades.free[1] }))}
</section>
<section>
<h2>${html(t.firstC2)}</h2>
${gainsTable(view, judged, ({ upgrades }) => ({ dps: upgrades.free[2] }))}
</section>
</div>
<section>
<h2>${html(t.firstWeapon)}</h2>
<p class="note">${html(t.firstWeaponText)}</p>
${gainsTable(view, judged, ({ upgrades: { weapon, withWeapon } }) =>
  weapon?.isSignature && withWeapon
    ? { weapon: weapon.name, dps: withWeapon[0] }
    : undefined
)}
</section>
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
