/**
 * What the computed teams (see teams.mts) say about a character, for their page: the short answers
 * first, then the numbers behind them
 */
import type { Upgrades } from './facts'
import { setsTable, weaponsTable, wornText } from './gearTables.mts'
import { ENGLISH } from './language.mts'
import {
  bar,
  beside,
  characterOf,
  mainStats,
  portrait,
  setTiles,
  teamRows,
  type View,
  weaponTile,
  withoutName,
} from './parts.mts'
import { esc, fmtInt, list, pct } from './shell.mts'
import {
  mainsText,
  names,
  shortName,
  type Team,
  type TeamMember,
  type Teams,
  teamLabel,
  teamName,
  teamPath,
} from './teams.mts'
import { fill } from './texts'
import { constellationsText, legend, rotationUse, setsText } from './words'
import { written } from './written.mts'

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
function usualRange(values: number[]): [number, number] {
  const sorted = [...values].sort((a, b) => a - b)
  const odd = sorted.length >= 6 ? Math.floor(sorted.length / 4) : 0
  return [Math.round(sorted[odd]), Math.round(sorted[sorted.length - 1 - odd])]
}

export const energyNeedOf = ({ member }: OwnTeam) =>
  Math.max(100, member.energyRecharge.needs)
export const usualNeed = (own: OwnTeam[]) => usualRange(own.map(energyNeedOf))

/** "120% to 180%", or "100%" */
export function energyRange(own: OwnTeam[], { texts, percent } = ENGLISH) {
  const [least, most] = usualNeed(own).map(percent)
  return least === most ? most : fill(texts.words.range, { least, most })
}

function energyText(own: OwnTeam[]) {
  const range = energyRange(own)
  if (range === '100%') return 'no more than everyone has'
  return range.includes(' to ') ? 'depending on the team' : ''
}

