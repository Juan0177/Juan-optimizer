/** `/optimizers/`: every character's best build side by side, linked to their pages */
import { bestBuild, energyRange } from './characterTeams.mts'
import type { RankedWeapon } from './facts'
import type { Language } from './language.mts'
import { icon } from './markup'
import {
  alsoCalled,
  beside,
  characterTiles,
  face,
  finder,
  mainStats,
  type Site,
  setTiles,
  type View,
  viewIn,
  weaponTile,
} from './parts.mts'
import {
  ARTIFACTS_PATH,
  BUILDS_PATH,
  ELEMENTS,
  ENERGY_PATH,
  esc,
  fmtInt,
  page,
  RANKING_PATH,
  TEAMS_PATH,
  WEAPONS_PATH,
} from './shell.mts'
import { type SiteCharacter, teamPath } from './teams.mts'
import { fill } from './texts'

function buildsTable(view: View, characters: readonly SiteCharacter[]) {
  const { language, to, data } = view
  const { texts, character: nameOf, weapon: weaponName } = language
  const { builds: t, words, shell } = texts
  const refined = ({ weapon, refinement }: RankedWeapon) =>
    `${weaponName(weapon)} ${language.refinement(refinement)}`
  const rows = characters.flatMap(({ name, path }) => {
    const best = bestBuild(name, data)
    if (!best) return []
    const { own, team, weapon, freeWeapon, sets } = best
    const other =
      freeWeapon && freeWeapon !== weapon
        ? `<small>${esc(fill(t.or, { weapon: refined(freeWeapon), percent: language.percent(freeWeapon.percentOfBest) }))}</small>`
        : ''
    return [
      `<tr data-also="${alsoCalled(view, [name])}"><td class="whom">${beside(
        `<a href="${to(path)}" tabindex="-1">${face(view, name, { size: 52, isNamed: true })}</a>`,
        `<a href="${to(path)}"><b>${esc(nameOf(name))}</b></a><small><a href="${to(teamPath(team))}">${fmtInt(team.dps)}&nbsp;DPS</a></small>`
      )}</td><td>${beside(
        weaponTile(view, weapon.weapon, 44),
        `${esc(refined(weapon))}${other}`
      )}</td><td>${beside(
        setTiles(view, sets.sets, 44),
        `${esc(language.sets(sets.sets))}<small>${mainStats(language.mainStats(sets.mainStats).split(' / '))}</small>`
      )}</td><td class="n" data-at="${esc(shell.energy)}">${energyRange(own, language)}</td></tr>`,
    ]
  })
  return `<table class="builds-of"><thead><tr><th>${words.character}</th><th>${t.bestWeapon}</th><th>${words.artifacts}</th><th class="n">${shell.energy}</th></tr></thead><tbody>
${rows.join('\n')}
</tbody></table>`
}

export function hubPage(site: Site, language: Language) {
  const { opts, data, characters } = site
  const view = viewIn(site, language)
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
  const body = `<section class="opening plain">
<h1>${html(t.heading)}</h1>
<p class="lead">${html(t.lead, { game })}</p>
<p class="go"><a class="cta" href="${to('')}">${html(t.own)}</a></p>
</section>
${finder(view, `<nav class="jump">${ELEMENTS.map((element) => `<a class="${element}" href="#${element}">${icon(element)}${elements[element]}</a>`).join('')}</nav>`)}
${upcoming.length ? `<section data-group>\n<h2>${html(t.upcoming)}</h2>\n${characterTiles(view, upcoming)}\n</section>` : ''}
${ELEMENTS.map((element) => {
  const all = characters.filter((c) => c.element === element)
  const rest = all.filter((c) => !isBuilt(c))
  return `<section class="${element}" id="${element}" data-group>
<h2 class="with-icon">${icon(element)}${elements[element]}</h2>
${buildsTable(view, all)}
${rest.length ? characterTiles(view, rest) : ''}
</section>`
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
