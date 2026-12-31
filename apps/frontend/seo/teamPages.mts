/**
 * The team pages: `/teams/` and `/teams/<members>/`, each known team's DPS, builds, Energy needs and
 * rankings
 */
import { asCommand } from './agents.mts'
import { DATA_CSV, DATA_JSON, datasetLd } from './data.mts'
import { isFiveStar } from './facts'
import { ENGLISH, type Language } from './language.mts'
import {
  CALCULATOR_PATH,
  code,
  esc,
  fmtInt,
  list,
  type Options,
  page,
  pct,
  TEAMS_PATH,
} from './shell.mts'
import {
  calculatorLink,
  energyNeed,
  legendOf,
  mainsText,
  names,
  rowsOf,
  type SiteCharacter,
  setsTable,
  shortName,
  type Team,
  type TeamMember,
  type Teams,
  teamLabel,
  teamName,
  teamPath,
  weaponsTable,
} from './teams.mts'
import { fill } from './texts'
import { ENEMY, setsText } from './words'

/** What every page of numbers says of how they came about */
export const method = (
  { generated: date, version }: Teams,
  { texts, html } = ENGLISH
) => `<ul>
${texts.method.map((text) => `<li>${html(text, { enemy: texts.words.enemy, version, date })}</li>`).join('\n')}
</ul>`

function memberRankings(member: TeamMember) {
  const name = esc(member.character)
  return `<h3>Best weapons for ${name} in this team</h3>
${weaponsTable(member)}
<h3>Best artifact sets for ${name} in this team</h3>
${setsTable(member)}`
}

/** The team as a command: something to change and compare with */
const commandFor = (team: Team) =>
  asCommand('simulate_team', {
    members: names(team).map((character) => ({ character })),
  })

const sourceLink = ({ name, url }: Team['source']) =>
  url ? `<a href="${esc(url)}">${esc(name)}</a>` : esc(name)

export function teamPage(
  opts: Options,
  data: Teams,
  team: Team,
  characters: SiteCharacter[]
) {
  const { members, source, guide } = team
  const path = teamPath(team)
  const main = members.find((m) => m.character === team.mainDps) ?? members[0]
  const linked = (name: string) => {
    const found = characters.find((c) => c.name === name)
    return found ? `<a href="../../${found.path}">${esc(name)}</a>` : esc(name)
  }
  const related = data.teams.filter(
    (other) => other !== team && names(other).includes(team.mainDps)
  )
  const label = teamLabel(team)
  const everyone = names(team)
  const body = `<h1>${esc(label)} DPS: ${esc(teamName(team))}</h1>
<p class="lead"><strong>${esc(label)} does ${fmtInt(team.dps)} DPS</strong>: ${esc(list(everyone))} deal ${fmtInt(team.damagePerRotation)} damage in a rotation of ${team.rotationSeconds} s against ${ENEMY}, with KQM-standard artifacts and no weapons from limited banners.</p>
<section class="summary">
<h2>Damage and Energy Recharge</h2>
<table><thead><tr><th>Character</th><th class="n">DPS</th><th class="n">Share</th><th class="n">Energy Recharge</th></tr></thead><tbody>
${rowsOf(
  members,
  (m) =>
    `<td>${linked(m.character)} C${m.constellation}</td><td class="n">${fmtInt(m.dps)}</td><td class="n">${pct(m.sharePercent)}</td><td class="n">${pct(m.energyRecharge.has)}<small>${energyNeed(m)}</small></td>`
)}
</tbody></table>
</section>
<h2>Builds</h2>
<table><thead><tr><th>Character</th><th>Weapon</th><th>Artifacts</th></tr></thead><tbody>
${rowsOf(
  members,
  (m) =>
    `<td>${esc(m.character)}</td><td>${esc(m.weapon.name)} R${m.weapon.refinement}</td><td>${esc(setsText(m.sets))}<small>${esc(mainsText(m))}</small><small>${fmtInt(m.stats.hp)} HP, ${fmtInt(m.stats.atk)} ATK, ${fmtInt(m.stats.eleMas)} EM, CRIT ${pct(m.stats.critRate_)} / ${pct(m.stats.critDMG_)}</small></td>`
)}
</tbody></table>
<p class="note">Weapons that are not from a limited banner. The rankings below have the others.</p>
<a class="cta" href="${esc(team.link)}">Open this team and use your own builds</a>
<p>Another member, weapon or constellation? <a href="../../${esc(calculatorLink(team))}">Change it in the DPS calculator</a>.</p>
<h2>Rotation</h2>
${code(team.rotation)}
${team.opener ? `<p>The first time:</p>\n${code(team.opener)}\n` : ''}<p>${team.rotationSeconds} s long. From ${sourceLink(source)}.${
    team.notes.length ? ` ${esc(team.notes.join(' '))}` : ''
  }</p>
${
  guide
    ? `<p>The rotation from ${sourceLink(guide.source)} does ${fmtInt(guide.dps)} DPS, with builds made for it:</p>\n${code(guide.rotation)}\n`
    : ''
}<p class="note">${esc(legendOf(team))}</p>
<h2>Weapons and artifacts compared</h2>
<p>How the whole team's DPS changes with one member's weapon or artifact set. Each has its own best main stats and substats. Less than about 2% apart is a tie. What leaves someone short of Energy comes last.</p>
${[main, ...members.filter((m) => m !== main)].map(memberRankings).join('\n')}
<h2>How this was calculated</h2>
${method(data)}
<h2>With your own builds</h2>
<p>Your artifacts, constellations and weapons change the result. <a href="${esc(team.link)}">Open the team in ${esc(opts.siteName)}</a> to use them. ${opts.agentsPage === false ? 'Stellar Optimizer’s program for AI agents' : '<a href="../../mcp/">An AI agent</a>'} can calculate it too, on your own computer, with a command like this one. Add a weapon, a constellation or another character to compare:</p>
${code(commandFor(team))}
${
  related.length
    ? `<h2>More teams with ${esc(team.mainDps)}</h2>\n<ul>${related
        .map(
          (other) =>
            `<li><a href="../../${teamPath(other)}">${esc(teamLabel(other))}: ${esc(teamName(other))}</a>, ${fmtInt(other.dps)} DPS</li>`
        )
        .join('\n')}</ul>\n`
    : ''
}<p><a href="../">All teams</a></p>`
  return page({
    opts,
    path,
    title: `${label} DPS & Rotation: ${everyone.map(shortName).join(', ')}`,
    description: `${list(everyone)} do ${fmtInt(team.dps)} DPS. Rotation, builds, Energy Recharge needs and best weapons, calculated hit by hit.`,
    body,
    dateModified: data.generated,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'Team DPS', path: 'teams/' },
      { name: teamName(team), path },
    ],
  })
}

