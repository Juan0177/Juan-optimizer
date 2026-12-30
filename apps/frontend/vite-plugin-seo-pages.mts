/**
 * Static, crawlable pages for search engines and AI crawlers (neither runs the app's JavaScript).
 *
 * The app is a single page with hash routes (`/#/characters/…`), which search engines treat as one
 * URL. At build time this emits plain HTML pages at real paths instead:
 * - `/<name>-optimizer/` for every playable character. Characters with a computed build
 *   (apps/frontend/seo-builds.json, made by tools/seo-builds) get its set, main stat, substat and
 *   weapon rankings and are indexed. The others are useful entry points into the app but too
 *   similar to each other to index (Google's doorway/scaled-content policies), so they are
 *   `noindex, follow` and left out of the sitemap until they get a computed build.
 * - `/optimizers/`, a hub linking all of them, `/faq/` and `/privacy/`
 * - `/fr/`, `/es/`…: the app's home page in other languages (hreflang-linked with `/`)
 * - `sitemap.xml` (indexed pages only), `robots.txt` and `llms.txt`
 * The sitemap's lastmod dates are set when publishing (tools/site/seo-publish.mjs), from what
 * actually changed since the deployed version.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
// biome-ignore lint/style/noRestrictedImports: build-time Node code reads the same character list the app uses
import * as charConsts from '../../engine/packages/data/consts/src/character'

type Options = {
  /** This build's absolute site URL with a trailing slash, e.g. `https://example.github.io/` */
  siteUrl: string
  /**
   * The copy of the site search engines show, when it is not this build's (the beta site): the
   * app pages, the same on both, name that copy's as canonical; the other pages differ from that
   * copy's, so they are `noindex` and the sitemap is empty
   */
  publicSiteUrl?: string
  siteName: string
  /** HTML injected at the end of every page's <body> (e.g. the analytics snippet) */
  bodyEndHtml?: string
  /**
   * juanlab: false for no home pages in other languages (/fr/, /it/…): Juan-optimizer's home page
   * is already in Italian, and it is served under /Juan-optimizer/, not from the root
   */
  languagePages?: boolean
  /**
   * juanlab: false for no `/privacy/` page and no Google Drive sync in the FAQ: Stellar's page tells of
   * its Drive sync, its counting and its Feedback, which Juan-optimizer has not or has otherwise
   */
  privacyPage?: boolean
  /** characters not released yet (their pages say the kit follows beta data) */
  upcoming?: Set<string>
  /**
   * keys left out entirely: characters get no page, weapons and artifact sets leave the rankings
   * (the released-only build, without beta content)
   */
  exclude?: Set<string>
}

const ROOT = resolve(__dirname, '../..')
const LOC = 'libs/gi/dm-localization/assets/locales/en/'
const ELEMENTS = [
  'pyro',
  'hydro',
  'anemo',
  'electro',
  'dendro',
  'cryo',
  'geo',
] as const
type Element = (typeof ELEMENTS)[number]
const ELEMENT_LABEL: Record<Element, string> = {
  pyro: 'Pyro',
  hydro: 'Hydro',
  anemo: 'Anemo',
  electro: 'Electro',
  dendro: 'Dendro',
  cryo: 'Cryo',
  geo: 'Geo',
}
const WEAPON_LABEL: Record<string, string> = {
  sword: 'sword',
  claymore: 'claymore',
  polearm: 'polearm',
  bow: 'bow',
  catalyst: 'catalyst',
}
const STAT_LABEL: Record<string, string> = {
  hp: 'HP',
  hp_: 'HP%',
  atk: 'ATK',
  atk_: 'ATK%',
  def: 'DEF',
  def_: 'DEF%',
  eleMas: 'Elemental Mastery',
  enerRech_: 'Energy Recharge',
  critRate_: 'CRIT Rate',
  critDMG_: 'CRIT DMG',
  heal_: 'Healing Bonus',
  physical_dmg_: 'Physical DMG Bonus',
  ...Object.fromEntries(
    ELEMENTS.map((e) => [`${e}_dmg_`, `${ELEMENT_LABEL[e]} DMG Bonus`])
  ),
}
const stat = (k: string) => STAT_LABEL[k] ?? k
/** Player shorthand for short texts like meta descriptions: "ATK%/EM/CRIT Rate" */
const statShort = (k: string) =>
  ({ eleMas: 'EM', enerRech_: 'ER' })[k] ?? stat(k).replace(/ Bonus$/, '')
/** Names the community searches with, e.g. "tsaritsa optimizer" */
const ALIASES: Record<string, { name: string; short: string; slug: string }> = {
  Anastasya: {
    name: 'Tsaritsa (Anastasya)',
    short: 'the Tsaritsa',
    slug: 'tsaritsa',
  },
}
/** What the optimizer models for characters whose talent names are not out yet */
const KIT_NOTES: Record<string, string[]> = {
  Danica: [
    'Storm Anchor: Electro RES shred, with extra Electro and Cryo shred in Radiance',
    "Attendant Form: Maid: Royal Guard (party ATK from Danica's ATK) or Maid: Cleaner (Will to Purge damage bonus)",
    'Elemental Burst cast in Radiance: Stellar-Conduct, and the A4 ATK SPD stacks',
    'Stellar-Conduct hits, C2 "Let Us Toast" stacks and the C6 Elevated Stellar-Conduct damage',
  ],
  Anastasya: [
    'Blessing of Love or Honor, and To the New World',
    'Radiance: Stellar-Conduct or Stellar Swirl, including Stellar Swirl vortices',
    'Accolades for the whole party, with or without Sealing',
    'Stellar hits from the skill, burst and Honor Normal Attacks',
  ],
  Valeriy: [
    'Offensive Directive: flat Electro or Stellar-Conduct damage for the active character',
    'Impact Momentum spent by the special Charged Attack (A4), up to 130 at C4',
    'Radiance: Stellar-Conduct, the C2 party Elemental Mastery and the C6 CRIT buffs',
  ],
  Mitya: [
    'Detection Core states (Steady or Overloaded) and Gradient Beacons for the A1 Elemental Mastery',
    'Stellar-Conduct hits from beacons and core detonations',
  ],
}
/** A character's `allStat_gen.json` skillParam entry: talent → parameter → values per level */
type SkillParams = Record<string, number[][]>
const fmtInt = (n: number) => n.toLocaleString('en-US')
/**
 * Characters also played as supports: what they give the party, from their kit data (talent level 9
 * where it scales). Shown first on their page; the computed rankings there are for their DPS build.
 * The role weight comes from the user: Danica is mainly a support, Mitya and the Tsaritsa are
 * played as supports and DPS about equally.
 */
