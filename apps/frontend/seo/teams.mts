/**
 * The team pages: `/teams/` and `/teams/<members>/`, each known team's DPS, builds, Energy needs and
 * rankings. The numbers are in seo-teams.json, made by tools/seo-builds/teams.mjs with the tools AI
 * agents get, so a chat that can only read pages gives the same answer as an agent that calculates.
 */
import { asCommand } from './agents.mts'
import {
  bar,
  code,
  esc,
  fmtInt,
  list,
  type Options,
  page,
  pct,
  slugify,
  stat,
} from './shell.mts'

type RankedWeapon = {
  weapon: string
  refinement: number
  rarity: number
  /** where it comes from, e.g. "limited banner" */
  from: string
  /** the sets it is best with, e.g. "4 Noblesse Oblige" */
  sets: string
  percentOfBest: number
  missesEnergyNeeds?: boolean
}
type RankedSet = {
  sets: string
  percentOfBest: number
  missesEnergyNeeds?: boolean
}
type TeamMember = {
  character: string
  constellation: number
  dps: number
  sharePercent: number
  energyRecharge: { has: number; needs: number }
  weapon: { name: string; refinement: number }
  sets: Record<string, number>
  sands: string
  goblet: string
  circlet: string
  /** as the character screen shows them, by stat key */
  stats: Record<string, number>
  bestWeapons: RankedWeapon[]
  bestSets: RankedSet[]
  /** the weapon the sets are ranked with */
  setsWith: string
}
export type Team = {
  mainDps: string
  dps: number
  rotationSeconds: number
  damagePerRotation: number
  rotation: string
  opener?: string
  source: { name: string; url?: string }
  /** a rotation our own search found, when it does more than the guide's */
  better?: { dps: number; rotation: string }
  notes: string[]
  members: TeamMember[]
  /** opens the team in the app */
  link: string
}
export type Teams = { generated: string; version: string; teams: Team[] }

/** A character as the site calls them, and their page */
export type SiteCharacter = { name: string; path: string; rarity: number }