/** Constellations of 5★ characters beyond C0: they make teams hard to compare */
const extras = (
  team: Team,
  characters: SiteCharacter[],
  { texts, character, constellation }: Language
) =>
  team.members
    .filter(
      (m) =>
        m.constellation > 0 &&
        characters.find((c) => c.name === m.character)?.rarity === 5
    )
    .map((m) =>
      fill(texts.words.characterAt, {
        constellation: constellation(m.constellation),
        character: character(m.character),
      })
    )

function teamsTable(
  teams: Team[],
  characters: SiteCharacter[],
  language: Language
) {
  const { texts, html, to, character, percent } = language
  const { teams: t, words } = texts
  return `<table><thead><tr><th>${words.team}</th><th>${t.mostDamage}</th><th class="n">DPS</th></tr></thead><tbody>
${rowsOf(teams, (team) => {
  const [top] = [...team.members].sort((a, b) => b.dps - a.dps)
  const more = extras(team, characters, language)
  return `<td><a href="${to(teamPath(team))}">${esc(teamLabel(team, language))}<small>${esc(teamName(team, language))}</small></a>${more.length ? `<small>${html(t.with, { names: language.list(more) })}</small>` : ''}</td><td>${esc(character(top.character))}&nbsp;${percent(top.sharePercent)}</td><td class="n">${fmtInt(team.dps)}</td>`
})}
</tbody></table>`
}

/** As many as the lists of teams with few 5★ characters have */
const TOP = 10

/** The best teams for players who have few 5★ characters, most DPS first */
export function fewFiveStars({ teams }: Teams, characters: SiteCharacter[]) {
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

const teamAndDps = (team: Team, language: Language) =>
  `<a href="${language.to(teamPath(team))}">${esc(teamName(team, language))}</a>: ${fmtInt(team.dps)} DPS`

export function teamsPage(
  opts: Options,
  data: Teams,
  characters: SiteCharacter[],
  language: Language
) {
  const { texts, html, to, list, character } = language
  const { teams: t, words, shell } = texts
  const { teams, game } = data
  const { siteName: site } = opts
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
  const section = ({ id, title, teams }: (typeof few)[number]) => {
    const [best] = teams
    const [isCut, count] = [teams.length > TOP, teams.length]
    return `<h2 id="${id}">${html(title)}</h2>
<p>${html(t.most, { names: nameList(best), dps: fmtInt(best.dps) })} ${isCut ? html(t.someShown, { count: TOP, of: count }) : html(t.allShown, { count })} ${html(t.traveler)}</p>
${teamsTable(teams.slice(0, TOP), characters, language)}`
  }
  const body = `<h1>${html(t.heading)}</h1>
<p class="lead">${html(t.lead, {
    count: teams.length,
    enemy: words.enemy,
    first: nameList(first),
    dps: fmtInt(first.dps),
    game,
  })}</p>
<section class="summary">
<h2>${html(t.bestWith)}</h2>
<dl>
<dt>${html(t.any)}</dt><dd>${teamAndDps(first, language)}</dd>
${few
  .map(
    ({ id, who, teams }) =>
      `<dt>${html(who)}</dt><dd>${teamAndDps(teams[0], language)}<br /><a href="#${id}">${teams.length > TOP ? html(t.theBest, { count: TOP }) : html(t.all, { count: teams.length })}</a></dd>`
  )
  .join('\n')}
</dl>
</section>
<h2>${html(t.allTeams)}</h2>
${teamsTable(teams, characters, language)}
<p class="note">${html(t.noTierList)}</p>
${few.map(section).join('\n')}
<h2>${html(words.howCalculated)}</h2>
${method(data, language)}
<h2>${html(t.use)}</h2>
<p>${html(t.useText, { site }, [to(DATA_CSV), to(DATA_JSON)])}</p>
<h2>${html(t.another)}</h2>
<p>${html(
    // juanlab: without the page for AI agents, not the sentence that links to it
    opts.agentsPage === false
      ? t.anotherText.replace(/\s*[^.!?。]*<2>.*?<\/2>[^.!?。]*[.!?。]?/, '')
      : t.anotherText,
    { site },
    [to(CALCULATOR_PATH), to(''), to('mcp/')]
  )}</p>`
  return page({
    opts,
    path: TEAMS_PATH,
    language,
    title: fill(t.title, { count: teams.length, game }),
    description: fill(t.description, { count: teams.length }),
    body,
    dateModified: data.generated,
    breadcrumb: [
      { name: opts.siteName, path: '' },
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
