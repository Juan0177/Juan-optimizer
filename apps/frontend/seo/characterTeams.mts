/**
 * What the computed teams (see teams.mts) say about a character, for their page: each role they
 * have in them by itself, the short answers first, then the numbers behind them
 */
import type { Upgrades } from './facts'
import { setsTable, weaponsTable, wornText } from './gearTables.mts'
import { ENGLISH } from './language.mts'
import {
  allTeamsWith,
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
import { type OwnTeam, rolesIn, type TeamRole, teamsOf } from './roles.mts'
import { cap, esc, fmtInt, list, pct } from './shell.mts'
import {
  bestOfKinds,
  mainsText,
  names,
  shortName,
  type Team,
  type TeamMember,
  type Teams,
  teamLabel,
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
export const isInTeams = (name: string, { teams }: Teams) =>
  teamsOf(name, teams).length > 0

const isLimited = ({ from }: TeamMember['bestWeapons'][number]) =>
  from === 'limited banner'

/** The best sets in the best of these teams; of those worth the same, what most of the teams wear */
function bestSetsIn(teams: readonly OwnTeam[]) {
  const { bestSets } = teams[0].member
  const wornIn = (sets: string) =>
    teams.filter(({ member }) => setsText(member.sets) === sets).length
  return bestSets
    .filter(
      ({ percentOfBest }) => bestSets[0].percentOfBest - percentOfBest <= TIE
    )
    .reduce((a, b) => (wornIn(b.sets) > wornIn(a.sets) ? b : a))
}

/** The best weapon, the best one that is not from a limited banner, the best sets */
export function buildIn(teams: readonly OwnTeam[]) {
  const { bestWeapons } = teams[0].member
  return {
    weapon: bestWeapons[0],
    freeWeapon: bestWeapons.find((weapon) => !isLimited(weapon)),
    sets: bestSetsIn(teams),
  }
}

/**
 * " with Exaiphanes Blade R1": what the team's DPS is with, where the best build is another one. No
 * team has weapons from limited banners, so most do more with the best weapon than their DPS says
 */
export function dpsWith(
  { member: { weapon, sets } }: OwnTeam,
  best: Pick<ReturnType<typeof buildIn>, 'weapon' | 'sets'>
) {
  const isBestWeapon =
    weapon.name === best.weapon.weapon &&
    weapon.refinement === best.weapon.refinement
  const worn = setsText(sets)
  const other = [
    !isBestWeapon && `${weapon.name} R${weapon.refinement}`,
    worn !== best.sets.sets && worn,
  ].filter(Boolean)
  return other.length ? ` with ${other.join(' and ')}` : ''
}

export interface Role extends TeamRole {
  /** What their constellations add in the best of its teams */
  upgrades: Upgrades
}

/** The one they are known for comes first */
export const rolesOf = (name: string, { teams, upgrades }: Teams): Role[] =>
  rolesIn(name, teams).flatMap((role) => {
    const each = upgrades[name]?.[role.id]
    return each ? [{ ...role, upgrades: each }] : []
  })

/** Their build in the best team of the role they are known for */
export function bestBuild(name: string, data: Teams) {
  const roles = rolesOf(name, data)
  if (!roles.length) return undefined
  const [{ upgrades, teams }] = roles
  const [best] = teams
  return {
    ...best,
    ...buildIn(teams),
    upgrades,
    own: roles.flatMap(({ teams }) => teams),
  }
}

/** The best team they are the DPS of, and what their constellations add there */
export function asDps(name: string, data: Teams) {
  const role = rolesOf(name, data).find(({ id }) => id === 'dps')
  return role && { team: role.teams[0].team, upgrades: role.upgrades }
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
  if (range === '100%') return 'no extra needed'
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

/** What to get first */
function upgradesAnswer({ free, weapon, withWeapon }: Upgrades) {
  const adds = (more: number) => (more < TIE ? 'nothing' : pct(more))
  const [base, first] = free
  const constellation = { name: 'C1', more: gain(first!, base!) }
  if (!weapon || !withWeapon)
    return `C1 adds ${adds(constellation.more)} to the team's DPS.`
  const own = {
    name: `${esc(weapon.name)} R${weapon.refinement}`,
    more: gain(withWeapon[0]!, base!),
  }
  const [more, less] = [constellation, own].sort((a, b) => b.more - a.more)
  if (more!.more < TIE)
    return `Neither C1 nor ${own.name} adds anything to the team's DPS.`
  return more!.more - less!.more < SAME_WORTH
    ? `About the same: ${more!.name} adds ${adds(more!.more)} to the team's DPS, ${less!.name} ${adds(less!.more)}.`
    : `${more!.name} comes first: it adds ${adds(more!.more)} to the team's DPS, ${less!.name} ${adds(less!.more)}.`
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
  title: string,
  { teams, upgrades }: Role
) {
  const [best] = teams
  const { team } = best
  const build = buildIn(teams)
  const { weapon, freeWeapon, sets } = build
  const worn = dpsWith(best, build)
  const energy = energyText(teams)
  const weaponView = (
    { weapon: name, refinement }: typeof weapon,
    below: string
  ) =>
    `<dd>${beside(weaponTile(view, { name, refinement }, 52), `<b>${esc(name)}</b> R${refinement}<small>${below}</small>`)}</dd>`
  return `<section class="glance">
<div class="best">
<div>
<h2>${esc(title)}</h2>
<p>Best team: <a href="${view.to(teamPath(team))}">${esc(teamLabel(team))}</a></p>
<strong class="figure">${fmtInt(team.dps)}<small>DPS</small></strong>${worn && `\n<p>${esc(cap(worn.trim()))}</p>`}
</div>
${teamCards(view, team, name)}
</div>
<dl class="facts">
<div><dt>Weapon</dt>${weaponView(weapon, `${weapon.rarity}★, ${esc(weapon.from)}`)}${
    freeWeapon && freeWeapon !== weapon
      ? weaponView(
          freeWeapon,
          `Not from a limited banner: ${pct(freeWeapon.percentOfBest)} of the DPS`
        )
      : ''
  }</div>
<div><dt>Artifacts</dt><dd>${beside(setTiles(view, sets.sets, 52), `<b>${esc(sets.sets)}</b>`)}</dd><dd>${mainStats(sets.mainStats.split(' / '))}</dd></div>
<div><dt>Energy Recharge</dt><dd class="value">${energyRange(teams)}</dd>${energy && `<dd><small>${energy}</small></dd>`}</div>
<div><dt>Constellations</dt><dd class="adds">${constellationBars(upgrades)}</dd><dd><small>of the team's DPS</small></dd></div>
</dl>
</section>`
}

function teamsTable(view: View, title: string, name: string, own: OwnTeam[]) {
  const teams = own.map(({ team }) => team)
  const shown = bestOfKinds(teams, LISTED)
  const rows = teamRows(view, shown, {
    rank: (team) => teams.indexOf(team) + 1,
    cells(team) {
      const { member } = own[teams.indexOf(team)]
      const { weapon, sets } = member
      return `<td class="build">${beside(
        `${weaponTile(view, weapon, 44)}${setTiles(view, setsText(sets), 44)}`,
        `<b>${esc(weapon.name)}</b> R${weapon.refinement}, ${esc(setsText(sets))}<small>${esc(mainsText(member))}</small><small>${wornText(member)}</small>`
      )}</td>`
    },
  })
  return `<h2>${esc(title)}</h2>
<table class="teams worn"><thead><tr><th></th><th>Team, and who does how much of the damage</th><th>${esc(name)}'s build</th><th class="n">Team DPS</th></tr></thead><tbody>
${rows}
</tbody></table>
<p class="note">Without weapons from limited banners.${own.length > shown.length ? ` ${allTeamsWith(view, name)}` : ''}</p>`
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
  if (searched && team.mainDps === name)
    return `Each is with the best rotation found, searched at ${constellationsText([...new Set([usual, ...searched])].sort())}.`
  const others = rotations.flatMap(({ free = [] }) => free).sort()
  return [
    `One rotation for all${others.length ? `, but for ${constellationsText(others)}` : ''}, made for C${usual}: another can do more with other constellations.`,
    ...doLess(upgrades).map((c) => `C${c} does less than C${c - 1} in it.`),
  ].join(' ')
}

/** The team's DPS at each constellation: two bars each where there is a weapon to compare */
function upgradesTable(
  name: string,
  title: string,
  { teams: [best], upgrades }: Role
) {
  const { members, free, weapon, withWeapon } = upgrades
  const [base] = free
  const most = Math.max(...free, ...(withWeapon ?? []))
  const cell = (dps: number, kind: string, isBase = false) =>
    `<td class="n">${bar((dps / most) * 100, kind)}<span><b>${fmtInt(dps)}</b>${isBase ? '' : ` <small>${gainText(dps, base)}</small>`}</span></td>`
  const kind = withWeapon ? 'late' : ''
  return `<h2>${esc(title)}</h2>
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
<p class="lead">${upgradesAnswer(upgrades)}</p>
<p class="note">With ${esc(list(members.filter((member) => member !== name)))}. Free: not from a limited banner. ${rotationNote(name, best, upgrades)}</p>
</div>
</div>`
}

/** The team's rotation, and those that do more with some of their constellations or with their weapon */
function rotationsText(
  view: View,
  title: string,
  { teams: [{ team }], upgrades: { weapon, rotations = [] } }: Role
) {
  const members = names(team)
  const reads = legend(
    ...[team, ...rotations].flatMap(({ rotation, opener }) => [
      rotation,
      opener,
    ])
  )
  return `<h2>${esc(title)}</h2>
${[
  written(view, members, team, reads),
  ...rotations.map(
    (other) =>
      `<h3>This one does more ${esc(rotationUse(other, weapon))}</h3>\n${written(view, members, other)}`
  ),
].join('\n')}`
}

/** `as`: " as a support", where they have another role besides it */
function roleView(view: View, name: string, role: Role, as: string) {
  const { id, teams, upgrades } = role
  const [{ team, member }] = teams
  const { weapon } = upgrades
  return [
    atAGlance(view, name, as ? `${name}${as}` : `${name} at a glance`, role),
    teamsTable(
      view,
      id === 'dps' && !as
        ? `Best ${name} teams`
        : `Best teams with ${name}${as}`,
      name,
      teams
    ),
    `<h2>Best weapons and artifact sets for ${esc(name)}${as}</h2>
<p class="note">In the team with ${esc(list(withoutName(team, name)))}, the sets with ${esc(member.setsWith)}. Less than about 2% apart is a tie.</p>
<div class="columns">
<div>
${weaponsTable(view, member)}
</div>
<div>
${setsTable(view, member)}
</div>
</div>`,
    upgradesTable(
      name,
      weapon
        ? `${name}${as}: C1 or ${weapon.name}?`
        : `What constellations add for ${name}${as}`,
      role
    ),
    rotationsText(view, `${name}'s rotation${as || ' in the best team'}`, role),
  ].join('\n')
}

export const AS: Record<Role['kind'], string> = {
  DPS: ' as the DPS',
  'sub-DPS': ' as a sub-DPS',
  driver: '',
  support: ' as a support',
}

/** With two roles, each is a part of its own, and which one to see is chosen above them (character.js) */
export function characterInTeams(view: View, name: string) {
  const roles = rolesOf(name, view.data)
  if (!roles.length) return undefined
  const { element } = characterOf(view, name)
  const hasBoth = roles.length > 1
  const tab = ({ id, kind, teams: [best] }: Role) =>
    `<a href="#${id}"><b>${cap(kind)}</b><small>up to ${fmtInt(best.team.dps)} DPS</small></a>`
  return {
    roles,
    html: `<div class="${element}">
${hasBoth ? `<nav class="roles">${roles.map(tab).join('')}</nav>\n` : ''}${roles
  .map(
    (role) =>
      `<section class="role"${hasBoth ? ` id="${role.id}"` : ''}>
${roleView(view, name, role, hasBoth ? AS[role.kind] : '')}
</section>`
  )
  .join('\n')}
</div>`,
  }
}
