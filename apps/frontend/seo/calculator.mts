/**
 * The calculator: any team's DPS and the Energy Recharge it needs, calculated in the visitor's own
 * browser. `/genshin-dps-calculator/` is its page, `/genshin-energy-recharge/` has it too. A page
 * is plain HTML; the script (src/calculator) starts the engine once there is something to
 * calculate. A link can name the team, in words an AI that only writes text can put together.
 */
import type { Language } from './language.mts'
import type { PageData } from './pageData'
import {
  CALCULATOR_PATH,
  code,
  esc,
  fmtInt,
  type Options,
  page,
  TEAMS_PATH,
} from './shell.mts'
import { teamQuery } from './teamQuery'
import {
  calculatorLink,
  type Team,
  type Teams,
  teamLabel,
  teamName,
  teamPath,
} from './teams.mts'
import { fill } from './texts'

/** KQM's published teams played by our simulator, those both can play the same way */
const COMPARED = { teams: 328, average: 2.8, half: 1.5 }
const LISTED = 12

const CSS = `
form{margin:20px 0 4px;padding:18px;border:1px solid #2c2c36;border-radius:14px;background:#101014}
button,select,textarea,input{font:inherit;color:inherit}
button{cursor:pointer}
:focus-visible{outline:2px solid #ece5d8;outline-offset:2px}
.slots{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:0;padding:0;list-style:none}
.slot{position:relative;min-width:0}
.face{display:flex;flex-direction:column;width:100%;padding:0;border:1px solid #2c2c36;border-radius:10px;overflow:hidden;background:#17171d;text-align:center}
.face img,.face .plus{display:block;width:100%;height:auto;aspect-ratio:1}
.face .plus{display:grid;place-items:center;color:#8f8a80;font-size:2rem;font-weight:300}
.face span:last-child{padding:5px 6px;background:#101014;font-size:.85rem;font-weight:600;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.face:hover{border-color:#8f8a80}
.g4{background-image:linear-gradient(to bottom right,#595482,#b886ca)}
.g5{background-image:linear-gradient(to bottom right,#695453,#e6ac54)}
.g0{border-style:dashed}
.remove{position:absolute;top:5px;right:5px;width:26px;height:26px;padding:0;border:0;border-radius:50%;background:rgba(8,8,10,.7);line-height:1}
.fields{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px}
.fields select{min-width:0;width:100%;height:34px;padding:0 6px;border:1px solid #2c2c36;border-radius:8px;background:#17171d;font-size:.82rem}
.fields select:first-child,.fields select:last-child:nth-child(2){grid-column:1/-1}
details{margin:14px 0 0}
summary{cursor:pointer;color:#b8b2a7;font-size:.92rem}
textarea{display:block;width:100%;margin:8px 0 0;padding:9px 12px;border:1px solid #2c2c36;border-radius:10px;background:#17171d;font:.86rem/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;resize:vertical}
.go{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin-top:16px}
.cta{border:0;font-size:1rem}
.go .cta,.actions .cta{margin:0}
.go .note{flex:1 1 220px;margin:0}
.quiet{padding:9px 16px;border:1px solid #3a3a46;border-radius:10px;background:none}
.quiet:hover{border-color:#8f8a80}
.try{margin:12px 0 0;font-size:.92rem}
.progress,.result,.problem{margin:20px 0;padding:18px;border:1px solid #2c2c36;border-radius:14px;background:#101014}
.progress .note{margin:0 0 8px}
.track{display:block;height:6px;border-radius:3px;background:#22222a;overflow:hidden}
.track i{display:block;height:100%;border-radius:3px;background:var(--own,#ece5d8);transition:width .3s}
.dps{margin:0;font-size:1.3rem;line-height:1.2}
.dps strong{font-size:2.6rem;font-variant-numeric:tabular-nums}
.result>.note{margin:4px 0 0}
.result>h2{margin:0}
.shares{margin:18px 0;padding:0;list-style:none}
.shares li{display:grid;grid-template-columns:40px 1fr auto;gap:2px 12px;align-items:center;margin:0 0 12px}
.portrait{grid-row:1/3;width:40px;height:40px;border-radius:8px;overflow:hidden}
.portrait img{display:block;width:100%;height:100%}
.who{font-weight:600}
.who small,.share small{color:#8f8a80;font-weight:400}
.share{font-variant-numeric:tabular-nums}
.shares .track,.worn{grid-column:2/4}
.worn{color:#8f8a80;font-size:.85rem}
.need{font-size:1.25rem;font-weight:600}
.actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.note+.actions{margin-top:18px}
.warnings{margin:16px 0 0;color:#e6c48a;font-size:.92rem}
.pyro{--own:#ff5c4d}.hydro{--own:#5680ff}.anemo{--own:#61dbbb}.electro{--own:#b25dcd}.dendro{--own:#a5c83b}.cryo{--own:#77a2e6}.geo{--own:#f8ba4e}
.picker{width:min(720px,100vw - 24px);height:min(720px,100dvh - 24px);padding:0;border:1px solid #2c2c36;border-radius:14px;background:#101014;color:inherit}
.picker[open]{display:flex;flex-direction:column}
.picker::backdrop{background:rgba(4,4,6,.72)}
.picker-head{padding:14px 16px 10px;border-bottom:1px solid #22222a}
.row{display:flex;align-items:center;justify-content:space-between;gap:12px}
.picker h2{margin:0}
.picker input{width:100%;margin:10px 0;padding:9px 14px;border:1px solid #2c2c36;border-radius:10px;background:#17171d}
.elements{display:flex;flex-wrap:wrap;gap:6px}
.element{display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border:1px solid #2c2c36;border-radius:999px;background:none;font-size:.82rem}
.element::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--own)}
.element[aria-pressed=true]{border-color:var(--own);background:#22222a}
.faces{flex:1;display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));align-content:start;gap:10px;margin:0;padding:14px 16px;list-style:none;overflow-y:auto}
.faces .face:disabled{opacity:.35;cursor:default}
.faces .face span:last-child{font-size:.75rem}
.picker>.note{margin:0;padding:0 16px 16px}
@media(max-width:600px){form,.progress,.result,.problem{padding:12px;margin-left:-8px;margin-right:-8px}.slots{grid-template-columns:repeat(2,minmax(0,1fr))}.dps strong{font-size:2.1rem}.faces{grid-template-columns:repeat(auto-fill,minmax(72px,1fr));gap:8px;padding:12px}}
`