/** The teams with the names players use: "Tsaritsa" for Anastasya, "Yae Miko" for a rotation's "YaeMiko" */
export function withPlayersNames(
  data: Teams,
  byGameName: Map<string, SiteCharacter>
): Teams {
  const named = (name: string) => byGameName.get(name)?.name ?? name
  const spaced = (rotation: string) =>
    rotation
      .replace(/\b([A-Z][a-z]+)([A-Z][a-z]+)\b/g, '$1 $2')
      .replace(/\b[A-Z][a-z]+\b/g, named)
  return {
    ...data,
    teams: data.teams.map((team) => ({
      ...team,
      mainDps: named(team.mainDps),
      rotation: spaced(team.rotation),
      opener: team.opener && spaced(team.opener),
      better: team.better && {
        ...team.better,
        rotation: spaced(team.better.rotation),
      },
      source: { ...team.source, name: team.source.name.replace(/ \(.*/, '') },
      members: team.members.map((m) => ({
        ...m,
        character: named(m.character),
      })),
    })),
  }
}

const names = (team: Team) => team.members.map((m) => m.character)
export const teamPath = (team: Team) =>
  `teams/${names(team).map(slugify).join('-')}/`
export const teamName = (team: Team) => names(team).join(', ')

const setsText = (sets: Record<string, number>) =>
  Object.entries(sets)
    .sort(([, a], [, b]) => b - a)
    .map(([name, count]) => `${count} ${name}`)
    .join(' + ')
const mainsText = ({ sands, goblet, circlet }: TeamMember) =>
  [sands, goblet, circlet].map(stat).join(' / ')
/** (everyone has 100% to begin with) */
const energyNeed = ({ energyRecharge: { needs } }: TeamMember) =>
  needs > 100 ? `needs ${pct(needs)}` : ''
const rowsOf = <T,>(rows: T[], row: (value: T, index: number) => string) =>
  rows.map((value, i) => `<tr>${row(value, i)}</tr>`).join('\n')
const shareCell = (value: number, missesEnergyNeeds = false) =>
  `<td class="n">${bar(value)}${pct(value)}${missesEnergyNeeds ? '<small>not enough Energy</small>' : ''}</td>`

const ENEMY = 'one level 100 enemy with 10% RES'

/** What can stand in a rotation, and how it reads */
const NOTATION: [RegExp, string][] = [
  [/(?<!h)E\b/, 'E: Elemental Skill'],
  [/\bhE/, 'hE: Skill held'],
  [/\bQ/, 'Q: Elemental Burst'],
  [/\bN\d/, 'N3: three Normal Attacks'],
  [/(?<![A-Za-z])CA?\b/, 'CA or C: Charged Attack'],
  [/\bCD\b/, 'CD: Charged Attack, then a dash'],
  [/\bC\d+D/, 'C2D: two spins of a Charged Attack, then a dash'],
  [/\bC\d*F/, 'CF: Charged Attack with its finisher, C3F after three spins'],
  [/\b[HL]?P\b/, 'P: Plunging Attack, HP from high up'],
  [/\bD\b/, 'D: dash'],
  [/\bJ\b/, 'J: jump'],
  [/\bWK/, 'WK: walk'],
  [/\bW\d/, 'W0.5: wait 0.5 s, W30f: 30 frames'],
  [/\?/, 'E? or Q?: only when it is ready'],
  [/\?\//, 'Q?/N2: N2 when it is not ready'],
  [/!/, 'E!: a second Skill, after a Sacrificial weapon resets it'],
  [/\d\[/, '3[…]: three times'],
  [/bullets=/, 'CA[bullets=4]: fired after four bullets'],
  [/weakspot/, 'CA[weakspot]: hits a weak point'],
]
const legend = (...rotations: (string | undefined)[]) => {
  const written = rotations.join(' ')
  const used = NOTATION.filter(([sign]) => sign.test(written))
  return `${used.map(([, reads]) => reads).join('. ')}.`
}

/** What every page of numbers says of how they came about */
const method = ({ generated, version }: Teams) => `<ul>
<li>The rotation is played hit by hit, with the game's frame data, cooldowns, internal cooldowns, buffs and Energy. The DPS is that of the repeated rotation, with average CRIT.</li>
<li>Enemy: ${ENEMY}. No food, no buffs from the Spiral Abyss or other modes.</li>
<li>Artifacts: 5★ +20 with KQM Standards substats, 20 of the rolls placed for the most team DPS, and enough Energy Recharge for every Elemental Burst in the rotation.</li>
<li>Weapons: the best for the team that is not from a limited banner. Level 90, talents 10.</li>
<li>Computed with Stellar Optimizer ${esc(version)} on ${esc(generated)}.</li>
</ul>`

function memberRankings(member: TeamMember) {
  const name = esc(member.character)
  const usual = member.bestSets[0]?.sets
  return `<h3>Best weapons for ${name} in this team</h3>
<table><thead><tr><th></th><th>Weapon</th><th>From</th><th class="n">Team DPS</th></tr></thead><tbody>
${rowsOf(
  member.bestWeapons,
  (w, i) =>
    `<td class="r">${i + 1}</td><td>${esc(w.weapon)} R${w.refinement}${
      w.sets === usual ? '' : `<small>with ${esc(w.sets)}</small>`
    }</td><td>${w.rarity}★, ${esc(w.from)}</td>${shareCell(w.percentOfBest, w.missesEnergyNeeds)}`
)}
</tbody></table>
<h3>Best artifact sets for ${name} in this team</h3>
<p class="note">With ${esc(member.setsWith)}.</p>
<table><thead><tr><th></th><th>Set</th><th class="n">Team DPS</th></tr></thead><tbody>
${rowsOf(
  member.bestSets,
  (s, i) =>
    `<td class="r">${i + 1}</td><td>${esc(s.sets)}</td>${shareCell(s.percentOfBest, s.missesEnergyNeeds)}`
)}
</tbody></table>`
}

/** The team as a command: something to change and compare with */
const commandFor = (team: Team) =>
  asCommand('simulate_team', {
    members: names(team).map((character) => ({ character })),
  })

export function teamPage(
  opts: Options,
  data: Teams,
  team: Team,
  characters: SiteCharacter[]
) {
  const { members, source, better } = team
  // juanlab: seo-teams.json links to Stellar Optimizer's site; these pages open the team in this one
  const link = team.link.replace(
    /^https:\/\/(www\.)?stellaroptimizer\.com\//,
    opts.siteUrl
  )
  const path = teamPath(team)
  const main = members.find((m) => m.character === team.mainDps) ?? members[0]
  const linked = (name: string) => {
    const found = characters.find((c) => c.name === name)
    return found ? `<a href="../../${found.path}">${esc(name)}</a>` : esc(name)
  }
  const related = data.teams.filter(
    (other) => other !== team && names(other).includes(team.mainDps)
  )
  const body = `<h1>${esc(teamName(team))}: team DPS</h1>
<p class="lead"><strong>${fmtInt(team.dps)} DPS</strong>: this team does ${fmtInt(team.damagePerRotation)} damage in a rotation of ${team.rotationSeconds} s against ${ENEMY}.</p>
<section class="summary">
<h2>Damage and Energy</h2>
<table><thead><tr><th>Character</th><th class="n">DPS</th><th class="n">Share</th><th class="n">Energy</th></tr></thead><tbody>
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
<a class="cta" href="${esc(link)}">Open this team and use your own builds</a>
<h2>Rotation</h2>
${code(team.rotation)}
${team.opener ? `<p>The first time:</p>\n${code(team.opener)}\n` : ''}<p>${team.rotationSeconds} s long. From ${source.url ? `<a href="${esc(source.url)}">${esc(source.name)}</a>` : esc(source.name)}.${
    team.notes.length ? ` ${esc(team.notes.join(' '))}` : ''
  }</p>
${
  better
    ? `<p>With the same builds, a rotation ${esc(opts.siteName)} found does ${fmtInt(better.dps)} DPS (${pct((better.dps / team.dps - 1) * 100)} more):</p>\n${code(better.rotation)}\n`
    : ''
}<p class="note">${esc(legend(team.rotation, team.opener, better?.rotation))}</p>
<h2>Weapons and artifacts compared</h2>
<p>How the whole team's DPS changes with one member's weapon or artifact set. Each has its own best main stats and substats. Less than about 2% apart is a tie. What leaves someone short of Energy comes last.</p>
${[main, ...members.filter((m) => m !== main)].map(memberRankings).join('\n')}
<h2>How this was calculated</h2>
${method(data)}
<h2>With your own builds</h2>
<p>Your artifacts, constellations and weapons change the result. <a href="${esc(link)}">Open the team in ${esc(opts.siteName)}</a> to use them. ${opts.agentsPage === false ? 'Stellar Optimizer’s program for AI agents' : '<a href="../../mcp/">An AI agent</a>'} can calculate it too, on your own computer, with a command like this one. Add a weapon, a constellation or another character to compare:</p>
${code(commandFor(team))}
${
  related.length
    ? `<h2>More teams with ${esc(team.mainDps)}</h2>\n<ul>${related
        .map(
          (other) =>
            `<li><a href="../../${teamPath(other)}">${esc(teamName(other))}</a>: ${fmtInt(other.dps)} DPS</li>`
        )
        .join('\n')}</ul>\n`
    : ''
}<p><a href="../">All teams</a></p>`
  return page({
    opts,
    path,
    title: `${teamName(team)}: Team DPS, Rotation & Builds | ${opts.siteName}`,
    description: `${fmtInt(team.dps)} DPS: the rotation, builds, Energy Recharge needs and best weapons of ${list(names(team))}, calculated hit by hit.`,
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
const extras = (team: Team, characters: SiteCharacter[]) =>
  team.members
    .filter(
      (m) =>
        m.constellation > 0 &&
        characters.find((c) => c.name === m.character)?.rarity === 5
    )
    .map((m) => `C${m.constellation} ${m.character}`)

export function teamsPage(
  opts: Options,
  data: Teams,
  characters: SiteCharacter[]
) {
  const { teams } = data
  const body = `<h1>Genshin Impact team DPS</h1>
<p class="lead">${teams.length} teams, each played hit by hit with its own rotation and KQM-standard builds, all with the same rules: ${ENEMY}, and no weapons from limited banners.</p>
<table><thead><tr><th>Team</th><th>Most damage from</th><th class="n">DPS</th></tr></thead><tbody>
${rowsOf(teams, (team) => {
  const [top] = [...team.members].sort((a, b) => b.dps - a.dps)
  const more = extras(team, characters)
  return `<td><a href="../${teamPath(team)}">${esc(teamName(team))}</a>${more.length ? `<small>with ${esc(list(more))}</small>` : ''}</td><td>${esc(top.character)}, ${pct(top.sharePercent)}</td><td class="n">${fmtInt(team.dps)}</td>`
})}
</tbody></table>
<p class="note">This is no tier list. It has one enemy only, another rotation may do more or less, and teams differ in how many 5★ characters they need. 5★ characters are at C0 unless it says otherwise, 4★ characters at C6.</p>
<h2>How this was calculated</h2>
${method(data)}
<h2>Another team, or your own builds</h2>
<p>Put any team together in <a href="../">${esc(opts.siteName)}</a>, with your own characters and artifacts, for free and without an account.${opts.agentsPage === false ? '' : ' Or let <a href="../mcp/">an AI agent such as ChatGPT or Claude</a> calculate it for you.'}</p>`
  return page({
    opts,
    path: 'teams/',
    title: `Genshin Impact Team DPS: ${teams.length} Teams Compared | ${opts.siteName}`,
    description: `The DPS of ${teams.length} Genshin Impact teams, calculated with the same rules: rotations, builds, Energy Recharge needs and every member's best weapons.`,
    body,
    dateModified: data.generated,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'Team DPS', path: 'teams/' },
    ],
    extraLd: [
      {
        '@type': 'ItemList',
        itemListElement: teams.map((team, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: teamName(team),
          url: opts.siteUrl + teamPath(team),
        })),
      },
    ],
  })
}

/** On a character's page: their teams, with what they do and wear there */
export function teamsWith(name: string, { teams }: Teams) {
  const found = teams.flatMap((team) => {
    const member = team.members.find((m) => m.character === name)
    return member ? [{ team, member }] : []
  })
  if (!found.length) return ''
  return `<h2>Teams with ${esc(name)}</h2>
<table><thead><tr><th>Team</th><th>${esc(name)}'s build</th><th class="n">Team DPS</th></tr></thead><tbody>
${rowsOf(
  found,
  ({ team, member }) =>
    `<td><a href="../${teamPath(team)}">${esc(teamName(team))}</a><small>${esc(name)}: ${pct(member.sharePercent)} of the damage</small></td><td>${esc(member.weapon.name)} R${member.weapon.refinement}, ${esc(setsText(member.sets))}<small>${esc(mainsText(member))}</small><small>${[`${pct(member.energyRecharge.has)} Energy Recharge`, energyNeed(member)].filter(Boolean).join(', ')}</small></td><td class="n">${fmtInt(team.dps)}</td>`
)}
</tbody></table>
<p class="note">Played hit by hit with KQM-standard artifacts and no weapons from limited banners. Each team's page has its rotation, and the best weapons and artifact sets for every member.</p>
`
}
