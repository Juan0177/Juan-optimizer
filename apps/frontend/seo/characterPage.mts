/** `/<name>/`: a character's best teams, weapons and artifacts, and what is known of them */
import { buildSections, setLabel, variantsText } from './characterBuilds.mts'
import { KIT_NOTES } from './characterNotes.mts'
import {
  type Character,
  characterPath,
  plainName,
  siteCharacter,
  weaponName,
} from './characters.mts'
import { characterInTeams, isInTeams } from './characterTeams.mts'
import { icon } from './markup'
import {
  characterTiles,
  type Site,
  splash,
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
  stat,
} from './shell.mts'
import { talentsView } from './talents.mts'
import type { Teams } from './teams.mts'

/** Player shorthand for short texts like meta descriptions: "ATK%/EM/CRIT Rate" */
const statShort = (k: string) =>
  ({ eleMas: 'EM', enerRech_: 'ER' })[k] ?? stat(k).replace(/ Bonus$/, '')

/** Whether its page has numbers of its own */
export const isWorthIndexing = (c: Character, teams: Teams) =>
  c.builds.length > 0 || isInTeams(plainName(c), teams)

type Own = ReturnType<typeof characterInTeams>

function titleOf({ name, builds, support }: Character, own: Own) {
  if (builds.length)
    return support
      ? `${name} Optimizer: Support & DPS Builds, Artifacts & Weapons`
      : `${name} Optimizer: Best DPS Build, Artifacts & Weapons`
  return own
    ? `${name} Build: Best Teams, Weapons & Artifacts by DPS`
    : `${name} Optimizer: Build Calculator for Your Own Artifacts`
}

function descriptionOf(c: Character, own: Own, named: string) {
  const { builds, support } = c
  const [b] = builds
  const Short = cap(c.short)
  if (builds.length > 1)
    return `${Short}${support ? ' as a support, plus' : ':'} computed DPS builds for ${variantsText(builds)}: best sets, main stats and weapons. Optimize yours, free.`
  if (b) {
    const [{ sands, goblet, circlet }] = b.mains
    return `${support ? `${Short} as a support, plus the computed DPS build: ` : `${Short}'s best DPS build: `}${setLabel(b.sets[0].sets)}, ${[sands, goblet, circlet].map(statShort).join('/')}, ${weaponName(b.weapons[0].key)}. Optimize yours, free.`
  }
  return own
    ? `${Short}'s best team does ${fmtInt(own.best.dps)} DPS. Best teams, weapons and artifacts, Energy Recharge needs, and what constellations add, calculated hit by hit.`
    : `Optimize ${named}'s Genshin Impact build from your own artifacts: it tries the combinations you own and calculates the damage. Free, in your browser.`
}

/** What the page is about, after the name in its heading */
const aboutOf = ({ builds }: Character, own: Own) => {
  if (own) return 'best teams, weapons and artifacts by DPS'
  return builds.length
    ? 'best DPS build, artifacts and weapons'
    : 'build optimizer for your own artifacts'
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
<h1>${esc(name)}${also ? `<small>${esc(also)}</small>` : ''}<i>: </i><span>${aboutOf(c, own)}</span></h1>
${betaNote(c)}<p class="go stacked"><a class="cta" href="${view.to(`#/characters/${c.key}`)}">Optimize ${esc(c.short)} with your artifacts</a> <a class="cta quiet" href="${calculatorWith(view, c)}">Calculate a team</a>${c.kit.auto ? ' <a class="cta quiet" href="#talents">Talents</a>' : ''}</p>
${splash(view, plainName(c))}
</section>`
}

export function characterPage(
  site: Site,
  c: Character,
  all: readonly Character[],
  generated: string
) {
  const { opts, data } = site
  const view = viewAt(site, 1)
  const { builds } = c
  const own = characterInTeams(view, plainName(c), builds.length > 0)
  // "the Tsaritsa (Anastasya)" in running text, the plain name otherwise
  const named = c.short === c.name ? c.name : `${c.short} (${c.key})`
  const short = esc(c.short)
  const related = all.filter((o) => o.element === c.element && o !== c)
  const kit = KIT_NOTES[c.key] ?? []
  const body = [
    hero(view, c, own),
    own?.summary,
    c.support,
    own && `<div class="${c.element}">\n${own.sections}\n</div>`,
    builds.length && buildSections(view, c, builds, generated),
    kit.length &&
      `<h2>What the optimizer models for ${short}</h2>
<ul class="can">${kit.map((each) => `<li>${esc(each)}</li>`).join('')}</ul>`,
    c.kit.auto && talentsView(view, c),
    `<section class="panel offer">
<div>
<h2>What you can do for ${short}</h2>
<p class="go"><a class="cta" href="${view.to(`#/characters/${c.key}`)}">Open ${esc(opts.siteName)}</a></p>
</div>
<ul class="can">
<li>Calculate another team with ${short} in the <a href="${calculatorWith(view, c)}">team DPS calculator</a>.</li>
<li>Find the best artifact set and main stats for ${short} from the artifacts you own.</li>
<li>Try other weapons and compare how each build changes ${short}'s damage, healing or shields.</li>
<li>Build teams with buffs, resonances and reactions, and read every talent's damage number.</li>
<li>Set minimum stats such as Energy Recharge or CRIT Rate and only see builds that reach them.</li>
<li>Find out which substats and artifacts are worth leveling next.</li>
</ul>
</section>`,
    related.length &&
      `<h2>More ${ELEMENT_LABEL[c.element]} characters</h2>
${characterTiles(view, related.map(siteCharacter))}`,
  ]
    .filter(Boolean)
    .join('\n')
  const dates = [builds.length ? generated : '', own ? data.generated : '']
  return page({
    opts,
    path: characterPath(c),
    title: `${titleOf(c, own)} | ${opts.siteName}`,
    description: descriptionOf(c, own, named),
    body,
    index: isWorthIndexing(c, data),
    dateModified: dates.sort().at(-1) || undefined,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'Character builds', path: BUILDS_PATH },
      { name: plainName(c), path: characterPath(c) },
    ],
  })
}
