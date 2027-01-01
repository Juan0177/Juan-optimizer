/** `/<name>/`: a character's best teams, weapons and artifacts in each of their roles, and their talents */
import {
  type Character,
  characterPath,
  plainName,
  siteCharacter,
} from './characters.mts'
import { characterInTeams, isInTeams } from './characterTeams.mts'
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
  BUILDS_PATH,
  CALCULATOR_PATH,
  cap,
  ELEMENT_LABEL,
  esc,
  fmtInt,
  page,
  scriptTag,
} from './shell.mts'
import { talentsView } from './talents.mts'
import type { Teams } from './teams.mts'

const SCRIPT = scriptTag('character.js')

/** Whether its page has numbers of its own */
export const isWorthIndexing = (c: Character, teams: Teams) =>
  isInTeams(plainName(c), teams)

type Own = ReturnType<typeof characterInTeams>

function titleOf({ name }: Character, own: Own) {
  if (!own) return `${name} Optimizer: Build Calculator for Your Own Artifacts`
  return own.roles.length > 1
    ? `${name} Build: DPS & Support Teams, Weapons & Artifacts`
    : `${name} Build: Best Teams, Weapons & Artifacts by DPS`
}

function descriptionOf(c: Character, own: Own) {
  // "the Tsaritsa (Anastasya)" in running text, the plain name otherwise
  const named = c.short === c.name ? c.name : `${c.short} (${c.key})`
  const Short = cap(c.short)
  if (!own)
    return `Optimize ${named}'s Genshin Impact build from your own artifacts: it tries the combinations you own and calculates the damage. Free, in your browser.`
  const most = fmtInt(
    Math.max(...own.roles.map(({ teams: [{ team }] }) => team.dps))
  )
  return own.roles.length > 1
    ? `${Short} as a DPS and as a support: best teams (up to ${most} DPS), weapons, artifacts and Energy Recharge for each, calculated hit by hit.`
    : `${Short}'s best team does ${most} DPS. Best teams, weapons and artifacts, Energy Recharge needs, and what constellations add, calculated hit by hit.`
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
<h1>${esc(name)}${also ? `<small>${esc(also)}</small>` : ''}<i>: </i><span>${own ? 'best teams, weapons and artifacts by DPS' : 'build optimizer for your own artifacts'}</span></h1>
${betaNote(c)}<p class="go stacked"><a class="cta" href="${view.to(`#/characters/${c.key}`)}">Optimize ${esc(c.short)} with your artifacts</a> <a class="cta quiet" href="${calculatorWith(view, c)}">Calculate a team</a>${c.kit.auto ? ' <a class="cta quiet" href="#talents">Talents</a>' : ''}</p>
${splash(view, plainName(c))}
</section>`
}

/** After all the numbers: from what is best for everyone to the player's own */
const withYourOwn = (view: View, c: Character) => `<section class="offer">
${face(view, plainName(c), { size: 64, isNamed: true })}
<div>
<h2>Your own ${esc(plainName(c))}</h2>
<p>The best build from the artifacts you have.</p>
</div>
<p class="go"><a class="cta" href="${view.to(`#/characters/${c.key}`)}">Optimize</a> <a class="cta quiet" href="${calculatorWith(view, c)}">Calculate a team</a></p>
</section>`

export function characterPage(
  site: Site,
  c: Character,
  all: readonly Character[]
) {
  const { opts, data } = site
  const view = viewAt(site, 1)
  const own = characterInTeams(view, plainName(c))
  const related = all.filter((o) => o.element === c.element && o !== c)
  const body = [
    hero(view, c, own),
    own?.html,
    c.kit.auto && talentsView(view, c),
    withYourOwn(view, c),
    related.length &&
      `<h2>More ${ELEMENT_LABEL[c.element]} characters</h2>
${characterTiles(view, related.map(siteCharacter))}`,
    SCRIPT,
  ]
    .filter(Boolean)
    .join('\n')
  return page({
    opts,
    path: characterPath(c),
    title: `${titleOf(c, own)} | ${opts.siteName}`,
    description: descriptionOf(c, own),
    body,
    tips: tipsOf(view),
    index: isWorthIndexing(c, data),
    dateModified: own && data.generated,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'Character builds', path: BUILDS_PATH },
      { name: plainName(c), path: characterPath(c) },
    ],
  })
}
