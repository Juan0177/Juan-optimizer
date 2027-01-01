/**
 * The calculator: any team's DPS and the Energy Recharge it needs, calculated in the visitor's own
 * browser. `/genshin-dps-calculator/` is its page, `/genshin-energy-recharge/` has it too. A page
 * is plain HTML; the script (src/calculator) starts the engine once there is something to
 * calculate. A link can name the team, in words an AI that only writes text can put together.
 */
import type { Language } from './language.mts'
import { icon } from './markup'
import type { PageData } from './pageData'
import {
  face,
  type Site,
  teamRows,
  tipsOf,
  type View,
  viewIn,
} from './parts.mts'
import {
  CALCULATOR_PATH,
  code,
  ELEMENTS,
  esc,
  page,
  styleTag,
  TEAMS_PATH,
} from './shell.mts'
import { teamQuery } from './teamQuery'
import {
  calculatorLink,
  names,
  type Team,
  type Teams,
  teamLabel,
} from './teams.mts'
import { fill } from './texts'
import { shortStat } from './words'

/** KQM's published teams played by our simulator, those both can play the same way */
const COMPARED = { teams: 328, average: 2.8, half: 1.5 }
const LISTED = 12
const STYLE = styleTag('calculator.css')
/** Icons the script shows: their drawings have to be in the page */
const DRAWN = [...ELEMENTS, 'sands', 'goblet', 'circlet'] as const
/** What sands, goblets and circlets can have */
const MAIN_STATS = [
  ...['hp_', 'atk_', 'def_', 'eleMas', 'enerRech_'],
  ...['critRate_', 'critDMG_', 'heal_', 'physical_dmg_'],
  ...ELEMENTS.map((element) => `${element}_dmg_`),
]

/** The page's data in its language: English names stay what the engine and links know things by */
function localized(
  data: PageData,
  { folder, texts, character, weapon, setName, mainStats, stats }: Language
): PageData {
  if (!folder) return data
  const { live, legend, elements, words } = texts
  return {
    ...data,
    characters: data.characters.map((each) => ({
      ...each,
      own: character(each.name),
    })),
    weapons: Object.fromEntries(
      Object.entries(data.weapons).map(([type, weapons]) => [
        type,
        weapons.map((each) => ({ ...each, own: weapon(each.name) })),
      ])
    ),
    sets: Object.fromEntries(
      Object.entries(data.sets).map(([name, set]) => [
        name,
        { ...set, own: setName(name) },
      ])
    ),
    words: {
      live,
      legend,
      elements,
      enemy: words.enemy,
      constellation: words.constellation,
      refinement: words.refinement,
      percent: words.percent,
      stats,
      shortStats: Object.fromEntries(
        MAIN_STATS.map((key) => [key, mainStats(shortStat(key))])
      ),
    },
  }
}

/** Teams with a name of their own, and the ones of other characters that do most */
function wellKnown({ teams }: Teams) {
  const named = teams.filter(({ name }) => name).slice(0, LISTED / 2)
  const best = new Map<string, Team>()
  for (const team of teams)
    if (!team.name && !best.has(team.mainDps)) best.set(team.mainDps, team)
  return { named, best: [...best.values()].slice(0, LISTED - named.length) }
}

/** What a page's calculator answers first */
type Shows = 'dps' | 'energy'

/** As the script draws it too (src/calculator/main.ts) */
const emptySlot = (words: string) =>
  `<li class="slot"><button type="button" class="face g0"><span class="plus">+</span><span>${words}</span></button></li>`

function calculatorForm(view: View, shows: Shows) {
  const { language, to } = view
  const { texts, html } = language
  const { form, words } = texts
  const { named, best } = wellKnown(view.data)
  const tried = [...named.slice(0, 3), ...best.slice(0, 1)]
  const teamLink = (team: Team) =>
    `<a data-team href="${esc(to(calculatorLink(team)))}"><span>${names(team)
      .map((name) => face(view, name, { size: 30, isNamed: true }))
      .join('')}</span>${esc(teamLabel(team, language))}</a>`
  return `<form id="calculator" class="calculator" data-shows="${shows}">
<ul class="slots" id="slots">${emptySlot(words.character).repeat(4)}</ul>
<details class="copy"><summary>${form.ownRotation}</summary>
<label>${form.rotation}<textarea id="rotation" name="rotation" rows="3" placeholder="Raiden E -&gt; Xingqiu E Q N1 -&gt; Bennett Q E -&gt; Xiangling Q E -&gt; Raiden Q N4C N4C"></textarea></label>
<label>${form.opener}<textarea id="opener" name="opener" rows="2" placeholder="${form.openerHint}"></textarea></label>
<p class="note">${form.notation}</p>
</details>
<div class="go"><button type="submit" class="cta">${shows === 'dps' ? form.calculateDps : form.calculateEnergy}</button>
<p class="note">${form.freeWeapons}</p></div>
</form>
<p class="try">${fill(form.try, { teams: tried.map(teamLink).join(' ') })}</p>
<div id="output" aria-live="polite"></div>
<noscript><p>${html(form.needsScript)}</p></noscript>
<template>${DRAWN.map((name) => icon(name)).join('')}</template>`
}