const SUPPORT_NOTES: Record<string, (sp: SkillParams) => string> = {
  Danica: (sp) => {
    // burst parameters in the order of libs/gi/sheets/src/Characters/Danica:
    // [5] party ATK as a share of her ATK, [6] its cap, [10] Energy cost
    const share = sp.burst[5][8]
    const cap = sp.burst[6][8]
    const energy = sp.burst[10][0]
    const [[perHundredAtk], [maxBase]] = sp.passive3
    const [[shred], [radShred], [radCryoShred]] = sp.passive1
    const p = (x: number) => pct(x * 100)
    return `<section class="summary">
<h2>Danica as a support</h2>
<p>Danica is mainly played as a support, in Maid: Royal Guard form. What she gives the party, at talent level 9:</p>
<ul>
<li><strong>Party ATK:</strong> after her Elemental Burst in Radiance: Stellar-Conduct, Maid: Royal Guard gives every party member ATK equal to ${p(share)} of Danica's own ATK, up to ${fmtInt(cap)}. That cap needs about ${fmtInt(Math.round(cap / share / 100) * 100)} ATK, so in practice every point of her ATK counts.</li>
<li><strong>Stellar-Conduct:</strong> every 100 ATK she has raises the party's Base Stellar-Conduct DMG by ${p(perHundredAtk)}, up to ${p(maxBase)} at ${fmtInt(Math.round((maxBase / perHundredAtk) * 100))} ATK.</li>
<li><strong>RES shred:</strong> her Storm Anchor lowers enemies' Electro RES by ${p(shred)}, and in Radiance by another ${p(radShred)} plus ${p(radCryoShred)} Cryo RES, whatever her stats.</li>
</ul>
<p>So a support Danica wants ATK: ATK% main stats (or an Energy Recharge sands if she needs one), ATK% substats and a weapon with high base ATK, plus enough Energy Recharge for her ${energy}-Energy burst. In the app, turn on Maid: Royal Guard and the burst enhancement to see the exact ATK she gives each teammate.</p>
<p class="note">The rankings below are for her on-field DPS build (Maid: Cleaner).</p>
</section>`
  },
  Mitya: (sp) => {
    // libs/gi/sheets/src/Characters/Mitya: burst [2] beacons created, [4] Energy cost
    const beacons = sp.burst[2][0]
    const energy = sp.burst[4][0]
    const [[emPerBeacon]] = sp.passive1
    const [[perEm], [maxBase]] = sp.passive3
    const p = (x: number) => pct(x * 100)
    return `<section class="summary">
<h2>Mitya as a support</h2>
<p>Mitya is played both as a support and as a DPS, about equally. What he gives the party:</p>
<ul>
<li><strong>Elemental Mastery:</strong> with a Steady State Detection Core, every party member gains ${emPerBeacon} Elemental Mastery for each Gradient Beacon Mitya has. His Elemental Burst creates ${beacons} beacons.</li>
<li><strong>Stellar-Conduct:</strong> every point of Elemental Mastery he has raises the party's Base Stellar-Conduct DMG by ${Number((perEm * 100).toPrecision(3))}%, up to ${p(maxBase)} at ${fmtInt(Math.round(maxBase / perEm))} Elemental Mastery.</li>
</ul>
<p>So a support Mitya wants Elemental Mastery, about ${fmtInt(Math.round(maxBase / perEm))} for the full Stellar-Conduct bonus, plus enough Energy Recharge for his ${energy}-Energy burst.</p>
<p class="note">The rankings below are for his DPS build (Overloaded Detection Core).</p>
</section>`
  },
  Anastasya: (sp) => {
    // libs/gi/sheets/src/Characters/Anastasya: burst [1] Love's Stellar Glimmer DMG bonus, last: Energy cost
    const loveBonus = sp.burst[1][8]
    const energy = sp.burst[sp.burst.length - 1][0]
    const [[critDmg], [accoladesDuration]] = sp.passive1
    const [, [swirlMult]] = sp.passive2
    const [, [perHundredAtk], [maxBase]] = sp.passive3
    const p = (x: number) => pct(x * 100)
    const capAtk = fmtInt(Math.round((maxBase / perHundredAtk) * 100))
    return `<section class="summary">
<h2>The Tsaritsa as a support</h2>
<p>The Tsaritsa is played both as a support and as a DPS, about equally, in Stellar-Conduct and Stellar Swirl teams. What she gives the party, at talent level 9:</p>
<ul>
<li><strong>CRIT DMG:</strong> her Elemental Skill gives every party member Accolades for ${accoladesDuration}s: +${p(critDmg)} CRIT DMG.</li>
<li><strong>Stellar Glimmer DMG:</strong> with the Blessing of Love, her Elemental Burst To the New World increases nearby party members' Stellar Glimmer reaction DMG (Stellar-Conduct and Stellar Swirl) by ${p(loveBonus)}.</li>
<li><strong>Base DMG:</strong> every 100 ATK she has raises the party's Base Stellar-Conduct and Stellar Swirl DMG by ${p(perHundredAtk)}, up to ${p(maxBase)} at ${capAtk} ATK.</li>
<li><strong>Stellar Swirl:</strong> while she is in the party, Stellar Swirl's base reaction multiplier is ${p(swirlMult)} higher.</li>
</ul>
<p>So a support Tsaritsa wants ATK, about ${capAtk} for the full base DMG bonus, plus enough Energy Recharge for her ${energy}-Energy burst.</p>
<p class="note">The rankings below are for her DPS build (Blessing of Honor), in both team types.</p>
</section>`
  },
}
/** Not a playable character */
const EXCLUDED = new Set(['Somnia'])
/** Placeholder talent names in unreleased data ("C1", "Danica Normal Attack", …) */
const PLACEHOLDER =
  /^(C[1-6]|Ascension Talent \d|Stellar Talent|Life Talent|.*\b(Normal Attack|Elemental Skill|Elemental Burst))$/

type Character = {
  key: string
  name: string
  /** used inside sentences ("the Tsaritsa"); usually the name */
  short: string
  slug: string
  element: Element
  weapon: string
  rarity: number
  upcoming: boolean
  talents: { label: string; names: string[] }[]
  /** computed builds (tools/seo-builds): none, one, or one per team type */
  builds: ComputedBuild[]
  /** SUPPORT_NOTES section, for characters who are (also) played as supports */
  support?: string
}

/** One character's entry in seo-builds.json (see tools/seo-builds/generate.tool.test.ts) */
type ComputedBuild = {
  /** for characters with several builds: what tells them apart, e.g. "Stellar Swirl team" */
  variant?: string
  label: string
  target: string
  sets: { sets: Record<string, number>; rel: number }[]
  mains: {
    sands: string
    goblet: string
    circlet: string
    rel: number
    swappable: boolean
  }[]
  rolls: { key: string; rolls: number }[]
  weapons: {
    key: string
    rarity: number
    refinement: number
    rel: number
    cycled?: boolean
    /** always shown, wherever it ranks (e.g. a weapon at both R1 and R5) */
    pinned?: boolean
    /** the assumption behind its passive, e.g. the party it counts */
    note?: string
  }[]
  scalesWith: string[]
}
type Builds = {
  generated: string
  characters: Record<string, ComputedBuild[]>
}

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const readJson = (p: string) =>
  JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'))
const readLoc = (file: string) =>
  existsSync(resolve(ROOT, LOC + file)) ? readJson(LOC + file) : {}
/** "A, B and C" */
const list = (items: string[]) =>
  items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
const pct = (n: number) => `${n.toFixed(1).replace(/\.0$/, '')}%`

const setName = (k: string): string =>
  readLoc(`artifact_${k}_gen.json`).setName ?? k
const weaponName = (k: string): string =>
  readLoc(`weapon_${k}_gen.json`).name ?? k