/** How much more (%) than `base` */
export const gain = (dps: number, base: number) => (dps / base - 1) * 100
export const gainText = (dps: number, base: number, { percent } = ENGLISH) => {
  const more = gain(dps, base)
  return Math.abs(more) < TIE
    ? `±${percent(0)}`
    : `${more > 0 ? '+' : '-'}${percent(Math.abs(more))}`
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

/** What C1, C2 and C6 add, next to each other */
function constellationBars({ free }: Upgrades) {
  const [base] = free
  const gains = [1, 2, 6].map((c) => ({ c, more: gain(free[c], base) }))
  const most = Math.max(1, ...gains.map(({ more }) => more))
  return gains
    .map(
      ({ c, more }) =>
        `<span>C${c}</span>${bar((more / most) * 100)}<b>${gainText(free[c], base)}</b>`
    )
    .join('')
}

/** Everyone in the team by their art, the share each has of the damage below */
export const teamCards = (view: View, team: Team, here?: string) =>
  `<ul class="cards">${team.members
    .map((member, i) => {
      const { element, path, name } = characterOf(view, member.character)
      const content = `${portrait(view, member, i === 0)}<span class="under"><b>${esc(shortName(name))}</b><span>${pct(Math.round(member.sharePercent))}</span></span>`
      return `<li class="${element}">${name === here ? content : `<a href="${view.to(path)}">${content}</a>`}</li>`
    })
    .join('')}</ul>`

function atAGlance(
  view: View,
  name: string,
  best: BestBuild,
  upgrades: Upgrades
) {
  const { own, team, weapon, freeWeapon, sets } = best
  const other = otherBest(best)
  const teamLink = (each: Team, text: string) =>
    `<a href="${view.to(teamPath(each))}">${esc(text)}</a>`
  const energy = energyText(own)
  return `<section class="glance ${characterOf(view, name).element}">
<div class="best">
<div>
<h2>${esc(name)} at a glance</h2>
<p>Best team: ${teamLink(team, teamLabel(team))}</p>
<strong class="figure">${fmtInt(team.dps)}<small>DPS</small></strong>
${other ? `<p class="note">${other.label}: ${teamLink(other.team, teamName(other.team))}, ${fmtInt(other.team.dps)} DPS</p>\n` : ''}</div>
${teamCards(view, team, name)}
</div>
<dl class="facts">
<div><dt>Weapon</dt><dd>${beside(weaponTile(view, weapon.weapon, 52), `<b>${esc(weapon.weapon)}</b> R${weapon.refinement}<small>${weapon.rarity}★, ${esc(weapon.from)}</small>`)}</dd>${
    freeWeapon && freeWeapon !== weapon
      ? `<dd>${beside(weaponTile(view, freeWeapon.weapon, 52), `<b>${esc(freeWeapon.weapon)}</b> R${freeWeapon.refinement}<small>Not from a limited banner: ${pct(freeWeapon.percentOfBest)} of its team DPS</small>`)}</dd>`
      : ''
  }</div>
<div><dt>Artifacts</dt><dd>${beside(setTiles(view, sets.sets, 52), `<b>${esc(sets.sets)}</b>`)}</dd><dd>${mainStats(sets.mainStats.split(' / '))}</dd></div>
<div><dt>Energy Recharge</dt><dd class="value">${energyRange(own)}</dd>${energy && `<dd><small>${energy}</small></dd>`}</div>
<div><dt>Constellations</dt><dd class="adds">${constellationBars(upgrades)}</dd><dd><small>of the team's DPS</small></dd></div>
</dl>
</section>`
}

function teamsTable(view: View, title: string, name: string, own: OwnTeam[]) {
  const shown = own.slice(0, LISTED)
  if (!shown.length) return ''
  const memberIn = (team: Team) =>
    shown.find((each) => each.team === team)!.member
  const rows = teamRows(
    view,
    shown.map(({ team }) => team),
    {
      cells(team) {
        const member = memberIn(team)
        const { weapon, sets } = member
        return `<td class="build">${beside(
          `${weaponTile(view, weapon.name, 44)}${setTiles(view, setsText(sets), 44)}`,
          `<b>${esc(weapon.name)}</b> R${weapon.refinement}, ${esc(setsText(sets))}<small>${esc(mainsText(member))}</small><small>${wornText(member)}</small>`
        )}</td>`
      },
    }
  )
  return `<h2>${esc(title)}</h2>
<table class="teams worn"><thead><tr><th></th><th>Team, and who does how much of the damage</th><th>${esc(name)}'s build</th><th class="n">Team DPS</th></tr></thead><tbody>
${rows}
</tbody></table>
${own.length > shown.length ? `<p class="note">The best ${LISTED} of ${own.length}. <a href="${view.to('teams/')}">All teams</a></p>` : ''}`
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

/** The team's DPS at each constellation: two bars each where there is a weapon to compare */
function upgradesTable(name: string, best: OwnTeam, upgrades: Upgrades) {
  const { members, free, weapon, withWeapon } = upgrades
  const [base] = free
  const most = Math.max(...free, ...(withWeapon ?? []))
  const cell = (dps: number, kind: string, isBase = false) =>
    `<td class="n">${bar((dps / most) * 100, kind)}<span><b>${fmtInt(dps)}</b>${isBase ? '' : ` <small>${gainText(dps, base)}</small>`}</span></td>`
  const kind = withWeapon ? 'late' : ''
  return `<h2>${esc(weapon ? `${name}: C1 or ${weapon.name}?` : `What ${name}'s constellations add`)}</h2>
<div class="columns split">
<table class="levels"><thead><tr><th></th><th${withWeapon ? '' : ' class="own"'}>Best free weapon</th>${weapon ? `<th class="own">${esc(weapon.name)} R${weapon.refinement}</th>` : ''}</tr></thead><tbody>
${free
  .map(
    (dps, c) =>
      `<tr><th scope="row">C${c}</th>${cell(dps, kind, c === 0)}${withWeapon ? cell(withWeapon[c], '') : ''}</tr>`
  )
  .join('\n')}
</tbody></table>
<div>
<p class="lead">${upgradesAnswer(upgrades, best.member)}</p>
<p class="note">The team's DPS with ${esc(list(members.filter((member) => member !== name)))}, everyone's builds made anew each time. Free: not from a limited banner. ${rotationNote(name, best, upgrades)}</p>
</div>
</div>`
}

/** The team's rotation, and those that do more with some of their constellations or with their weapon */
function rotationsText(
  view: View,
  name: string,
  { team }: OwnTeam,
  { weapon, rotations = [] }: Upgrades
) {
  const members = names(team)
  const reads = legend(
    ...[team, ...rotations].flatMap(({ rotation, opener }) => [
      rotation,
      opener,
    ])
  )
  return `<h2>${esc(name)}'s rotation in this team</h2>
${[
  written(view, members, team, reads),
  ...rotations.map(
    (other) =>
      `<h3>This one does more ${esc(rotationUse(other, weapon))}</h3>\n${written(view, members, other)}`
  ),
].join('\n')}`
}

/** The character's part in the computed teams; `hasRankings`: their page ranks weapons and sets itself */
export function characterInTeams(
  view: View,
  name: string,
  hasRankings: boolean
) {
  const { data } = view
  const best = bestBuild(name, data)
  if (!best) return undefined
  const { team, member, around, others } = best
  const upgrades = data.upgrades[name]
  const isMain = team.mainDps === name
  const tables = [
    teamsTable(
      view,
      isMain ? `Best ${name} teams` : `${name} as the main DPS`,
      name,
      around
    ),
    teamsTable(
      view,
      isMain ? `Other teams with ${name}` : `Best teams with ${name}`,
      name,
      others
    ),
  ]
  return {
    best: team,
    summary: atAGlance(view, name, best, upgrades),
    sections: [
      ...(isMain ? tables : tables.reverse()),
      '<p class="note">Without weapons from limited banners. Each team\'s page has its rotation and the best weapons for every member.</p>',
      ...(hasRankings
        ? []
        : [
            `<div class="columns">
<section>
<h2>Best weapons for ${esc(name)}</h2>
<p class="note">In the team with ${esc(list(withoutName(team, name)))}. Less than about 2% apart is a tie.</p>
${weaponsTable(view, member)}
</section>
<section>
<h2>Best artifact sets for ${esc(name)}</h2>
<p class="note">In the same team, with ${esc(member.setsWith)}. Shares of the team's DPS.</p>
${setsTable(view, member)}
</section>
</div>`,
          ]),
      upgradesTable(name, best, upgrades),
      rotationsText(view, name, best, upgrades),
    ].join('\n'),
  }
}
