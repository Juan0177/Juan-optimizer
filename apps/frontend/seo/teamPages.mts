/**
 * The team pages: `/teams/` and `/teams/<members>/`, each known team's DPS, builds, Energy needs and
 * rankings
 */
import { asCommand } from './agents.mts'
import { DATA_CSV, DATA_JSON, datasetLd } from './data.mts'
import { isFiveStar } from './facts'
import { setsTable, weaponsTable } from './gearTables.mts'
import { ENGLISH, type Language } from './language.mts'
import { memberCard } from './markup'
import {
  allTeamsWith,
  characterOf,
  face,
  finder,
  portrait,
  type Site,
  setTiles,
  teamRows,
  tipsOf,
  type View,
  viewAt,
  viewIn,
  weaponTile,
} from './parts.mts'
import {
  CALCULATOR_PATH,
  code,
  esc,
  fitting,
  fmtInt,
  list,
  MAX_DESCRIPTION,
  page,
  pct,
  TEAMS_PATH,
} from './shell.mts'
import {
  bestOfKinds,
  calculatorLink,
  legendOf,
  names,
  openPath,
  type SiteCharacter,
  shortName,
  type Team,
  type TeamMember,
  type Teams,
  teamLabel,
  teamName,
  teamPath,
} from './teams.mts'
import { fill } from './texts'
import { ENEMY, setsText, shortStat } from './words'
import { written } from './written.mts'

/** As many as the lists have that are part of a page */
const TOP = 10
/** …and as the list of all teams begins with */
const FIRST = 30

/** What every page of numbers says of how they came about */
export const method = (
  { generated: date, version }: Teams,
  { texts, html } = ENGLISH
) => `<ul class="how">
${texts.method.map((text) => `<li>${html(text, { enemy: texts.words.enemy, version, date })}</li>`).join('\n')}
</ul>`

/** A member's card, with the picture at once where it is in the first screen */
function cardOf(view: View, member: TeamMember, isFirst: boolean) {
  const { character, constellation, dps, sharePercent, weapon, sets } = member
  const { element, path } = characterOf(view, character)
  const { has, needs } = member.energyRecharge
  const { hp, atk, eleMas, critRate_, critDMG_ } = member.stats
  const worn = setsText(sets)
  return memberCard({
    element,
    to: view.to(path),
    art: portrait(view, member, isFirst),
    name: character,
    constellation: `C${constellation}`,
    figure: fmtInt(dps),
    unit: 'DPS',
    aside: pct(sharePercent),
    share: sharePercent,
    weapon: {
      picture: weaponTile(view, weapon, 44),
      name: weapon.name,
      refinement: `R${weapon.refinement}`,
    },
    sets: { picture: setTiles(view, worn, 44), name: worn },
    mains: [member.sands, member.goblet, member.circlet].map(shortStat),
    numbers: [
      ['HP', fmtInt(hp)],
      ['ATK', fmtInt(atk)],
      ['EM', fmtInt(eleMas)],
      ['CRIT', `${pct(critRate_)} / ${pct(critDMG_)}`],
      ['Energy Recharge', pct(has)],
      ['Energy Recharge needed', pct(Math.max(100, needs))],
    ],
  })
}

/** Open for whom the team is built around, and with the best of both to see on the others */
function memberRankings(view: View, member: TeamMember, isOpen: boolean) {
  const { element } = characterOf(view, member.character)
  const name = esc(member.character)
  const [[{ weapon, refinement }], [{ sets }]] = [
    member.bestWeapons,
    member.bestSets,
  ]
  return `<details class="compared ${element}"${isOpen ? ' open' : ''}>
<summary>${face(view, member.character, { size: 48, isNamed: true })}<b>${name}</b><span>${weaponTile(view, { name: weapon, refinement }, 36)}${setTiles(view, sets, 36)}</span></summary>
<div class="columns">
<section>
<h3>Best weapons for ${name} in this team</h3>
${weaponsTable(view, member)}
</section>
<section>
<h3>Best artifact sets for ${name} in this team</h3>
${setsTable(view, member)}
<p class="note">With ${esc(member.setsWith)}.</p>
</section>
</div>
</details>`
}

/** The team as a command: something to change and compare with */
const commandFor = (team: Team) =>
  asCommand('simulate_team', {
    members: names(team).map((character) => ({ character })),
  })

const sourceLink = ({ name, url }: Team['source']) =>
  url ? `<a href="${esc(url)}">${esc(name)}</a>` : esc(name)

/** Its members make a title longer than the others: a search cuts it in the last names at worst */
const MAX_TITLE = 70

/** "Mavuika Melt team", "National Team" */
const called = (label: string, word: string) =>
  / team$/i.test(label) ? label : `${label} ${word}`

function titleOf(team: Team) {
  const label = teamLabel(team)
  const main = shortName(team.mainDps)
  const everyone = names(team).map(shortName)
  const others = label.includes(main)
    ? everyone.filter((name) => name !== main)
    : everyone
  const title = `${called(label, 'Team')} Rotation: ${others.join(', ')}`
  return fitting(MAX_TITLE, `${title} | Genshin`, title)
}