/** "4-piece Heart of the Furnace" or "2-piece Gladiator's Finale + 2-piece Wanderer's Troupe" */
function setLabel(sets: Record<string, number>) {
  return Object.entries(sets)
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${n}-piece ${setName(k)}`)
    .join(' + ')
}
/** For 2+2 rows: what the two 2-piece bonuses give, e.g. "ATK +18% and Elemental Mastery +80" */
function twoPieceBonuses(sets: Record<string, number>) {
  if (Object.values(sets).some((n) => n !== 2)) return ''
  return list(
    Object.keys(sets).map((k) =>
      String(readLoc(`artifact_${k}_gen.json`).setEffects?.['2'] ?? '')
        .replace(
          /^Increases Elemental Mastery by (\d+)\.?$/,
          'Elemental Mastery +$1'
        )
        .replace(/\.$/, '')
    )
  )
}

/**
 * A character's computed builds without the excluded weapons and artifact sets; the rest re-ranked
 * against the best one left (`rel`, in %)
 */
function withoutExcluded(
  list: ComputedBuild[],
  exclude?: Set<string>
): ComputedBuild[] {
  if (!exclude?.size) return list
  const rescale = <T extends { rel: number }>(rows: T[]) => {
    const top = Math.max(...rows.map((r) => r.rel))
    return rows.map((r) => ({
      ...r,
      rel: top > 0 ? (r.rel / top) * 100 : r.rel,
    }))
  }
  return list.map((b) => ({
    ...b,
    sets: rescale(
      b.sets.filter((s) => !Object.keys(s.sets).some((k) => exclude.has(k)))
    ),
    weapons: rescale(b.weapons.filter((w) => !exclude.has(w.key))),
  }))
}

function loadCharacters(builds: Builds, opts: Options): Character[] {
  const allStats = readJson('engine/packages/data/stats/src/allStat_gen.json')
  const stats = allStats.char.data
  const skillParams: Record<string, SkillParams> = allStats.char.skillParam
  const names: Record<string, string> = readJson(`${LOC}charNames_gen.json`)
  const genFiles = new Set(readdirSync(resolve(ROOT, LOC)))
  const talentNames = (locKey: string) => {
    const file = `char_${locKey}_gen.json`
    if (!genFiles.has(file)) return []
    const gen = readJson(LOC + file)
    const pick = (keys: string[]) =>
      keys
        .map((k) => gen[k]?.name as string | undefined)
        .filter((n): n is string => !!n && !PLACEHOLDER.test(n.trim()))
    return [
      { label: 'Combat talents', names: pick(['auto', 'skill', 'burst']) },
      {
        label: 'Passive talents',
        names: pick(['passive1', 'passive2', 'passive3', 'passive']),
      },
      {
        label: 'Constellations',
        names: pick([1, 2, 3, 4, 5, 6].map((i) => `constellation${i}`)),
      },
    ].filter((g) => g.names.length)
  }

  const travelers = new Set<string>(charConsts.allTravelerKeys)
  const chars: Character[] = []
  for (const key of charConsts.allCharacterKeys) {
    if (EXCLUDED.has(key) || opts.exclude?.has(key)) continue
    if (travelers.has(key)) {
      const element = key.slice('Traveler'.length).toLowerCase() as Element
      if (!ELEMENTS.includes(element)) continue
      const data = stats.Traveler
      const name = `${ELEMENT_LABEL[element]} Traveler`
      chars.push({
        key,
        name,
        short: name,
        slug: slugify(name),
        element,
        weapon: data.weaponType,
        rarity: data.rarity,
        upcoming: false,
        talents: talentNames(`${key}F`),
        builds: [],
      })
      continue
    }
    const data = stats[key]
    if (!data || !names[key]) continue
    const alias = ALIASES[key]
    chars.push({
      key,
      name: alias?.name ?? names[key],
      short: alias?.short ?? names[key],
      slug: alias?.slug ?? slugify(names[key]),
      element: data.ele,
      weapon: data.weaponType,
      rarity: data.rarity,
      upcoming: !!opts.upcoming?.has(key),
      talents: talentNames(key),
      builds: withoutExcluded(builds.characters[key] ?? [], opts.exclude),
      support: skillParams[key] && SUPPORT_NOTES[key]?.(skillParams[key]),
    })
  }
  return chars.sort((a, b) => a.name.localeCompare(b.name))
}

const CSS = `
*{box-sizing:border-box}
body{margin:0;background:#08080a;color:#ece5d8;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:#ece5d8;text-decoration-color:rgba(236,229,216,.35);text-underline-offset:3px}
header,main,footer{max-width:780px;margin:0 auto;padding:0 20px}
header{display:flex;align-items:center;gap:10px;height:64px;border-bottom:1px solid #22222a}
header a{display:flex;align-items:center;gap:10px;color:#ece5d8;text-decoration:none;font-weight:700}
header img{width:26px;height:26px}
h1{font-size:2rem;line-height:1.2;margin:32px 0 8px}
h2{font-size:1.15rem;margin:32px 0 8px}
.lead{color:#b8b2a7;font-size:1.05rem}
.note{color:#8f8a80;font-size:.9rem}
.badge{display:inline-block;padding:2px 10px;border-radius:999px;background:rgba(236,229,216,.1);color:#ece5d8;font-size:.8rem;font-weight:600}
.cta{display:inline-block;margin:16px 0;padding:12px 22px;border-radius:10px;background:#ece5d8;color:#121214;font-weight:700;text-decoration:none}
ul{padding-left:20px}
.chips{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0}
.chips a{display:inline-block;padding:4px 12px;border:1px solid #2c2c36;border-radius:999px;text-decoration:none;color:#ece5d8}
.summary{margin:20px 0 4px;padding:6px 20px 10px;border:1px solid #2c2c36;border-radius:12px;background:#101014}
.summary h2{margin:12px 0 4px}
.summary dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 18px;margin:10px 0}
.summary dt{color:#8f8a80}
.summary dd{margin:0}
table{width:100%;border-collapse:collapse;margin:8px 0 4px;font-size:.95rem}
th,td{text-align:left;padding:7px 10px;border-bottom:1px solid #1d1d24;vertical-align:top}
th{color:#8f8a80;font-weight:600;font-size:.78rem;text-transform:uppercase;letter-spacing:.04em}
td.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
td.r{width:2.2em;color:#8f8a80}
td small{display:block;color:#8f8a80}
.bar{display:inline-block;height:6px;margin-right:8px;border-radius:3px;background:#ece5d8;vertical-align:middle;opacity:.6}
dl.faq dt{margin-top:22px;font-weight:700}
dl.faq dd{margin:6px 0 0;color:#cfc8bb}
footer{margin-top:48px;padding:24px 20px 40px;border-top:1px solid #22222a;color:#8f8a80;font-size:.85rem}
`

/** Search engines show (and Bing checks) up to 160 characters of a meta description */
const MAX_DESCRIPTION = 160
/** `text` as a meta description: whole, or cut at a word with "…" (and a build warning) */
function fitDescription(text: string, path: string) {
  if (text.length <= MAX_DESCRIPTION) return text
  const cut = text.slice(0, MAX_DESCRIPTION - 1)
  const fitted = `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:.]+$/, '')}…`
  console.warn(
    `[seo-pages] ${path || '/'}: description cut to ${fitted.length} characters (was ${text.length}): shorten its template`
  )
  return fitted
}

function page({
  opts,
  path,
  title,
  description: fullDescription,
  body,
  breadcrumb,
  index = true,
  dateModified,
  extraLd = [],
}: {
  opts: Options
  path: string
  title: string
  description: string
  body: string
  breadcrumb: { name: string; path: string }[]
  /** false: `noindex, follow` (still crawlable for its links) */
  index?: boolean
  dateModified?: string
  extraLd?: object[]
}) {
  const url = opts.siteUrl + path
  if (!isPublic(opts)) index = false
  const description = fitDescription(fullDescription, path)
  const depth = path.split('/').filter(Boolean).length
  const up = '../'.repeat(depth)
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: title,
        description,
        ...(dateModified ? { dateModified } : {}),
        isPartOf: { '@id': `${opts.siteUrl}#website` },
        breadcrumb: { '@id': `${url}#breadcrumb` },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: breadcrumb.map((b, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: b.name,
          item: opts.siteUrl + b.path,
        })),
      },
      {
        '@type': 'WebSite',
        '@id': `${opts.siteUrl}#website`,
        url: opts.siteUrl,
        name: opts.siteName,
      },
      ...extraLd,
    ],
  }
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
${index ? '' : '<meta name="robots" content="noindex, follow" />\n'}<link rel="canonical" href="${url}" />
<meta name="theme-color" content="#08080a" />
<link rel="icon" type="image/svg+xml" href="${up}favicon.svg" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="${esc(opts.siteName)}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${opts.siteUrl}og-image.png?v=2" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="${opts.siteUrl}og-image.png?v=2" />
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
<style>${CSS.trim()}</style>
</head>
<body>
<header><a href="${up}"><img src="${up}favicon.svg" alt="Logo" />${esc(opts.siteName)}</a></header>
<main>
${body}
</main>
<footer>
<p><a href="${up}optimizers/">All character optimizers</a> · <a href="${up}faq/">FAQ</a> · ${opts.privacyPage === false ? '' : `<a href="${up}privacy/">Privacy</a> · `}<a href="${up}">Open ${esc(opts.siteName)}</a></p>
<p>${esc(opts.siteName)} is not affiliated with or endorsed by HoYoverse. Genshin Impact and its characters are trademarks of their owners.</p>
</footer>
${opts.bodyEndHtml ?? ''}
</body>
</html>
`
}

const bar = (rel: number) =>
  `<span class="bar" style="width:${Math.max(4, Math.round((rel - 60) * 1.6))}px"></span>`
const relCell = (rel: number | undefined) =>
  rel === undefined
    ? '<td class="n">–</td>'
    : `<td class="n">${bar(rel)}${pct(rel)}</td>`
const substatOrder = (b: ComputedBuild) =>
  b.rolls.map((r) => esc(stat(r.key))).join(' &gt; ')
const rollsText = (b: ComputedBuild) =>
  list(b.rolls.map((r) => `${r.rolls} into ${esc(stat(r.key))}`))
const mainsText = (m: ComputedBuild['mains'][number]) =>
  `${esc(stat(m.sands))} sands, ${esc(stat(m.goblet))} goblet, ${esc(stat(m.circlet))} circlet`
type Weapon = ComputedBuild['weapons'][number]
/** A weapon at one refinement (the same weapon can be ranked at R1 and R5) */
const weaponId = (w: Weapon) => `${w.key}@${w.refinement}`
const weaponCell = (w: Weapon) =>
  `<td>${esc(weaponName(w.key))}${
    w.cycled
      ? '<small>averaged over its rotating ATK, EM and Stellar effects</small>'
      : ''
  }${w.note ? `<small>${esc(w.note)}</small>` : ''}</td><td>${w.rarity}★ R${w.refinement}</td>`
/** "Jade Vista R5": the best 4★ in a summary */
const best4Text = (b: ComputedBuild) => {
  const w = b.weapons.find((x) => x.rarity === 4)
  return w && w !== b.weapons[0]
    ? `${esc(weaponName(w.key))} R${w.refinement}`
    : ''
}
/** The rows a weapon table shows: the top `n`, plus the best 4★ and pinned weapons below them */
const shownWeapons = (b: ComputedBuild, n: number) =>
  b.weapons.filter(
    (w, i) => i < n || w.pinned || w === b.weapons.find((x) => x.rarity === 4)
  )
const setCell = (sets: Record<string, number>) => {
  const two = twoPieceBonuses(sets)
  return `<td>${esc(setLabel(sets))}${two ? `<small>${esc(two)}</small>` : ''}</td>`
}
/** "This damage scales with …", and why the element's DMG Bonus is missing if it is */
function scalesText(c: Character, b: ComputedBuild) {
  const ele = `${c.element}_dmg_`
  const scales = b.scalesWith.filter((k) => !['atk', 'hp', 'def'].includes(k))
  return `This damage scales with ${esc(list(scales.map(stat)))}.${
    b.scalesWith.includes(ele)
      ? ''
      : ` ${esc(stat(ele))} doesn't raise it: Stellar-Conduct damage counts as reaction damage.`
  }`
}

/** The assumptions behind the computed builds, and the way to your own build */
function howCalculated(
  c: Character,
  builds: ComputedBuild[],
  generated: string
) {
  const each = (b: ComputedBuild) => (b.variant ? `${esc(b.variant)}: ` : '')
  return `<h2 id="how">How this was calculated</h2>
<ul>
${builds
  .map(
    (b) =>
      `<li>${each(b)}DPS build. Situation: ${esc(b.label)}. Maximized: ${esc(b.target)}, as an average hit (CRIT Rate × CRIT DMG).</li>`
  )
  .join('\n')}
<li>Level 90, talents 9/9/9, constellation 0.</li>${
    builds.some((b) => b.weapons.some((w) => w.note))
      ? '\n<li>Weapons whose passive counts party members (marked in the weapon table) are ranked with three teammates of other elements.</li>'
      : ''
  }
<li>Artifacts: 5★ +20 with KQM Standards substats: 2 rolls of every substat plus 20 more placed by the optimizer, at most 2 per artifact and none on a piece whose main stat is the same stat.</li>
<li>Weapons: level 90, 5★ at refinement 1 and 4★ at refinement 5.</li>
<li>Enemy: level 100 with 10% RES.</li>
<li>Solo, no team buffs. Set and weapon effects the character can trigger alone are at full stacks; effects that need teammates, shields, healing or taking damage are off, and effects that rotate are averaged.</li>
<li>No Energy Recharge requirement: check that your build has enough to use the Elemental Burst on rotation.</li>
${
  c.upcoming
    ? `<li>${esc(cap(c.short))} isn't released yet: these numbers use the beta data of ${esc(generated)} and can change before release.</li>`
    : `<li>Computed on ${esc(generated)}.</li>`
}
</ul>
<p>Your own best build depends on the artifacts you have, your team and your rotation. <a href="../#/characters/${c.key}">Optimize ${esc(c.short)} with your artifacts</a> to get it.</p>`
}

/** One computed build: answer first, then the rankings and how they were made */
function singleBuildSections(
  opts: Options,
  c: Character,
  b: ComputedBuild,
  generated: string
) {
  const Short = cap(c.short)
  const top = b.sets[0]
  const mains = b.mains[0]
  const bestWeapon = b.weapons[0]
  const best4 = b.weapons.find((w) => w.rarity === 4)
  const weaponRow = (w: ComputedBuild['weapons'][number], i: number) =>
    `<tr><td class="r">${i + 1}</td>${weaponCell(w)}${relCell(w.rel)}</tr>`

  return `<section class="summary">
<h2>${esc(Short)}'s best DPS build</h2>
<dl>
<dt>Artifacts</dt><dd>${esc(setLabel(top.sets))}</dd>
<dt>Main stats</dt><dd>${mainsText(mains)}</dd>
<dt>Substats</dt><dd>${substatOrder(b)}</dd>
<dt>Weapon</dt><dd>${esc(weaponName(bestWeapon.key))}${
    best4 && best4 !== bestWeapon ? `; best 4★: ${best4Text(b)}` : ''
  }</dd>
</dl>
<p class="note">Computed by ${esc(opts.siteName)}'s damage engine. Situation: ${esc(b.label)}. Maximizing: ${esc(b.target)}. <a href="#how">How this was calculated</a></p>
</section>
<a class="cta" href="../#/characters/${c.key}">Optimize ${esc(c.short)} with your artifacts</a>
<h2>Best artifact sets for ${esc(c.short)}'s DPS build</h2>
<table><thead><tr><th></th><th>Set</th><th>Damage</th></tr></thead><tbody>
${b.sets
  .slice(0, 6)
  .map(
    (s, i) =>
      `<tr><td class="r">${i + 1}</td>${setCell(s.sets)}${relCell(s.rel)}</tr>`
  )
  .join('\n')}
</tbody></table>
<p class="note">Damage relative to the best set, each with its own best main stats and substats.</p>
<h2>Best main stats for the DPS build</h2>
<table><thead><tr><th>Sands</th><th>Goblet</th><th>Circlet</th><th>Damage</th></tr></thead><tbody>
${b.mains
  .map(
    (m) =>
      `<tr><td>${esc(stat(m.sands))}</td><td>${esc(stat(m.goblet))}</td><td>${esc(stat(m.circlet))}</td>${relCell(m.rel)}</tr>`
  )
  .join('\n')}
</tbody></table>
${
  mains.swappable
    ? `<p class="note">${esc(stat(mains.sands))} and ${esc(stat(mains.goblet))} can swap between the sands and the goblet: same stats, same damage.</p>`
    : ''
}
<h2>Substat priority</h2>
<p>Of the 20 extra substat rolls in a KQM Standards build, the optimizer puts ${rollsText(b)}.</p>
<p>${scalesText(c, b)}</p>
<h2>Best weapons for ${esc(c.short)}'s DPS build</h2>
<table><thead><tr><th></th><th>Weapon</th><th></th><th>Damage</th></tr></thead><tbody>
${shownWeapons(b, 8)
  .map((w) => weaponRow(w, b.weapons.indexOf(w)))
  .join('\n')}
</tbody></table>
<p class="note">Damage relative to the best weapon, with ${esc(setLabel(top.sets))} and the best main stats and substats for each weapon.</p>
${howCalculated(c, [b], generated)}`
}

/**
 * Rows for a table comparing several builds: the union of each build's top `n` rows, by their best
 * value in any build. `cells[i]` is the row's value in build `i` (undefined: not in its rankings).
 */
function compareRows<T>(
  builds: ComputedBuild[],
  pick: (b: ComputedBuild) => (T & { rel: number })[],
  id: (x: T) => string,
  n: number
) {
  // the union of each build's top `n` rows, then every build's value for each of them
  const rows = new Map<string, { item: T; cells: (number | undefined)[] }>()
  for (const b of builds)
    for (const x of pick(b).slice(0, n))
      if (!rows.has(id(x))) rows.set(id(x), { item: x, cells: [] })
  for (const [key, row] of rows)
    row.cells = builds.map((b) => pick(b).find((x) => id(x) === key)?.rel)
  const best = (r: { cells: (number | undefined)[] }) =>
    Math.max(...r.cells.map((v) => v ?? 0))
  return [...rows.values()].sort((a, b) => best(b) - best(a))
}

/** Several computed builds (e.g. one per team type), side by side */
function multiBuildSections(
  opts: Options,
  c: Character,
  builds: ComputedBuild[],
  generated: string
) {
  const Short = cap(c.short)
  const heads = builds
    .map((b) => `<th>${esc(b.variant ?? b.label)}</th>`)
    .join('')
  const row = (label: string, f: (b: ComputedBuild) => string) =>
    `<tr><th scope="row">${label}</th>${builds.map((b) => `<td>${f(b)}</td>`).join('')}</tr>`
  const best4 = (b: ComputedBuild) => b.weapons.find((w) => w.rarity === 4)
  const sets = compareRows(
    builds,
    (b) => b.sets,
    (s) => JSON.stringify(s.sets),
    6
  )
  const mains = compareRows(
    builds,
    (b) => b.mains,
    (m) => [m.sands, m.goblet, m.circlet].join('/'),
    4
  )
  const weapons = compareRows(builds, (b) => b.weapons, weaponId, 6)
  // each build's best 4★ and the pinned weapons, if the top rows don't have them
  for (const b of builds)
    for (const w of shownWeapons(b, 0))
      if (!weapons.some((r) => weaponId(r.item) === weaponId(w)))
        weapons.push({
          item: w,
          cells: builds.map(
            (o) => o.weapons.find((x) => weaponId(x) === weaponId(w))?.rel
          ),
        })
  weapons.sort(
    (a, b) =>
      Math.max(...b.cells.map((v) => v ?? 0)) -
      Math.max(...a.cells.map((v) => v ?? 0))
  )

  return `<section class="summary">
<h2>${esc(Short)}'s best DPS builds</h2>
<table><thead><tr><th></th>${heads}</tr></thead><tbody>
${row('Artifacts', (b) => esc(setLabel(b.sets[0].sets)))}
${row('Main stats', (b) => mainsText(b.mains[0]))}
${row('Substats', substatOrder)}
${row('Weapon', (b) => {
  const w4 = best4(b)
  return `${esc(weaponName(b.weapons[0].key))}${
    w4 && w4 !== b.weapons[0] ? `<small>best 4★: ${best4Text(b)}</small>` : ''
  }`
})}
</tbody></table>
<p class="note">Computed by ${esc(opts.siteName)}'s damage engine for each team type. <a href="#how">How this was calculated</a></p>
</section>
<a class="cta" href="../#/characters/${c.key}">Optimize ${esc(c.short)} with your artifacts</a>
<h2>Best artifact sets for ${esc(c.short)}'s DPS build</h2>
<table><thead><tr><th>Set</th>${heads}</tr></thead><tbody>
${sets.map((r) => `<tr>${setCell(r.item.sets)}${r.cells.map(relCell).join('')}</tr>`).join('\n')}
</tbody></table>
<p class="note">Damage relative to the best set for that team type, each with its own best main stats and substats.</p>
<h2>Best main stats for the DPS build</h2>
<table><thead><tr><th>Sands</th><th>Goblet</th><th>Circlet</th>${heads}</tr></thead><tbody>
${mains
  .map(
    (r) =>
      `<tr><td>${esc(stat(r.item.sands))}</td><td>${esc(stat(r.item.goblet))}</td><td>${esc(stat(r.item.circlet))}</td>${r.cells.map(relCell).join('')}</tr>`
  )
  .join('\n')}
</tbody></table>
${
  builds[0].mains[0].swappable
    ? `<p class="note">${esc(stat(builds[0].mains[0].sands))} and ${esc(stat(builds[0].mains[0].goblet))} can swap between the sands and the goblet: same stats, same damage.</p>`
    : ''
}
<h2>Substat priority</h2>
<p>Of the 20 extra substat rolls in a KQM Standards build, the optimizer puts:</p>
<ul>
${builds.map((b) => `<li>${esc(b.variant ?? b.label)}: ${rollsText(b)}.</li>`).join('\n')}
</ul>
<p>${scalesText(c, builds[0])}</p>
<h2>Best weapons for ${esc(c.short)}'s DPS build</h2>
<table><thead><tr><th>Weapon</th><th></th>${heads}</tr></thead><tbody>
${weapons.map((r) => `<tr>${weaponCell(r.item)}${r.cells.map(relCell).join('')}</tr>`).join('\n')}
</tbody></table>
<p class="note">Damage relative to the best weapon for that team type, with that team type's best set and the best main stats and substats for each weapon. A dash: not in that team type's top ${builds[0].weapons.length}.</p>
${howCalculated(c, builds, generated)}`
}

/** "Stellar-Conduct and Stellar Swirl teams" from variants "Stellar-Conduct team", "Stellar Swirl team" */
function variantsText(builds: ComputedBuild[]) {
  const v = builds.map((b) => b.variant ?? b.label)
  return v.every((x) => x.endsWith(' team'))
    ? `${list(v.map((x) => x.slice(0, -' team'.length)))} teams`
    : list(v)
}

/** The computed builds of a character: one, or several side by side */
function buildSections(
  opts: Options,
  c: Character,
  builds: ComputedBuild[],
  generated: string
) {
  return builds.length === 1
    ? singleBuildSections(opts, c, builds[0], generated)
    : multiBuildSections(opts, c, builds, generated)
}

function characterPage(
  opts: Options,
  c: Character,
  all: Character[],
  generated: string
) {
  const element = ELEMENT_LABEL[c.element]
  const weapon = WEAPON_LABEL[c.weapon] ?? c.weapon
  // "the Tsaritsa (Anastasya)" in running text, the plain name otherwise
  const named = c.short === c.name ? c.name : `${c.short} (${c.key})`
  const builds = c.builds
  const b = builds[0]
  const title = !b
    ? `${c.name} Optimizer: Build Calculator for Your Own Artifacts`
    : c.support
      ? `${c.name} Optimizer: Support & DPS Builds, Artifacts & Weapons`
      : `${c.name} Optimizer: Best DPS Build, Artifacts & Weapons`
  const description = b
    ? builds.length > 1
      ? `${cap(c.short)}${c.support ? ' as a support, plus' : ':'} computed DPS builds for ${variantsText(builds)}: best sets, main stats and weapons. Optimize yours, free.`
      : `${c.support ? `${cap(c.short)} as a support, plus the computed DPS build: ` : `${cap(c.short)}'s best DPS build: `}${setLabel(b.sets[0].sets)}, ${statShort(b.mains[0].sands)}/${statShort(b.mains[0].goblet)}/${statShort(b.mains[0].circlet)}, ${weaponName(b.weapons[0].key)}. Optimize yours, free.`
    : `Optimize ${named}'s Genshin Impact build from your own artifacts: it tries the combinations you own and calculates the damage. Free, in your browser.`
  const related = all.filter((o) => o.element === c.element && o.key !== c.key)
  const kit = KIT_NOTES[c.key] ?? []
  const appLink = `../#/characters/${c.key}`
  const body = `<h1>${esc(c.name)} Optimizer</h1>
${c.upcoming ? '<p><span class="badge">Upcoming character</span></p>\n' : ''}<p class="lead">Build, artifact and weapon optimizer for ${esc(named)}, the ${c.rarity}★ ${element} character who fights with a ${weapon} in Genshin Impact.${
    c.upcoming
      ? ` ${esc(cap(c.short))} isn't released yet: the kit follows the current beta data, so numbers can still change.`
      : ''
  }</p>
${c.support ?? ''}${b ? buildSections(opts, c, builds, generated) : `<a class="cta" href="${appLink}">Optimize ${esc(c.short)}</a>`}
<h2>What you can do for ${esc(c.short)}</h2>
<ul>
<li>Find the best artifact set and main stats for ${esc(c.short)} from the artifacts you own.</li>
<li>Try other weapons and compare how each build changes ${esc(c.short)}'s damage, healing or shields.</li>
<li>Build teams with buffs, resonances and reactions, and read every talent's damage number.</li>
<li>Set minimum stats such as Energy Recharge or CRIT Rate and only see builds that reach them.</li>
<li>Find out which substats and artifacts are worth leveling next.</li>
</ul>
${
  kit.length
    ? `<h2>What the optimizer models for ${esc(c.short)}</h2>\n<ul>${kit
        .map((k) => `<li>${esc(k)}</li>`)
        .join('')}</ul>`
    : ''
}
${c.talents
  .map(
    (g) =>
      `<h2>${esc(cap(c.short))}: ${g.label.toLowerCase()}</h2>\n<ul>${g.names
        .map((n) => `<li>${esc(n)}</li>`)
        .join('')}</ul>`
  )
  .join('\n')}
${
  related.length
    ? `<h2>More ${element} character optimizers</h2>\n<ul class="chips">${related
        .map(
          (o) => `<li><a href="../${o.slug}-optimizer/">${esc(o.name)}</a></li>`
        )
        .join('')}</ul>`
    : ''
}`
  return page({
    opts,
    path: `${c.slug}-optimizer/`,
    title: `${title} | ${opts.siteName}`,
    description,
    body,
    index: builds.length > 0,
    dateModified: b ? generated : undefined,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'Character optimizers', path: 'optimizers/' },
      { name: `${c.name} Optimizer`, path: `${c.slug}-optimizer/` },
    ],
  })
}

function hubPage(opts: Options, all: Character[]) {
  const upcoming = all.filter((c) => c.upcoming)
  const computed = all.filter((c) => c.builds.length)
  const chip = (c: Character) =>
    `<li><a href="../${c.slug}-optimizer/">${esc(c.name)}</a></li>`
  const body = `<h1>Genshin Impact character optimizers</h1>
<p class="lead">Pick a character to optimize their build from your own inventory: the best artifacts and main stats, damage for every talent, teams and upgrade suggestions. Free, in your browser.</p>
<a class="cta" href="../">Open ${esc(opts.siteName)}</a>
${
  computed.length
    ? `<h2>Computed DPS builds</h2>\n<p>Set, main stat, substat and weapon rankings worked out by the optimizer.</p>\n<ul class="chips">${computed.map(chip).join('')}</ul>`
    : ''
}
${upcoming.length ? `<h2>New and upcoming</h2>\n<ul class="chips">${upcoming.map(chip).join('')}</ul>` : ''}
${ELEMENTS.map((e) => {
  const chars = all.filter((c) => c.element === e)
  return chars.length
    ? `<h2>${ELEMENT_LABEL[e]}</h2>\n<ul class="chips">${chars.map(chip).join('')}</ul>`
    : ''
}).join('\n')}`
  return page({
    opts,
    path: 'optimizers/',
    title: `Genshin Impact Character Optimizers: Builds for Every Character | ${opts.siteName}`,
    description: `Artifact and build optimizers for every Genshin Impact character, with computed DPS builds for ${list(
      computed.map((c) => c.short)
    )}. Free and in your browser.`,
    body,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'Character optimizers', path: 'optimizers/' },
    ],
  })
}

/** Plain answers, written to be quoted (search snippets, AI answers) */
function faqPage(opts: Options, all: Character[]) {
  const computed = all.filter((c) => c.builds.length)
  const upcoming = all.filter((c) => c.upcoming)
  const link = (c: Character) =>
    `<a href="../${c.slug}-optimizer/">${esc(c.name.replace(/ \(.*\)$/, ''))}</a>`
  const qa: { q: string; a: string }[] = [
    {
      q: `What is ${opts.siteName}?`,
      a: `${esc(opts.siteName)} is a free Genshin Impact build optimizer that runs in your browser. You import your artifacts and weapons, pick a character and a target (a talent's damage, healing or shield), and it searches the combinations of artifacts you own for the build that gives the highest number, using the game's damage formulas.`,
    },
    {
      q: 'Is it free? Do I need an account?',
      a: 'It is free, with no account and no ads.',
    },
    {
      q: 'Where is my data stored?',
      // juanlab: without the privacy page, the answer before Google Drive sync
      a:
        opts.privacyPage === false
          ? `In your browser's storage on your own device. Your artifacts, weapons and characters are never uploaded, and you can export a backup file at any time. The site counts visits, and which pages and features are used, without cookies or an ID for you, and sends itself the errors it runs into. You can turn this off in Settings.`
          : `In your browser's storage on your own device, and you can export a backup file at any time. Your artifacts, weapons and characters leave it only when you ask for that: with Google Drive sync, or with a message you send us. The site counts visits, and which pages and features are used, without cookies or an ID for you, and sends itself the errors it runs into. You can turn this off in Settings. More on the <a href="../privacy/">privacy page</a>.`,
    },
    ...(opts.privacyPage === false
      ? []
      : [
          {
            q: 'Can I use it on more than one device?',
            a: 'Yes. Connect Google Drive in Settings on each device, and your characters, gear, teams, rotations and their results are the same on all of them. They are kept in your own Google Drive, in a hidden folder that only this site can open, together with earlier versions you can go back to. Without it, download the database on one device and upload the file on the other.',
          },
        ]),
    {
      q: 'How do I import my artifacts?',
      a: 'Scan your inventory with a scanner such as Inventory Kamera, Irminsul or AdeptiScanner, which save a GOOD file, then import that file in the app. You can also add artifacts from screenshots or by hand.',
    },
    {
      q: 'Which characters are supported?',
      a: upcoming.length
        ? `Every playable character, including upcoming ones from the current beta data: ${list(
            upcoming.map(link)
          )}. Upcoming kits can still change before release.`
        : 'Every playable character.',
    },
    {
      q: 'How does it find the best build?',
      a: 'It goes through the artifact combinations you own that fit your rules (sets, main stats, minimum stats such as Energy Recharge) and keeps the builds with the highest result. Combinations that provably cannot win are skipped, so millions are checked in seconds, on your graphics card when the browser supports WebGPU.',
    },
    {
      q: 'Where do the "best build" rankings on character pages come from?',
      a: `The optimizer computes them: for ${list(
        computed.map(link)
      )} it ranks artifact sets, main stats and weapons for a DPS build, with KQM Standards artifacts in one stated situation. Each page lists its assumptions. Your best build depends on your own artifacts and team, which the app works out for you.`,
    },
    {
      q: 'Does it include teams and buffs?',
      a: 'Yes. Add up to four characters to a team and their buffs, elemental resonance and reactions are included in the damage.',
    },
    {
      q: 'Where does the rotation timing come from?',
      a: 'The rotation simulator uses frame data, hitmarks and ICDs adapted from <a href="https://github.com/genshinsim/gcsim">gcsim</a> and <a href="https://github.com/KQM-git/kqmsim">kqmsim</a>, the open-source Genshin Impact combat simulators, and its results are checked against their simulations. Thanks to their maintainers and contributors.',
    },
  ]
  const strip = (h: string) => h.replace(/<[^>]+>/g, '')
  const body = `<h1>${esc(opts.siteName)} FAQ</h1>
<p class="lead">Questions about the Genshin Impact build optimizer: what it does, your data, importing artifacts and the computed builds.</p>
<dl class="faq">
${qa.map(({ q, a }) => `<dt>${esc(q)}</dt>\n<dd>${a}</dd>`).join('\n')}
</dl>
<a class="cta" href="../">Open ${esc(opts.siteName)}</a>`
  return page({
    opts,
    path: 'faq/',
    title: `${opts.siteName} FAQ: Genshin Impact Build Optimizer`,
    description: `${opts.siteName} FAQ: a free Genshin Impact build optimizer in your browser, no account. Your data stays on your device; import artifacts from scanners.`,
    body,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'FAQ', path: 'faq/' },
    ],
    extraLd: [
      {
        '@type': 'FAQPage',
        mainEntity: qa.map(({ q, a }) => ({
          '@type': 'Question',
          name: q,
          acceptedAnswer: { '@type': 'Answer', text: strip(a) },
        })),
      },
    ],
  })
}

/** What the site does with data: also what Google asks of a site that can be connected to an account */
function privacyPage(opts: Options) {
  const name = esc(opts.siteName)
  const body = `<h1>Privacy</h1>
<p class="lead">What you enter in ${name} stays in your browser. With Google Drive sync, a copy is in your own Google Drive as well.</p>
<p class="note">Last changed on December 30, 2026</p>
<h2>Your characters, gear and teams</h2>
<p>They are kept in your browser's storage on your own device. There is no account, and nobody else can see them. You can download them as a file or delete them in Settings at any time.</p>
<h2>Google Drive sync</h2>
<p>It is off until you connect Google Drive in Settings.</p>
<ul>
<li><strong>What the site may do.</strong> It asks Google for one permission: to keep its own data in a hidden folder of your Google Drive. It can't see, change or delete any of your other files.</li>
<li><strong>What it saves there.</strong> Your databases (characters, weapons, artifacts, builds, teams and rotations) with earlier versions of them, the last results of your teams' Team optimize and KQM runs, and which browser and system each version was saved with.</li>
<li><strong>Your Google account.</strong> The site reads your e-mail address from Google Drive to show which account is connected, and keeps it on your device only.</li>
<li><strong>Signing in.</strong> Google gives lasting access only through a server, so the sign-in passes through ours, at Cloudflare. It keeps nothing: the access goes back to your browser, encrypted so that only that browser can use it. Your data go straight from your browser to Google.</li>
<li><strong>Ending it.</strong> <em>Disconnect</em> in Settings ends the sync on that device. <em>Delete the copy</em> removes all that the site has in your Google Drive. You can also remove the site from <a href="https://myaccount.google.com/connections">your Google account's connections</a>.</li>
</ul>
<p>What the site gets from Google is used for the sync only. It is not sold, used for ads, given to anyone or read by people. Its use follows the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
<h2>What the site counts</h2>
<p>When a visit is and which pages and features it uses, how long runs take, which site it came from, the browser, system, kind of device, language and country, and the errors the site runs into. There are no cookies and no ID for you, and your IP address is not kept. A visit's own record is deleted after 90 days; the totals of each day stay. Page views are also counted with Cloudflare Web Analytics, which uses no cookies either. You can turn all of it off in Settings.</p>
<h2>Messages you send</h2>
<p>The Feedback button sends what you write, your screenshots and, unless you untick it, a copy of your data with details of the page and your device, so that a problem can be found. Only the site's owner can read them. The copy of your data is deleted after 180 days.</p>
<h2>Imports</h2>
<p>Import from Enka.Network sends the UID you enter to <a href="https://enka.network/">Enka.Network</a>, and importing a shared simulation sends its link to the site it is from, through our server. Neither is logged.</p>
<h2>Questions</h2>
<p>Use the Feedback button in the app, or <a href="https://github.com/s-naveen/stellar-optimizer/issues">open an issue on GitHub</a>.</p>
<a class="cta" href="../">Open ${name}</a>`
  return page({
    opts,
    path: 'privacy/',
    title: `Privacy | ${opts.siteName}`,
    description: `What ${opts.siteName} does with your data: it stays in your browser and, with Google Drive sync, in your own Google Drive.`,
    body,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'Privacy', path: 'privacy/' },
    ],
  })
}

/** https://llmstxt.org: a short Markdown map of the site for AI tools */
function llmsTxt(opts: Options, all: Character[]) {
  const computed = all.filter((c) => c.builds.length)
  const upcoming = all.filter((c) => c.upcoming)
  const upcomingNote = upcoming.length
    ? `, and supports upcoming characters such as ${list(
        upcoming.map((c) => c.name)
      )} from beta data`
    : ''
  return `# ${opts.siteName}

> Free Genshin Impact artifact and build optimizer that runs in the browser, with no account. It finds the best artifacts, main stats and weapons for each character from the player's own inventory, using full damage calculations${upcomingNote}.

The app itself needs JavaScript. The pages below are plain HTML.

## Computed DPS builds

${computed
  .map((c) => {
    const best = c.builds
      .map(
        (b) =>
          `${b.variant ? `${b.variant}: ` : ''}${setLabel(b.sets[0].sets)} with ${weaponName(b.weapons[0].key)}`
      )
      .join('; ')
    return `- [${c.name} Optimizer](${opts.siteUrl}${c.slug}-optimizer/): best artifact sets, main stats, substats and weapons for ${c.short}'s DPS build, computed by the optimizer (best: ${best})${c.support ? `, plus what ${c.short} gives the party as a support` : ''}`
  })
  .join('\n')}

## Site

- [FAQ](${opts.siteUrl}faq/): what the optimizer does, data privacy, importing artifacts
${opts.privacyPage === false ? '' : `- [Privacy](${opts.siteUrl}privacy/): what is stored where, Google Drive sync, what the site counts\n`}- [Character optimizers](${opts.siteUrl}optimizers/): links to every character
- [${opts.siteName}](${opts.siteUrl}): the optimizer app
`
}

/** A tiny page at the other name that forwards to the canonical one (e.g. /anastasya-optimizer/). */
function aliasPage(opts: Options, from: string, to: Character) {
  const url = `${opts.siteUrl}${to.slug}-optimizer/`
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(to.name)} Optimizer | ${esc(opts.siteName)}</title>
<link rel="canonical" href="${url}" />
<meta name="robots" content="noindex, follow" />
<meta http-equiv="refresh" content="0; url=../${to.slug}-optimizer/" />
</head>
<body><p><a href="../${to.slug}-optimizer/">${esc(to.name)} Optimizer</a> (${esc(from)})</p></body>
</html>
`
}

