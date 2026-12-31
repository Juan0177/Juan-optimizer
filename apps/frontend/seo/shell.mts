/** What every static page is made of (vite-plugin-seo-pages.mts): its frame, texts and numbers */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export type Options = {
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
  /**
   * juanlab: false for no `/mcp/` page and no links to it: Stellar's program for AI agents (npm
   * `stellar-optimizer`) opens its teams in Stellar Optimizer, not in this site
   */
  agentsPage?: boolean
  /** characters not released yet (their pages say the kit follows beta data) */
  upcoming?: Set<string>
  /**
   * keys left out entirely: characters get no page, weapons and artifact sets leave the rankings
   * (the released-only build, without beta content)
   */
  exclude?: Set<string>
}

export const ROOT = resolve(__dirname, '../../..')
export const LOC = 'libs/gi/dm-localization/assets/locales/en/'
export const ELEMENTS = [
  'pyro',
  'hydro',
  'anemo',
  'electro',
  'dendro',
  'cryo',
  'geo',
] as const
export type Element = (typeof ELEMENTS)[number]
export const ELEMENT_LABEL: Record<Element, string> = {
  pyro: 'Pyro',
  hydro: 'Hydro',
  anemo: 'Anemo',
  electro: 'Electro',
  dendro: 'Dendro',
  cryo: 'Cryo',
  geo: 'Geo',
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
export const stat = (k: string) => STAT_LABEL[k] ?? k
export const fmtInt = (n: number) => n.toLocaleString('en-US')
export const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
export const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
export const readJson = (p: string) =>
  JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'))
export const readLoc = (file: string) =>
  existsSync(resolve(ROOT, LOC + file)) ? readJson(LOC + file) : {}
/** "A, B and C" */
export const list = (items: string[]) =>
  items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
export const pct = (n: number) => `${n.toFixed(1).replace(/\.0$/, '')}%`
/** Something to copy: a command, settings, a rotation */
export const code = (text: string) => `<pre><code>${esc(text)}</code></pre>`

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
h3{font-size:1rem;margin:22px 0 4px}
code{font:.88em/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere}
pre{margin:8px 0;padding:10px 14px;border:1px solid #2c2c36;border-radius:10px;background:#101014;white-space:pre-wrap}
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
th.n,td.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
td.r{width:2.2em;color:#8f8a80}
td small{display:block;color:#8f8a80}
.bar{display:inline-block;height:6px;margin-right:8px;border-radius:3px;background:#ece5d8;vertical-align:middle;opacity:.6}
dl.faq dt{margin-top:22px;font-weight:700}
dl.faq dd{margin:6px 0 0;color:#cfc8bb}
footer{margin-top:48px;padding:24px 20px 40px;border-top:1px solid #22222a;color:#8f8a80;font-size:.85rem}
@media(max-width:600px){table{font-size:.9rem}th,td{padding:7px 5px}th{letter-spacing:0}.bar{display:none}}
`

/** Search engines show (and Bing checks) up to 160 characters of a meta description */
const MAX_DESCRIPTION = 160
/** `text` as a meta description: whole, or cut at a word with "…" (and a build warning) */
export function fitDescription(text: string, path: string) {
  if (text.length <= MAX_DESCRIPTION) return text
  const cut = text.slice(0, MAX_DESCRIPTION - 1)
  const fitted = `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:.]+$/, '')}…`
  console.warn(
    `[seo-pages] ${path || '/'}: description cut to ${fitted.length} characters (was ${text.length}): shorten its template`
  )
  return fitted
}

export function page({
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
<p><a href="${up}optimizers/">All character optimizers</a> · <a href="${up}teams/">Team DPS</a> · ${opts.agentsPage === false ? '' : `<a href="${up}mcp/">MCP</a> · `}<a href="${up}faq/">FAQ</a> · ${opts.privacyPage === false ? '' : `<a href="${up}privacy/">Privacy</a> · `}<a href="${up}">Open ${esc(opts.siteName)}</a></p>
<p>${esc(opts.siteName)} is not affiliated with or endorsed by HoYoverse. Genshin Impact and its characters are trademarks of their owners.</p>
</footer>
${opts.bodyEndHtml ?? ''}
</body>
</html>
`
}

export const bar = (rel: number) =>
  `<span class="bar" style="width:${Math.max(4, Math.round((rel - 60) * 1.6))}px"></span>`
export const relCell = (rel: number | undefined) =>
  rel === undefined
    ? '<td class="n">–</td>'
    : `<td class="n">${bar(rel)}${pct(rel)}</td>`
export const isPublic = (opts: Options) =>
  !opts.publicSiteUrl || opts.publicSiteUrl === opts.siteUrl
export const publicUrl = (opts: Options) => opts.publicSiteUrl ?? opts.siteUrl
