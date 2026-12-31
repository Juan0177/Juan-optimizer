/** `/optimizers/`: every character's best build side by side, linked to their pages */
import { bestBuild, energyRange } from './characterTeams.mts'
import type { RankedWeapon } from './facts'
import type { Language } from './language.mts'
import {
  ARTIFACTS_PATH,
  BUILDS_PATH,
  ELEMENTS,
  ENERGY_PATH,
  esc,
  fmtInt,
  type Options,
  page,
  RANKING_PATH,
  TEAMS_PATH,
  WEAPONS_PATH,
} from './shell.mts'
import { rowsOf, type SiteCharacter, type Teams, teamPath } from './teams.mts'
import { fill } from './texts'

const chips = (characters: SiteCharacter[], { to, character }: Language) =>
  `<ul class="chips">${characters
    .map(
      ({ name, path }) =>
        `<li><a href="${to(path)}">${esc(character(name))}</a></li>`
    )
    .join('')}</ul>`

function buildsTable(
  characters: SiteCharacter[],
  data: Teams,
  language: Language
) {
  const { texts, to, character: nameOf, weapon: weaponName } = language
  const { builds: t, words, shell } = texts
  const builds = characters.flatMap((character) => {
    const best = bestBuild(character.name, data)
    return best ? [{ character, ...best }] : []
  })
  const refined = ({ weapon, refinement }: RankedWeapon) =>
    `${weaponName(weapon)} ${language.refinement(refinement)}`
  return `<table><thead><tr><th>${words.character}</th><th>${t.bestWeapon}</th><th>${words.artifacts}</th><th class="n">${shell.energy}</th></tr></thead><tbody>
${rowsOf(
  builds,
  ({ character: { name, path }, own, team, weapon, freeWeapon, sets }) =>
    `<td><a href="${to(path)}">${esc(nameOf(name))}</a><small><a href="${to(teamPath(team))}">${fmtInt(team.dps)}&nbsp;DPS</a></small></td><td>${esc(refined(weapon))}${
      freeWeapon && freeWeapon !== weapon
        ? `<small>${esc(fill(t.or, { weapon: refined(freeWeapon), percent: language.percent(freeWeapon.percentOfBest) }))}</small>`
        : ''
    }</td><td>${esc(language.sets(sets.sets))}<small>${esc(language.mainStats(sets.mainStats))}</small></td><td class="n">${energyRange(own, language)}</td>`
)}
</tbody></table>`
}

export function hubPage(
  opts: Options,
  data: Teams,
  characters: SiteCharacter[],
  language: Language
) {
  const { texts, html, to } = language
  const { builds: t, elements } = texts
  const { game } = data
  const count = data.teams.length
  const isBuilt = ({ name }: SiteCharacter) => !!bestBuild(name, data)
  const upcoming = characters.filter(({ isUpcoming }) => isUpcoming)
  const pages = [
    RANKING_PATH,
    TEAMS_PATH,
    ENERGY_PATH,
    WEAPONS_PATH,
    ARTIFACTS_PATH,
  ]
  const body = `<h1>${html(t.heading)}</h1>
<p class="lead">${html(t.lead, { game })}</p>
<a class="cta" href="${to('')}">${html(t.own)}</a>
${upcoming.length ? `<h2>${html(t.upcoming)}</h2>\n${chips(upcoming, language)}` : ''}
${ELEMENTS.map((element) => {
  const all = characters.filter((c) => c.element === element)
  const rest = all.filter((c) => !isBuilt(c))
  return `<h2>${elements[element]}</h2>
${buildsTable(all, data, language)}
${rest.length ? chips(rest, language) : ''}`
}).join('\n')}
<p class="note">${html(t.note)}</p>
<h2>${html(t.more)}</h2>
<ul>
${t.links.map((text, i) => `<li>${html(text, { count }, [to(pages[i])])}</li>`).join('\n')}
</ul>`
  return page({
    opts,
    path: BUILDS_PATH,
    language,
    title: fill(t.title, { game }),
    description: fill(t.description, { game }),
    body,
    dateModified: data.generated,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: t.short, path: BUILDS_PATH },
    ],
  })
}