function descriptionOf(team: Team, game: string) {
  const start = `${list(names(team))} do ${fmtInt(team.dps)} DPS in Genshin Impact ${game}.`
  const end = 'calculated hit by hit.'
  return fitting(
    MAX_DESCRIPTION,
    `${start} Rotation, builds, Energy Recharge needs and best weapons, ${end}`,
    `${start} Rotation, builds, Energy Recharge and weapons, ${end}`,
    `${start} Rotation, builds and weapons, ${end}`,
    `${start} Rotation, builds and weapons.`
  )
}

export function teamPage(site: Site, team: Team) {
  const { opts, data } = site
  const view = viewAt(site, 2)
  const { members, source, guide } = team
  const path = teamPath(team)
  const main = members.find((m) => m.character === team.mainDps) ?? members[0]
  const { element, key } = characterOf(site, main.character)
  const sameDps = data.teams.filter((other) =>
    names(other).includes(team.mainDps)
  )
  const others = sameDps.filter((other) => other !== team)
  const related = bestOfKinds(others, TOP)
  const label = teamLabel(team)
  const everyone = names(team)
  const body = `<section class="opening ${element}">
<div>
<h1>${esc(called(label, 'team'))}<i>: </i><span>${esc(teamName(team))}</span></h1>
<p class="lead">${fmtInt(team.damagePerRotation)} damage in a rotation of ${team.rotationSeconds} s, against ${ENEMY}, with KQM-standard artifacts and no weapons from limited banners.</p>${
    team.isBeta
      ? `\n<p class="note">Calculated with the characters and talents of ${esc(data.game)}, which can still change.</p>`
      : ''
  }
</div>
<div>
<strong class="figure">${fmtInt(team.dps)}<small>DPS</small></strong>
<p class="go"><a class="cta" href="${view.to(openPath(team))}">Open this team in the optimizer</a> <a class="cta quiet" href="${view.to(esc(calculatorLink(team)))}">Change it in the DPS calculator</a></p>
</div>
</section>
<h2>Damage, builds and Energy Recharge</h2>
<ul class="cards builds">
${members.map((member, i) => cardOf(view, member, i < 2)).join('\n')}
</ul>
<p class="note">Weapons that are not from a limited banner. The rankings below have the others.</p>
<h2>Rotation</h2>
<p>${team.rotationSeconds} s long. From ${sourceLink(source)}.${
    team.notes.length ? ` ${esc(team.notes.join(' '))}` : ''
  }</p>
${written(view, everyone, team, legendOf(team))}
${
  guide
    ? `<h3>The rotation from ${sourceLink(guide.source)}</h3>
<p>It does ${fmtInt(guide.dps)} DPS, with builds made for it.</p>
${written(view, everyone, guide)}\n`
    : ''
}<h2>Weapons and artifacts compared</h2>
<p>How the whole team's DPS changes with one member's weapon or artifact set. Each has its own best main stats and substats. Less than about 2% apart is a tie. What leaves someone short of Energy comes last.</p>
${[main, ...members.filter((m) => m !== main)].map((member) => memberRankings(view, member, member === main)).join('\n')}
<h2>How this was calculated</h2>
${method(data)}
<h2>With your own builds</h2>
<p>Your artifacts, constellations and weapons change the result. <a href="${view.to(openPath(team))}">Open the team in ${esc(opts.siteName)}</a> to use them.${
    team.isBeta
      ? '</p>'
      : ` ${opts.agentsPage === false ? 'Stellar Optimizer’s program for AI agents' : `<a href="${view.to('mcp/')}">An AI agent</a>`} can calculate it too, on your own computer, with a command like this one. Add a weapon, a constellation or another character to compare:</p>
${code(commandFor(team))}`
  }
${
  related.length
    ? `<h2>More teams with ${esc(team.mainDps)}</h2>
<table class="teams"><thead><tr><th></th><th>Team, and who does how much of the damage</th><th class="n">DPS</th></tr></thead><tbody>
${teamRows(view, related, { rank: (other) => sameDps.indexOf(other) + 1 })}
</tbody></table>\n`
    : ''
}<p>${others.length > related.length ? `${allTeamsWith(view, team.mainDps)}, or ` : ''}<a href="${view.to(TEAMS_PATH)}">${others.length > related.length ? 'all teams' : 'All teams'}</a></p>`
  return page({
    opts,
    path,
    title: titleOf(team),
    description: descriptionOf(team, data.game),
    body,
    picture: { file: site.art.preview(key), alt: main.character },
    tips: tipsOf(view),
    dateModified: data.generated,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'Team DPS', path: TEAMS_PATH },
      { name: teamName(team), path },
    ],
  })
}

/** Constellations of 5★ characters beyond C0: they make teams hard to compare */
const extras = (site: Site, team: Team, language: Language) =>
  team.members
    .filter(
      (m) => m.constellation > 0 && characterOf(site, m.character).rarity === 5
    )
    .map((m) =>
      fill(language.texts.words.characterAt, {
        constellation: language.constellation(m.constellation),
        character: language.character(m.character),
      })
    )

