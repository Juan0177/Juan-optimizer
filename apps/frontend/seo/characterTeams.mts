/**
 * What the computed teams (see teams.mts) say about a character, for their page: the short answers
 * first, then the numbers behind them
 */
import type { Upgrades } from './facts'
import { ENGLISH } from './language.mts'
import { code, esc, fmtInt, list, pct } from './shell.mts'
import {
  energyNeed,
  mainsText,
  names,
  rowsOf,
  setsTable,
  type Team,
  type TeamMember,
  type Teams,
  teamLabel,
  teamName,
  teamPath,
  weaponsTable,
} from './teams.mts'
import { fill } from './texts'
import { constellationsText, legend, rotationUse, setsText } from './words'

/** As many teams as their page lists */
const LISTED = 12
/** A difference (%) less than this is none: another build of the same worth */
const TIE = 0.5
/** What differs by less than this (%) is not worth more than the other */
const SAME_WORTH = 2

export interface OwnTeam {
  team: Team
  member: TeamMember
}

export const teamsOf = (name: string, { teams }: Teams): OwnTeam[] =>
  teams.flatMap((team) => {
    const member = team.members.find((m) => m.character === name)
    return member ? [{ team, member }] : []
  })

export const isInTeams = (name: string, data: Teams) =>
  teamsOf(name, data).length > 0

const isLimited = ({ from }: TeamMember['bestWeapons'][number]) =>
  from === 'limited banner'

const teamWith = (members: string[], own: OwnTeam[]) =>
  own.find(({ team }) => names(team).join() === members.join())

/**
 * Their build in the team they are judged in: the best weapon, the best one that is not from a
 * limited banner, the best sets
 */
export function bestBuild(name: string, data: Teams) {
  const own = teamsOf(name, data)
  const best = data.upgrades[name] && teamWith(data.upgrades[name].members, own)
  if (!best) return undefined
  const { member } = best
  return {
    ...best,
    own,
    around: own.filter(({ team }) => team.mainDps === name),
    others: own.filter(({ team }) => team.mainDps !== name),
    weapon: member.bestWeapons[0],
    freeWeapon: member.bestWeapons.find((weapon) => !isLimited(weapon)),
    sets: member.bestSets[0],
  }
}
type BestBuild = NonNullable<ReturnType<typeof bestBuild>>

/** The best team built around them, and what their constellations add there */
export function asMainDps(name: string, data: Teams) {
  const upgrades = data.asMainDps[name] ?? data.upgrades[name]
  const best = upgrades && teamWith(upgrades.members, teamsOf(name, data))
  return best?.team.mainDps === name ? { team: best.team, upgrades } : undefined
}

/** The middle half of the values, where there are enough of them to have odd ones out */
function usualRange(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  const odd = sorted.length >= 6 ? Math.floor(sorted.length / 4) : 0
  return [sorted[odd], sorted[sorted.length - 1 - odd]].map(Math.round)
}

export const energyNeedOf = ({ member }: OwnTeam) =>
  Math.max(100, member.energyRecharge.needs)

/** "120% to 180%", or "100%" */
export function energyRange(own: OwnTeam[], { texts, percent } = ENGLISH) {
  const [least, most] = usualRange(own.map(energyNeedOf)).map(percent)
  return least === most ? most : fill(texts.words.range, { least, most })
}

function energyText(own: OwnTeam[]) {
  const range = energyRange(own)
  if (range === '100%') return `${range}: no more than everyone has`
  return range.includes(' to ') ? `${range}, depending on the team` : range
}

/** How much more (%) than `base` */
export const gain = (dps: number, base: number) => (dps / base - 1) * 100
export const gainText = (dps: number, base: number, { percent } = ENGLISH) => {
  const more = gain(dps, base)
  return Math.abs(more) < TIE
    ? `±${percent(0)}`
    : `${more > 0 ? '+' : '-'}${percent(Math.abs(more))}`
}

function upgradesText({ free }: Upgrades) {
  const [base] = free
  return [1, 2, 6].map((c) => `C${c} ${gainText(free[c], base)}`).join(', ')
}

const adds = (more: number) => (more < TIE ? 'nothing' : pct(more))

/** Another limited weapon that does more for them than their own */
function strongerWeapon({ weapon }: Upgrades, { bestWeapons }: TeamMember) {
  const best = bestWeapons.find(isLimited)
  const own = bestWeapons.find((each) => each.weapon === weapon?.name)
  return best && best.percentOfBest - (own?.percentOfBest ?? 0) >= SAME_WORTH
    ? best
    : undefined
}

