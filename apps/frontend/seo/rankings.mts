/**
 * `/genshin-dps-ranking/`: everyone a team is built around, by what their best one does with them at
 * C0, C2 and C6, and what adds the most over all characters
 */
import { asDps, bestBuild, gain, gainText } from './characterTeams.mts'
import { isFiveStar, type Upgrades } from './facts'
import { fightButtons } from './fights.mts'
import type { Language } from './language.mts'
import {
  alsoCalled,
  bar,
  beside,
  face,
  finder,
  type Site,
  splash,
  tipsOf,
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
import { numbers, switched } from './switched.mts'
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
    const best = asDps(character.name, data)
    return best ? [{ character, ...best }] : []
  })
/** Everyone in the team they are judged in, supports too */
const judgedCharacters = (
  data: Teams,
  characters: readonly SiteCharacter[]
): Ranked[] =>
  characters.flatMap((character) => {
    const best = bestBuild(character.name, data)
    return best ? [{ character, ...best }] : []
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
    `<a href="${to(path)}" tabindex="-1" aria-hidden="true">${face(view, name, { size, isNamed: true })}</a>`,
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
  what: (
    ranked: Ranked
  ) => { weapon?: Upgrades['weapon']; dps: number } | undefined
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
      `<tr class="${each.character.element}"><td class="r">${i + 1}</td><td class="whom">${whom(view, each, 48)}</td>${weapon ? `<td class="with">${beside(weaponTile(view, weapon, 40), esc(language.weapon(weapon.name)))}</td>` : ''}<td class="shown">${bar((added / most) * 100)}</td><td class="n"><b>+${language.percent(added)}</b><small>${fmtInt(dps)}</small></td></tr>`
  )
  .join('\n')}
</tbody></table>`
}

function rankingBody(site: Site, language: Language) {
  const { data, characters } = site
  const view = viewIn(site, language)
  const { texts, html, to } = language
  const { ranking: t } = texts
  const { game } = data
  const mains = mainCharacters(data, characters)
  const fiveStars = mains.filter(isOfFiveStar)
  const others = mains.filter((each) => !isOfFiveStar(each))
  const judged = judgedCharacters(data, characters).filter(isOfFiveStar)
  const [{ character: first }] = byDps(fiveStars, 0)
  const tables = `<section data-group>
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
${gainsTable(view, judged, ({ upgrades }) => ({ dps: upgrades.free[1] }))}
</section>
<section>
<h2>${html(t.firstC2)}</h2>
${gainsTable(view, judged, ({ upgrades }) => ({ dps: upgrades.free[2] }))}
</section>
</div>
<section>
<h2>${html(t.firstWeapon)}</h2>
${gainsTable(view, judged, ({ upgrades: { weapon, withWeapon } }) =>
  weapon?.isSignature && withWeapon ? { weapon, dps: withWeapon[0] } : undefined
)}
</section>`
  return `<section class="hero titled ${first.element}">
<h1>${html(t.heading)}</h1>
<p class="lead">${html(t.lead, { game })}</p>
${splash(view, first.name)}
</section>
${fightButtons(view)}
${finder(view)}
${numbers(tables)}
<p>${html(t.more, { count: data.teams.length }, [to(TEAMS_PATH), to(CALCULATOR_PATH)])}</p>`
}

export function rankingPage(site: Site, language: Language) {
  const { opts, data } = site
  const { ranking: t, shell } = language.texts
  const { game } = data
  return switched(
    site,
    (site) => rankingBody(site, language),
    (parts) =>
      page({
        ...parts,
        opts,
        path: RANKING_PATH,
        language,
        title: fill(t.title, { game }),
        description: fill(t.description, { game }),
        tips: tipsOf(viewIn(site, language)),
        dateModified: data.generated,
        breadcrumb: [
          { name: opts.siteName, path: '' },
          { name: shell.ranking, path: RANKING_PATH },
        ],
      })
  )
}