/**
 * The page for addresses that don't exist (GitHub Pages and Cloudflare Pages both serve 404.html;
 * without one, Cloudflare answers every unknown address with the app's home page). Served at any
 * path, so its links are root-relative.
 */
function notFoundPage(opts: Options) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Page not found | ${esc(opts.siteName)}</title>
<meta name="robots" content="noindex" />
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0e1020;color:#ece5d8;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:34rem;padding:2rem}h1{font:600 2.2rem "Iowan Old Style",Palatino,Georgia,serif;margin:0 0 .5rem}a{color:#ece5d8;text-decoration-color:rgba(236,229,216,.35);text-underline-offset:3px}</style>
</head>
<body><main>
<h1>Page not found</h1>
<p>There's no page at this address. Open <a href="/">${esc(opts.siteName)}</a>, or see the <a href="/optimizers/">character optimizers</a>.</p>
</main>
${opts.bodyEndHtml ?? ''}
</body>
</html>
`
}

const isPublic = (opts: Options) =>
  !opts.publicSiteUrl || opts.publicSiteUrl === opts.siteUrl
const publicUrl = (opts: Options) => opts.publicSiteUrl ?? opts.siteUrl

type Landing = {
  lang: string
  ogLocale: string
  title: string
  description: string
  tagline: string
  /** read before the tagline by screen readers (the name itself is the wordmark image) */
  srName: string
  intro: string
  optimizers: string
  faq: string
  needsJs: string
  loading: string
  imageAlt: string
}
/**
 * The app's home page in the languages most visitors read besides English (Cloudflare Web
 * Analytics), at /<lang>/; the app opens in that language. Game terms as in the game's own text.
 */
const LANDINGS: Landing[] = [
  {
    lang: 'fr',
    ogLocale: 'fr_FR',
    title:
      "Stellar Optimizer : optimiseur d'artéfacts et de builds Genshin Impact",
    description:
      'Optimiseur Genshin Impact gratuit : les meilleurs artéfacts, armes et équipes de chaque personnage, depuis votre inventaire, avec le calcul complet des dégâts.',
    tagline: "Optimiseur d'artéfacts et de builds pour Genshin Impact",
    srName: 'Stellar Optimizer : ',
    intro:
      'Trouvez les meilleurs artéfacts, armes et équipes pour chaque personnage à partir de votre propre inventaire, avec le calcul complet des dégâts. Gratuit, sans compte, directement dans votre navigateur.',
    optimizers: 'Optimiseurs par personnage',
    faq: 'FAQ',
    needsJs: 'Stellar Optimizer a besoin de JavaScript pour fonctionner.',
    loading: 'Chargement de Stellar Optimizer',
    imageAlt:
      "Stellar Optimizer : optimiseur de builds Genshin Impact, avec un résultat de DPS d'équipe",
  },
  {
    lang: 'es',
    ogLocale: 'es_ES',
    title:
      'Stellar Optimizer: optimizador de artefactos y builds de Genshin Impact',
    description:
      'Optimizador gratuito de Genshin Impact: los mejores artefactos, armas y equipos para cada personaje, desde tu inventario, con el cálculo completo del daño.',
    tagline: 'Optimizador de artefactos y builds para Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'Encuentra los mejores artefactos, armas y equipos para cada personaje a partir de tu propio inventario, con el cálculo completo del daño. Gratis, sin cuenta y en tu navegador.',
    optimizers: 'Optimizadores por personaje',
    faq: 'Preguntas frecuentes',
    needsJs: 'Stellar Optimizer necesita JavaScript para funcionar.',
    loading: 'Cargando Stellar Optimizer',
    imageAlt:
      'Stellar Optimizer: optimizador de builds de Genshin Impact, con un resultado de DPS de equipo',
  },
  {
    lang: 'pt',
    ogLocale: 'pt_BR',
    title:
      'Stellar Optimizer: otimizador de artefatos e builds de Genshin Impact',
    description:
      'Otimizador gratuito de Genshin Impact: os melhores artefatos, armas e equipes para cada personagem, a partir do seu inventário, com o cálculo completo do dano.',
    tagline: 'Otimizador de artefatos e builds para Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'Encontre os melhores artefatos, armas e equipes para cada personagem a partir do seu próprio inventário, com o cálculo completo do dano. Grátis, sem conta e no seu navegador.',
    optimizers: 'Otimizadores por personagem',
    faq: 'Perguntas frequentes',
    needsJs: 'O Stellar Optimizer precisa de JavaScript para funcionar.',
    loading: 'Carregando o Stellar Optimizer',
    imageAlt:
      'Stellar Optimizer: otimizador de builds de Genshin Impact, com um resultado de DPS de equipe',
  },
  {
    lang: 'it',
    ogLocale: 'it_IT',
    title:
      'Stellar Optimizer: ottimizzatore di manufatti e build per Genshin Impact',
    description:
      'Ottimizzatore gratuito per Genshin Impact: i migliori manufatti, armi e squadre per ogni personaggio, dal tuo inventario, con il calcolo completo dei danni.',
    tagline: 'Ottimizzatore di manufatti e build per Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'Trova i migliori manufatti, armi e squadre per ogni personaggio a partire dal tuo inventario, con il calcolo completo dei danni. Gratis, senza account, direttamente nel browser.',
    optimizers: 'Ottimizzatori per personaggio',
    faq: 'Domande frequenti',
    needsJs: 'Stellar Optimizer ha bisogno di JavaScript per funzionare.',
    loading: 'Caricamento di Stellar Optimizer',
    imageAlt:
      'Stellar Optimizer: ottimizzatore di build per Genshin Impact, con un risultato di DPS di squadra',
  },
]

/** The home pages in other languages this build makes (juanlab: none when turned off) */
const landingsOf = (opts: Options) =>
  opts.languagePages === false ? [] : LANDINGS

/** `html` with its one match of `re` replaced (a build error once index.html no longer has it) */
function swap(
  html: string,
  re: RegExp,
  to: (match: string) => string,
  what: string
) {
  const found = [...html.matchAll(new RegExp(re.source, 'g'))].length
  if (found !== 1)
    throw new Error(`[seo-pages] index.html: ${found} × ${what}, expected 1`)
  return html.replace(re, to)
}
const setMeta = (html: string, key: string, value: string) =>
  swap(
    html,
    new RegExp(`<meta\\s+(?:name|property)="${key}"\\s+content="[^"]*"`),
    (m) => m.replace(/content="[^"]*"/, `content="${esc(value)}"`),
    key
  )

