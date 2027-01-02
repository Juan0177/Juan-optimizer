/** `/<name>/`: a character's best teams, weapons and artifacts in each of their roles, and their talents */
import {
  type Character,
  characterPath,
  plainName,
  siteCharacter,
} from './characters.mts'
import {
  AS,
  buildIn,
  characterInTeams,
  isInTeams,
  type Role,
} from './characterTeams.mts'
import { fightButtons } from './fights.mts'
import { icon } from './markup'
import {
  characterTiles,
  face,
  type Site,
  splash,
  tipsOf,
  type View,
  viewAt,
} from './parts.mts'
import {
  CALCULATOR_PATH,
  cap,
  ELEMENT_LABEL,
  esc,
  fitting,
  fmtInt,
  GUIDES_PATH,
  MAX_DESCRIPTION,
  MAX_TITLE,
  page,
  scriptTag,
} from './shell.mts'
import { numbers, type SwitchedPage, switched } from './switched.mts'
import { talentsView } from './talents.mts'
import type { Teams } from './teams.mts'

const SCRIPT = scriptTag('character.js')

/** Whether its page has numbers of its own */
export const isWorthIndexing = (c: Character, teams: Teams) =>
  isInTeams(plainName(c), teams)

type Own = ReturnType<typeof characterInTeams>

function titleOf({ name }: Character, own: Own, game: string) {
  if (!own) return `${name} Build Optimizer for Genshin Impact`
  const teams = own.roles.length > 1 ? 'DPS & Support Teams' : 'Best Teams'
  const start = `${name} Build for Genshin ${game}: ${teams}`
  return fitting(
    MAX_TITLE,
    `${start}, Weapons, Artifacts`,
    `${start}, Weapons`,
    start
  )
}

/** "Athame Artis (free: Exaiphanes Blade) and 4 A Day Carved From Rising Winds" */
function gearOf({ teams }: Role, hasFree = true) {
  const { weapon, freeWeapon, sets } = buildIn(teams)
  const free =
    hasFree && freeWeapon && freeWeapon !== weapon
      ? ` (free: ${freeWeapon.weapon})`
      : ''
  return `${weapon.weapon}${free} and ${sets.sets}`
}

/** The answer itself, as a search shows it below the title */
export function descriptionOf(c: Character, own: Own, game: string) {
  if (!own)
    return `Optimize ${c.name}'s Genshin Impact build from your own artifacts: it tries the combinations you own and calculates the damage. Free, in your browser.`
  const { roles } = own
  const [first] = roles
  const isSame = new Set(roles.map((role) => gearOf(role))).size === 1
  const start = `${plainName(c)}'s best build`
  const inEach = (hasFree: boolean) =>
    `${start} in Genshin ${game}${roles.map((role) => `${AS[role.kind]}: ${gearOf(role, hasFree)}`).join(';')}.`
  const as = isSame ? '' : AS[first!.kind]
  const most = Math.max(
    ...(isSame ? roles : [first!]).map(({ teams: [best] }) => best!.team.dps)
  )
  // (the DPS is not with a limited weapon, which the best one often is)
  const teams = `Teams up to ${fmtInt(most)} DPS without limited weapons.`
  return fitting(
    MAX_DESCRIPTION,
    ...(isSame ? [] : [inEach(true), inEach(false)]),
    `${start}${as} in Genshin Impact ${game}: ${gearOf(first!)}. ${teams}`,
    `${start}${as} in Genshin ${game}: ${gearOf(first!)}. ${teams}`,
    `${start}${as} in Genshin ${game}: ${gearOf(first!)}.`,
    `${start}${as} in Genshin ${game}: ${gearOf(first!, false)}.`
  )
}

/** A new team in the app with the character in it: who is there to help, after whoever starts on the field */
function newTeamWith(view: View, c: Character, own: Own) {
  const place = own?.roles[0].id === 'support' ? ',' : ''
  return view.to(`#/teams?new=${place}${c.key}`)
}

