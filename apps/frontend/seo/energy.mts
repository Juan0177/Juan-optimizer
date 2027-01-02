/** `/genshin-energy-recharge/`: how much of it a team needs, and everyone's usual need */
import {
  type CalculatorFiles,
  calculatorApp,
  calculatorParts,
} from './calculator.mts'
import { energyNeedOf, energyRange, usualNeed } from './characterTeams.mts'
import { fightButtons } from './fights.mts'
import type { Language } from './language.mts'
import {
  alsoCalled,
  beside,
  face,
  finder,
  type Site,
  tipsOf,
  type View,
  viewIn,
} from './parts.mts'
import { type OwnTeam, teamsOf } from './roles.mts'
import { ENERGY_PATH, esc, page } from './shell.mts'
import { numbers, switched } from './switched.mts'
import { type SiteCharacter, teamLabel, teamPath } from './teams.mts'
import { fill } from './texts'

/** What everyone has (%), where the scale begins, and how far apart its marks are */
const LEAST = 100
const STEP = 50

interface Row {
  character: SiteCharacter
  own: OwnTeam[]
}

const byNeed = (own: OwnTeam[]) =>
  [...own].sort((a, b) => energyNeedOf(a) - energyNeedOf(b))

function needsTable(view: View, rows: Row[]) {
  const { language, to } = view
  const { texts, html } = language
  const { energy: t, words } = texts
  const most = Math.max(...rows.flatMap(({ own }) => own.map(energyNeedOf)))
  const marks = Math.ceil((most - LEAST) / STEP)
  const place = (need: number) => ((need - LEAST) / (marks * STEP)) * 100
  const span = (kind: string, [from, until]: readonly [number, number]) =>
    `<i class="${kind}" style="inset-inline:${place(from).toFixed(1)}% ${(100 - place(until)).toFixed(1)}%"></i>`
  const cell = (label: string, each: OwnTeam) =>
    `<td class="n" data-at="${esc(label)}">${language.percent(energyNeedOf(each))}<small><a href="${to(teamPath(each.team))}">${esc(teamLabel(each.team, language))}</a></small></td>`
  return `<table class="needs" style="--marks:${marks}"><thead><tr><th>${words.character}</th><th><span class="scale">${Array.from({ length: marks + 1 }, (_, i) => `<span>${language.percent(LEAST + i * STEP)}</span>`).join('')}</span></th><th class="n">${t.usually}</th><th class="n">${t.least}</th><th class="n">${t.most}</th></tr></thead><tbody>
${rows
  .map(({ character: { name, path, element }, own }) => {
    const [first, ...others] = byNeed(own) as [OwnTeam, ...OwnTeam[]]
    const last = others.at(-1)
    const isOne = !last || energyNeedOf(last) <= energyNeedOf(first)
    const ends = [
      energyNeedOf(first),
      energyNeedOf(isOne ? first : last),
    ] as const
    return `<tr class="${element}" data-also="${alsoCalled(view, [name])}"><td class="whom">${beside(
      `<a href="${to(path)}" tabindex="-1" aria-hidden="true">${face(view, name, { size: 44, isNamed: true })}</a>`,
      `<a href="${to(path)}"><b>${esc(language.character(name))}</b></a><small>${html(t.teams, { count: own.length })}</small>`
    )}</td><td class="shown"><span class="range">${isOne ? '' : span('all', ends)}${span('usual', usualNeed(own))}</span></td><td class="n" data-at="${esc(t.usually)}"><b>${energyRange(own, language)}</b></td>${cell(t.least, first)}${isOne ? `<td class="n" data-at="${esc(t.most)}">–</td>` : cell(t.most, last)}</tr>`
  })
  .join('\n')}
</tbody></table>`
}

function energyBody(
  site: Site,
  language: Language,
  calculator: ReturnType<typeof calculatorParts>
) {
  const { data, characters } = site
  const view = viewIn(site, language)
  const { texts, html, character: nameOf } = language
  const { energy: t } = texts
  const rows = characters
    .map((character) => ({
      character,
      own: teamsOf(character.name, data.teams),
    }))
    .filter(({ own }) => own.length > 0)
    .sort((a, b) =>
      nameOf(a.character.name).localeCompare(
        nameOf(b.character.name),
        language.lang
      )
    )
  return `<section class="opening plain">
<h1>${html(t.heading)}</h1>
<p class="lead">${html(t.lead)}</p>
</section>
${fightButtons(view)}
${calculator.form}
<h2>${html(t.howMuch)}</h2>
${finder(view)}
${numbers(needsTable(view, rows))}
${calculator.data}`
}

export function energyPage(
  site: Site,
  files: CalculatorFiles,
  language: Language
) {
  const { opts, data } = site
  const view = viewIn(site, language)
  const { energy: t, shell } = language.texts
  const { game } = data
  const calculator = calculatorParts(view, files, 'energy')
  return switched(
    site,
    (site) => energyBody(site, language, calculator),
    (parts) =>
      page({
        ...parts,
        opts,
        path: ENERGY_PATH,
        language,
        title: fill(t.title, { game }),
        description: fill(t.description, { game }),
        tips: tipsOf(view),
        head: calculator.head,
        dateModified: data.generated,
        extraLd: [
          calculatorApp(
            t.heading,
            `${opts.siteUrl}${language.folder}${ENERGY_PATH}`,
            t.features
          ),
        ],
        breadcrumb: [
          { name: opts.siteName, path: '' },
          { name: shell.energy, path: ENERGY_PATH },
        ],
      })
  )
}