/** The home page's canonical address and its versions in every language (hreflang) */
function linkLanguages(html: string, opts: Options, url: string) {
  if (!landingsOf(opts).length) return html
  const site = publicUrl(opts)
  const links = [
    `<link rel="canonical" href="${url}" />`,
    `<link rel="alternate" hreflang="en" href="${site}" />`,
    ...LANDINGS.map(
      (l) =>
        `<link rel="alternate" hreflang="${l.lang}" href="${site}${l.lang}/" />`
    ),
    `<link rel="alternate" hreflang="x-default" href="${site}" />`,
  ].join('\n    ')
  return setMeta(
    swap(
      html.replace(
        /\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*" \/>/g,
        ''
      ),
      /<link rel="canonical" href="[^"]*" \/>/,
      () => links,
      'canonical link'
    ),
    'og:url',
    url
  )
}

/** The app's home page (the built index.html) in another language */
function landingPage(html: string, l: Landing, opts: Options) {
  const url = `${publicUrl(opts)}${l.lang}/`
  const description = fitDescription(l.description, `${l.lang}/`)
  let page = swap(
    html,
    /<html lang="en">/,
    () => `<html lang="${l.lang}">`,
    'html lang'
  )
  // the app's files are addressed from the root (./assets/…, ./sw.js); the app reads its
  // language from i18next's saved choice
  page = swap(
    page,
    /<base href="" \/>/,
    () =>
      `<base href="/" />\n    <script>try{localStorage.setItem('i18nextLng','${l.lang}')}catch(e){}</script>`,
    'base'
  )
  page = swap(
    page,
    /<title>[^<]*<\/title>/,
    () => `<title>${esc(l.title)}</title>`,
    'title'
  )
  page = setMeta(page, 'description', description)
  for (const key of ['og:title', 'twitter:title'])
    page = setMeta(page, key, l.title)
  for (const key of ['og:description', 'twitter:description'])
    page = setMeta(page, key, description)
  page = setMeta(page, 'og:image:alt', l.imageAlt)
  page = swap(
    page,
    /<meta property="og:type" content="website" \/>/,
    (m) => `${m}\n    <meta property="og:locale" content="${l.ogLocale}" />`,
    'og:type'
  )
  page = swap(
    page,
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
    (m) => {
      const ld = JSON.parse(m.replace(/^<script[^>]*>|<\/script>$/g, ''))
      for (const node of ld['@graph'])
        if (node['@type'] === 'WebApplication')
          Object.assign(node, {
            '@id': `${url}#app`,
            url,
            description,
            inLanguage: l.lang,
          })
      return `<script type="application/ld+json">${JSON.stringify(ld)}</script>`
    },
    'JSON-LD'
  )
  page = swap(
    page,
    /aria-label="Loading Stellar Optimizer"/,
    () => `aria-label="${esc(l.loading)}"`,
    'loading label'
  )
  page = swap(
    page,
    /<span class="sr-only">[^<]*<\/span>/,
    () => `<span class="sr-only">${esc(l.srName)}</span>`,
    'screen reader name'
  )
  page = swap(
    page,
    /<span class="boot-tag">[^<]*<\/span>/,
    () => `<span class="boot-tag">${esc(l.tagline)}</span>`,
    'tagline'
  )
  page = swap(
    page,
    /<noscript>\s*<div class="boot-more">[\s\S]*?<\/noscript>/,
    () => `<noscript>
          <div class="boot-more">
            <p>${esc(l.intro)}</p>
            <p class="boot-links">
              <a href="optimizers/">${esc(l.optimizers)}</a>
              · <a href="faq/">${esc(l.faq)}</a>
            </p>
            <p>${esc(l.needsJs)}</p>
          </div>
        </noscript>`,
    'noscript intro'
  )
  return linkLanguages(page, opts, url)
}