/** What to get first, in words that stand by themselves */
function upgradesAnswer(upgrades: Upgrades, member: TeamMember) {
  const { free, weapon, withWeapon } = upgrades
  const [base] = free
  const [, c1, c2, , , , c6] = free.map((dps) => gain(dps, base))
  const later = `C2 adds ${adds(c2)}, C6 ${adds(c6)}.`
  if (!weapon || !withWeapon)
    return `C1 adds ${adds(c1)} to the team's DPS. ${later}`
  const r1 = gain(withWeapon[0], base)
  const first =
    Math.abs(r1 - c1) < SAME_WORTH
      ? 'about the same'
      : `${r1 > c1 ? 'the weapon' : 'C1'} comes first`
  const stronger = strongerWeapon(upgrades, member)
  return `C1 adds ${adds(c1)} to the team's DPS, ${weapon.isSignature ? 'their own weapon, ' : ''}${esc(weapon.name)} R${weapon.refinement}, ${adds(r1)}: ${first}. ${later}${stronger ? ` Of the limited weapons, ${esc(stronger.weapon)} does more in this team.` : ''}`
}

/** Their best team of the other kind, where it says something: built around them, or with more DPS */
function otherBest({ own, around, team }: BestBuild) {
  const [most] = own
  const [main] = around
  if (team !== most.team)
    return { label: 'The most with them in it', team: most.team }
  return main && main.team !== team
    ? { label: 'As the main DPS', team: main.team }
    : undefined
}

function atAGlance(name: string, best: BestBuild, upgrades: Upgrades) {
  const { own, team, weapon, freeWeapon, sets } = best
  const other = otherBest(best)
  const teamText = (each: Team) =>
    `<a href="../${teamPath(each)}">${esc(teamName(each))}</a>: ${fmtInt(each.dps)} DPS`
  return `<section class="summary">
<h2>${esc(name)} at a glance</h2>
<dl>
<dt>Best team</dt><dd>${teamText(team)}${other ? `<br />${other.label}: ${teamText(other.team)}` : ''}</dd>
<dt>Weapon</dt><dd>${esc(weapon.weapon)} R${weapon.refinement}${
    freeWeapon && freeWeapon !== weapon
      ? `<br />Not from a limited banner: ${esc(freeWeapon.weapon)} R${freeWeapon.refinement} (${pct(freeWeapon.percentOfBest)} of its team DPS)`
      : ''
  }</dd>
<dt>Artifacts</dt><dd>${esc(sets.sets)}<br />${esc(sets.mainStats)}</dd>
<dt>Energy Recharge</dt><dd>${energyText(own)}</dd>
<dt>Constellations</dt><dd>${upgradesText(upgrades)} team DPS</dd>
</dl>
<p class="note">Of the ${own.length === 1 ? 'team' : `${own.length} teams`} with ${esc(name)} calculated here, hit by hit, with KQM-standard artifacts. Weapon, artifacts and constellations are for the best team.</p>
</section>`
}

function teamsTable(title: string, name: string, own: OwnTeam[]) {
  const shown = own.slice(0, LISTED)
  if (!shown.length) return ''
  return `<h2>${esc(title)}</h2>
<table><thead><tr><th>Team</th><th>${esc(name)}'s build</th><th class="n">Team DPS</th></tr></thead><tbody>
${rowsOf(
  shown,
  ({ team, member }) =>
    `<td><a href="../${teamPath(team)}">${esc(teamLabel(team))}<small>${esc(teamName(team))}</small></a><small>${esc(name)}: ${pct(member.sharePercent)} of the damage</small></td><td>${esc(member.weapon.name)} R${member.weapon.refinement}, ${esc(setsText(member.sets))}<small>${esc(mainsText(member))}</small><small>${[`${pct(member.energyRecharge.has)} Energy Recharge`, energyNeed(member)].filter(Boolean).join(', ')}</small></td><td class="n">${fmtInt(team.dps)}</td>`
)}
</tbody></table>
${own.length > shown.length ? `<p class="note">The best ${LISTED} of ${own.length}. <a href="../teams/">All teams</a></p>` : ''}`
}

/** The constellations with which the team does less than with the one before, in the same rotation */
const doLess = ({ free }: Upgrades) =>
  free.flatMap((dps, c) =>
    c > 0 && gain(dps, free[c - 1]) <= -SAME_WORTH ? [c] : []
  )