const calculatorWith = (view: View, c: Character) =>
  view.to(`${CALCULATOR_PATH}?team=${encodeURIComponent(plainName(c))}`)

function betaNote({ short, upcoming, changedIn }: Character) {
  if (upcoming)
    return `<p class="note">${esc(cap(short))} isn't released yet: the numbers follow the current beta data and can still change.</p>\n`
  return changedIn
    ? `<p class="note">The talents and numbers here are from ${esc(changedIn)} and can still change.</p>\n`
    : ''
}

function hero(view: View, c: Character, own: Own) {
  const element = ELEMENT_LABEL[c.element]
  const [, name = c.name, also] = c.name.match(/^(.+?)( \(.+\))$/) ?? []
  return `<section class="hero ${c.element}">
<p class="kind"><span>${icon(c.element)}${element}</span><span>${cap(c.weapon)}</span><span class="stars" role="img" aria-label="${c.rarity} stars">${'★'.repeat(c.rarity)}</span>${c.upcoming ? '<span class="badge">Upcoming character</span>' : ''}</p>
<h1>${esc(name)}${also ? `<small>${esc(also)}</small>` : ''}<i>: </i><span>${own ? 'Genshin Impact build: best teams, weapons and artifacts' : 'Genshin Impact build optimizer for your own artifacts'}</span></h1>
${betaNote(c)}<p class="go stacked"><a class="cta" href="${newTeamWith(view, c, own)}">Optimize ${esc(c.short)} with your artifacts</a> <a class="cta quiet" href="${calculatorWith(view, c)}">Calculate a team</a>${c.kit.auto ? ' <a class="cta quiet" href="#talents">Talents</a>' : ''}</p>
${splash(view, plainName(c))}
</section>`
}

/** After all the numbers: from what is best for everyone to the player's own */
const withYourOwn = (
  view: View,
  c: Character,
  own: Own
) => `<section class="offer">
${face(view, plainName(c), { size: 64, isNamed: true })}
<div>
<h2>Your own ${esc(plainName(c))}</h2>
<p>The best build from the artifacts you have.</p>
</div>
<p class="go"><a class="cta" href="${newTeamWith(view, c, own)}">Optimize</a> <a class="cta quiet" href="${calculatorWith(view, c)}">Calculate a team</a></p>
</section>`

function characterBody(site: Site, c: Character, all: readonly Character[]) {
  const view = viewAt(site, 1)
  const own = characterInTeams(view, plainName(c))
  const related = all.filter((o) => o.element === c.element && o !== c)
  return [
    hero(view, c, own),
    own && `${fightButtons(view)}\n${numbers(own.html)}`,
    c.kit.auto && talentsView(view, c),
    withYourOwn(view, c, own),
    related.length &&
      `<h2>More ${ELEMENT_LABEL[c.element]} characters</h2>
${characterTiles(view, related.map(siteCharacter))}`,
    SCRIPT,
  ]
    .filter(Boolean)
    .join('\n')
}

export function characterPage(
  site: Site,
  c: Character,
  all: readonly Character[]
): Partial<SwitchedPage> & { html: string } {
  const { opts, data } = site
  const view = viewAt(site, 1)
  const name = plainName(c)
  const own = characterInTeams(view, name)
  const pageOf = (parts: { body: string; drawn?: string }) =>
    page({
      ...parts,
      opts,
      path: characterPath(c),
      title: titleOf(c, own, data.game),
      description: descriptionOf(c, own, data.game),
      picture: { file: site.art.preview(c.key), alt: name },
      tips: tipsOf(view),
      index: isWorthIndexing(c, data),
      dateModified: own && data.generated,
      breadcrumb: [
        { name: opts.siteName, path: '' },
        { name: 'Character builds', path: GUIDES_PATH },
        { name, path: characterPath(c) },
      ],
    })
  const bodyOf = (site: Site) => characterBody(site, c, all)
  return own
    ? switched(site, bodyOf, pageOf)
    : { html: pageOf({ body: bodyOf(site) }) }
}