/** The page's data in its language: English names stay what the engine and links know things by */
function localized(
  { data, sets }: Pick<CalculatorFiles, 'data' | 'sets'>,
  { folder, texts, character, weapon, setName, stats }: Language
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
    words: {
      live,
      legend,
      elements,
      enemy: words.enemy,
      constellation: words.constellation,
      refinement: words.refinement,
      percent: words.percent,
      stats,
      sets: Object.fromEntries(sets.map((name) => [name, setName(name)])),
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

function calculatorForm(teams: Teams, shows: Shows, language: Language) {
  const { texts, html, row, to } = language
  const { form, words } = texts
  const { named, best } = wellKnown(teams)
  const tried = [...named.slice(0, 3), ...best.slice(0, 2)]
  const emptySlot = `<li class="slot"><button type="button" class="face g0"><span class="plus">+</span><span>${words.character}</span></button></li>`
  return `<form id="calculator" data-shows="${shows}">
<ul class="slots" id="slots">${emptySlot.repeat(4)}</ul>
<details><summary>${form.ownRotation}</summary>
<textarea id="rotation" name="rotation" rows="3" aria-label="${form.rotation}" placeholder="Raiden E -&gt; Xingqiu E Q N1 -&gt; Bennett Q E -&gt; Xiangling Q E -&gt; Raiden Q N4C N4C"></textarea>
<textarea id="opener" name="opener" rows="2" aria-label="${form.opener}" placeholder="${form.openerHint}"></textarea>
<p class="note">${form.notation}</p>
</details>
<div class="go"><button type="submit" class="cta">${shows === 'dps' ? form.calculateDps : form.calculateEnergy}</button>
<p class="note">${form.freeWeapons}</p></div>
</form>
<p class="try">${fill(form.try, {
    teams: row(
      tried.map(
        (team) =>
          `<a data-team href="${esc(to(calculatorLink(team)))}">${esc(teamLabel(team, language))}</a>`
      )
    ),
  })}</p>
<div id="output" aria-live="polite"></div>
<noscript><p>${html(form.needsScript)}</p></noscript>`
}

export interface CalculatorFiles {
  data: PageData
  /** All artifact sets */
  sets: string[]
  /** Its script's address, from the site's root */
  script: string
}

/** What a page needs to have the calculator */
export const calculatorParts = (
  teams: Teams,
  { script, ...files }: CalculatorFiles,
  shows: Shows,
  language: Language
) => ({
  head: `<style>${CSS.trim()}</style>\n<script type="module" src="${language.to(script)}"></script>\n`,
  form: calculatorForm(teams, shows, language),
  data: `<script type="application/json" id="calculator-data">${JSON.stringify(localized(files, language)).replaceAll('<', '\\u003c')}</script>`,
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
  opts: Options,
  teams: Teams,
  files: CalculatorFiles,
  language: Language
) {
  const { texts, html, to, folder } = language
  const { calculator: t, words } = texts
  const { siteName: site } = opts
  const address = `${opts.siteUrl}${folder}${CALCULATOR_PATH}`
  const { named, best } = wellKnown(teams)
  const { head, form, data } = calculatorParts(teams, files, 'dps', language)
  const { enemy } = words
  const body = `<h1>${html(t.title)}</h1>
<p class="lead">${html(t.lead)}</p>
${form}
<h2>${html(t.how)}</h2>
<p>${html(t.howText, { enemy })}</p>
<p>${html(t.leftOut)}</p>
<h2>${html(t.accuracy)}</h2>
<p>${html(t.accuracyText, { ...COMPARED, when: t.comparedIn })}</p>
<h2>${html(t.known)}</h2>
<table><thead><tr><th>${words.team}</th><th class="n">DPS</th></tr></thead><tbody>
${[...named, ...best]
  .sort((a, b) => b.dps - a.dps)
  .map(
    (team) =>
      `<tr><td><a href="${to(teamPath(team))}">${esc(teamLabel(team, language))}<small>${esc(teamName(team, language))}</small></a></td><td class="n">${fmtInt(team.dps)}</td></tr>`
  )
  .join('\n')}
</tbody></table>
<p><a href="${to(TEAMS_PATH)}">${html(t.allTeams, { count: teams.teams.length })}</a></p>
<h2>${html(t.link)}</h2>
<p>${html(t.linkText)}</p>
${code(`${address}${teamQuery(EXAMPLE)}`)}
<p>${fill(t.linkRotation, { part: '<code>&amp;rotation=</code>' })}</p>
<h2>${html(t.own)}</h2>
<p>${html(t.ownText, { site }, [to('')])}</p>
${
  // juanlab: without the page for AI agents, no part about them
  opts.agentsPage === false
    ? ''
    : `<h2>${html(t.agents)}</h2>
<p>${html(t.agentsText, { site }, [to('mcp/')])}</p>
`
}${data}`
  return page({
    opts,
    path: CALCULATOR_PATH,
    language,
    title: `${t.title} | ${site}`,
    description: t.description,
    body,
    head,
    dateModified: teams.generated,
    breadcrumb: [
      { name: site, path: '' },
      { name: t.short, path: CALCULATOR_PATH },
    ],
    extraLd: [calculatorApp(t.title, address, t.features)],
  })
}