export function seoPagesPlugin(opts: Options): Plugin {
  return {
    name: 'seo-pages',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => linkLanguages(html, opts, publicUrl(opts)),
    },
    // (after Vite's own, which puts the built index.html in the bundle)
    generateBundle: {
      order: 'post',
      handler(_output, bundle) {
        const buildsFile = resolve(__dirname, 'seo-builds.json')
        const builds: Builds = existsSync(buildsFile)
          ? JSON.parse(readFileSync(buildsFile, 'utf8'))
          : { generated: '', characters: {} }
        const chars = loadCharacters(builds, opts)
        const emit = (fileName: string, source: string) =>
          this.emitFile({ type: 'asset', fileName, source })
        for (const c of chars)
          emit(
            `${c.slug}-optimizer/index.html`,
            characterPage(opts, c, chars, builds.generated)
          )
        for (const [key, alias] of Object.entries(ALIASES)) {
          const c = chars.find((x) => x.key === key)
          const other = slugify(key)
          if (c && other !== alias.slug)
            emit(`${other}-optimizer/index.html`, aliasPage(opts, key, c))
        }
        emit('optimizers/index.html', hubPage(opts, chars))
        emit('faq/index.html', faqPage(opts, chars))
        if (opts.privacyPage !== false)
          emit('privacy/index.html', privacyPage(opts))
        emit('llms.txt', llmsTxt(opts, chars))
        emit('404.html', notFoundPage(opts))
        const home = bundle['index.html']
        if (home?.type !== 'asset')
          throw new Error(
            '[seo-pages] the built index.html is not in the bundle'
          )
        const html =
          typeof home.source === 'string'
            ? home.source
            : new TextDecoder().decode(home.source)
        for (const l of landingsOf(opts))
          emit(`${l.lang}/index.html`, landingPage(html, l, opts))
        // indexed pages only; tools/site/seo-publish.mjs sets each lastmod from real changes
        const today = new Date().toISOString().slice(0, 10)
        const urls = isPublic(opts)
          ? [
              '',
              ...landingsOf(opts).map((l) => `${l.lang}/`),
              'optimizers/',
              'faq/',
              ...(opts.privacyPage === false ? [] : ['privacy/']),
              ...chars
                .filter((c) => c.builds.length)
                .map((c) => `${c.slug}-optimizer/`),
            ]
          : []
        emit(
          'sitemap.xml',
          `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) =>
      `  <url><loc>${opts.siteUrl}${u}</loc><lastmod>${today}</lastmod></url>`
  )
  .join('\n')}
</urlset>
`
        )
        emit(
          'robots.txt',
          `User-agent: *\nAllow: /\n${isPublic(opts) ? `\nSitemap: ${opts.siteUrl}sitemap.xml\n` : ''}`
        )
      },
    },
  }
}