export interface CalculatorFiles {
  data: PageData
  /** Its script's address, from the site's root */
  script: string
}

/** What a page needs to have the calculator */
export const calculatorParts = (
  view: View,
  { script, data }: CalculatorFiles,
  shows: Shows
) => ({
  head: `${STYLE}\n<script type="module" src="${view.to(script)}"></script>\n`,
  form: calculatorForm(view, shows),
  data: `<script type="application/json" id="calculator-data">${JSON.stringify(localized(data, view.language)).replaceAll('<', '\\u003c')}</script>`,
})

/** The calculator as an app of its own, in the page's structured data */
export const calculatorApp = (
  name: string,
  address: string,
  featureList: string[]
) => ({
  '@type': 'WebApplication',
  '@id': `${address}#app`,
  name,
  url: address,
  applicationCategory: 'GameApplication',
  operatingSystem: 'Any (web browser)',
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  featureList,
})

const EXAMPLE = [
  {
    character: 'Hu Tao',
    constellation: 1,
    weapon: 'Staff of Homa',
    refinement: 1,
  },
  { character: 'Xingqiu' },
  { character: 'Yelan' },
  { character: 'Zhongli' },
]

export function calculatorPage(
  site: Site,
  files: CalculatorFiles,
  language: Language
) {
  const { opts, data: teams } = site
  const view = viewIn(site, language)
  const { texts, html, to, folder } = language
  const { calculator: t, words } = texts
  const { siteName } = opts
  const address = `${opts.siteUrl}${folder}${CALCULATOR_PATH}`
  const { named, best } = wellKnown(teams)
  const { head, form, data } = calculatorParts(view, files, 'dps')
  const { enemy } = words
  const known = [...named, ...best].sort((a, b) => b.dps - a.dps)
  const body = `<section class="opening plain">
<h1>${html(t.title)}</h1>
<p class="lead">${html(t.lead)}</p>
</section>
${form}
<h2>${html(t.known)}</h2>
<table class="teams unranked"><thead><tr><th>${words.team}</th><th class="n">DPS</th></tr></thead><tbody>
${teamRows(view, known, { isRanked: false })}
</tbody></table>
<p><a href="${to(TEAMS_PATH)}">${html(t.allTeams, { count: teams.teams.length })}</a></p>
<div class="halves">
<section>
<h2>${html(t.how)}</h2>
<p>${html(t.howText, { enemy })}</p>
<p>${html(t.leftOut)}</p>
</section>
<section>
<h2>${html(t.accuracy)}</h2>
<p>${html(t.accuracyText, { ...COMPARED, when: t.comparedIn })}</p>
</section>
</div>
<h2>${html(t.link)}</h2>
<p>${html(t.linkText)}</p>
${code(`${address}${teamQuery(EXAMPLE)}`)}
<p>${fill(t.linkRotation, { part: '<code>&amp;rotation=</code>' })}</p>
<div class="halves">
<section>
<h2>${html(t.own)}</h2>
<p>${html(t.ownText, { site: siteName }, [to('')])}</p>
</section>
${
  // juanlab: without the page for AI agents, no part about them
  opts.agentsPage === false
    ? ''
    : `<section>
<h2>${html(t.agents)}</h2>
<p>${html(t.agentsText, { site: siteName }, [to('mcp/')])}</p>
</section>
`
}</div>
${data}`
  return page({
    opts,
    path: CALCULATOR_PATH,
    language,
    title: `${t.title} | ${siteName}`,
    description: t.description,
    body,
    tips: tipsOf(view),
    head,
    dateModified: teams.generated,
    breadcrumb: [
      { name: siteName, path: '' },
      { name: t.short, path: CALCULATOR_PATH },
    ],
    extraLd: [calculatorApp(t.title, address, t.features)],
  })
}