/** The best teams for players who have few 5★ characters, most DPS first */
export function fewFiveStars(
  { teams }: Teams,
  characters: readonly SiteCharacter[]
) {
  const fiveStars = new Set(
    characters.filter(isFiveStar).map(({ name }) => name)
  )
  const teamsWith = (count: number) =>
    teams.filter(
      (team) =>
        names(team).filter((name) => fiveStars.has(name)).length === count
    )
  return {
    /** With one 5★ character */
    one: teamsWith(1),
    /** With 4★ characters only */
    none: teamsWith(0),
  }
}

export function teamsPage(site: Site, language: Language) {
  const { opts, data, characters } = site
  const view = viewIn(site, language)
  const { texts, html, to, list, character } = language
  const { teams: t, words, shell } = texts
  const { teams, game } = data
  const { siteName } = opts
  const [first] = teams
  const { one, none } = fewFiveStars(data, characters)
  const few = [
    {
      id: 'one-five-star',
      who: t.oneFiveStar,
      title: t.bestOneFiveStar,
      teams: one,
    },
    {
      id: 'four-star',
      who: t.fourStars,
      title: t.bestFourStars,
      teams: none,
    },
  ]
  const nameList = (team: Team) => list(names(team).map(character))
  const table = (shown: readonly Team[]) =>
    `<table class="teams"><thead><tr><th></th><th>${words.team}</th><th class="n">DPS</th></tr></thead><tbody>
${teamRows(view, shown, {
  below(team) {
    const more = extras(site, team, language)
    return more.length
      ? `<small class="with">${html(t.with, { names: list(more) })}</small>`
      : ''
  },
})}
</tbody></table>`
  const section = ({ id, title, teams }: (typeof few)[number]) => {
    const [best] = teams
    const [isCut, count] = [teams.length > TOP, teams.length]
    return `<section data-group>
<h2 id="${id}">${html(title)}</h2>
<p>${html(t.most, { names: nameList(best), dps: fmtInt(best.dps) })} ${isCut ? html(t.someShown, { count: TOP, of: count }) : html(t.allShown, { count })} ${html(t.traveler)}</p>
${table(teams.slice(0, TOP))}
</section>`
  }
  const pick = (who: string, team: Team, more: string) => `<li>
<h3>${html(who)}</h3>
<a href="${to(teamPath(team))}"><span class="strip">${team.members.map((member) => `<span class="${characterOf(site, member.character).element}">${portrait(view, member)}</span>`).join('')}</span>
<strong class="figure">${fmtInt(team.dps)}<small>DPS</small></strong>
<span>${esc(teamName(team, language))}</span></a>
${more}</li>`
  const body = `<section class="opening plain">
<h1>${html(t.heading)}</h1>
<p class="lead">${html(t.lead, { count: teams.length, enemy: words.enemy })}</p>
</section>
<h2>${html(t.bestWith)}</h2>
<ul class="picks">
${pick(t.any, first, `<a href="#all">${html(t.allTeams)}</a>`)}
${few
  .map(({ id, who, teams }) =>
    pick(
      who,
      teams[0],
      `<a href="#${id}">${teams.length > TOP ? html(t.theBest, { count: TOP }) : html(t.all, { count: teams.length })}</a>`
    )
  )
  .join('\n')}
</ul>
${finder(view)}
<section data-group>
<h2 id="all">${html(t.allTeams)}</h2>
<p class="note">${html(t.noTierList)}</p>
${table(teams)}
${teams.length > FIRST ? `<button type="button" class="rest" data-after="${FIRST}" hidden>${html(t.all, { count: teams.length })}</button>` : ''}
</section>
${few.map(section).join('\n')}
<h2>${html(words.howCalculated)}</h2>
${method(data, language)}
<h2>${html(t.use)}</h2>
<p>${html(t.useText, { site: siteName }, [to(DATA_CSV), to(DATA_JSON)])}</p>
<h2>${html(t.another)}</h2>
<p>${html(
    // juanlab: without the page for AI agents, not the sentence that links to it
    opts.agentsPage === false
      ? t.anotherText.replace(/\s*[^.!?。]*<2>.*?<\/2>[^.!?。]*[.!?。]?/, '')
      : t.anotherText,
    { site: siteName },
    [to(CALCULATOR_PATH), to(''), to('mcp/')]
  )}</p>`
  return page({
    opts,
    path: TEAMS_PATH,
    language,
    title: fill(t.title, { count: teams.length, game }),
    description: fill(t.description, { count: teams.length }),
    body,
    tips: tipsOf(view),
    dateModified: data.generated,
    breadcrumb: [
      { name: siteName, path: '' },
      { name: shell.teams, path: TEAMS_PATH },
    ],
    extraLd: [
      ...(language === ENGLISH ? [datasetLd(opts, data)] : []),
      {
        '@type': 'ItemList',
        itemListElement: teams.map((team, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: `${teamLabel(team, language)}: ${teamName(team, language)}`,
          url: opts.siteUrl + teamPath(team),
        })),
      },
    ],
  })
}