/** Which rotation the numbers by constellation are for */
function rotationNote(
  name: string,
  { team, member }: OwnTeam,
  upgrades: Upgrades
) {
  const { searched, rotations = [] } = upgrades
  const { constellation: usual } = member
  if (searched && team.mainDps === name) {
    const at = [...new Set([usual, ...searched])].sort()
    return `Each is with the best rotation found, searched at ${constellationsText(at)}.`
  }
  const others = rotations.flatMap(({ free = [] }) => free).sort()
  return [
    `The rotation stays the same${others.length ? `, but for ${constellationsText(others)}` : ''}, so a constellation that allows a better one is worth more than this.`,
    ...doLess(upgrades).map(
      (c) => `C${c} even does less than C${c - 1} in it.`
    ),
    usual > 0 &&
      usual < 6 &&
      `It was made for C${usual}: below that, another one may do more.`,
  ]
    .filter(Boolean)
    .join(' ')
}

function upgradesTable(name: string, best: OwnTeam, upgrades: Upgrades) {
  const { members, free, weapon, withWeapon } = upgrades
  const [base] = free
  const cell = (dps: number, isBase = false) =>
    `<td class="n">${fmtInt(dps)}${isBase ? '' : `<small>${gainText(dps, base)}</small>`}</td>`
  return `<h2>${esc(weapon ? `${name}: C1 or ${weapon.name}?` : `What ${name}'s constellations add`)}</h2>
<p>${upgradesAnswer(upgrades, best.member)}</p>
<table><thead><tr><th></th><th class="n">Best free weapon</th>${weapon ? `<th class="n">${esc(weapon.name)} R${weapon.refinement}</th>` : ''}</tr></thead><tbody>
${rowsOf(
  free,
  (dps, c) =>
    `<th scope="row">C${c}</th>${cell(dps, c === 0)}${withWeapon ? cell(withWeapon[c]) : ''}`
)}
</tbody></table>
<p class="note">The team's DPS with ${esc(list(members.filter((member) => member !== name)))}, everyone's builds made anew each time. Free: not from a limited banner. ${rotationNote(name, best, upgrades)}</p>`
}

/** The team's rotation, and those that do more with some of their constellations or with their weapon */
function rotationsText(
  name: string,
  { team }: OwnTeam,
  { weapon, rotations = [] }: Upgrades
) {
  const written = ({ rotation, opener }: Pick<Team, 'rotation' | 'opener'>) =>
    `${code(rotation)}${opener ? `\n<p>The first time:</p>\n${code(opener)}` : ''}`
  return `<h2>${esc(name)}'s rotation in this team</h2>
${[
  written(team),
  ...rotations.map(
    (other) =>
      `<p>This one does more ${esc(rotationUse(other, weapon))}:</p>\n${written(other)}`
  ),
].join('\n')}
<p class="note">${esc(legend(...[team, ...rotations].flatMap(({ rotation, opener }) => [rotation, opener])))}</p>`
}

/** The character's part in the computed teams; `hasRankings`: their page ranks weapons and sets itself */
export function characterInTeams(
  name: string,
  data: Teams,
  hasRankings: boolean
) {
  const best = bestBuild(name, data)
  if (!best) return undefined
  const { team, member, around, others } = best
  const upgrades = data.upgrades[name]
  const withThem = esc(list(names(team)))
  const isMain = team.mainDps === name
  const isMost = team === best.own[0].team
  const tables = [
    teamsTable(
      isMain ? `Best ${name} teams` : `${name} as the main DPS`,
      name,
      around
    ),
    teamsTable(
      isMain ? `Other teams with ${name}` : `Best teams with ${name}`,
      name,
      others
    ),
  ]
  return {
    best: team,
    /** Their best team in a sentence that stands by itself */
    answer: `${isMost ? `${esc(name)}'s best team here` : `The best team here built around ${esc(name)}`} is ${withThem}, with <strong>${fmtInt(team.dps)} DPS</strong> in version ${esc(data.game)}.`,
    summary: atAGlance(name, best, upgrades),
    sections: [
      ...(isMain ? tables : tables.reverse()),
      '<p class="note">Without weapons from limited banners. Each team\'s page has its rotation and the best weapons for every member.</p>',
      ...(hasRankings
        ? []
        : [
            `<h2>Best weapons for ${esc(name)}</h2>\n${weaponsTable(member)}`,
            `<h2>Best artifact sets for ${esc(name)}</h2>\n${setsTable(member)}`,
            `<p class="note">Shares of the team's DPS, in the team of ${withThem}. Less than about 2% apart is a tie.</p>`,
          ]),
      upgradesTable(name, best, upgrades),
      rotationsText(name, best, upgrades),
    ].join('\n'),
  }
}
