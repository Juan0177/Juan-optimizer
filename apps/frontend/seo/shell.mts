/** What every static page is made of (vite-plugin-seo-pages.mts): its frame, texts and numbers */

import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { buildSync, transformSync } from 'esbuild'
// biome-ignore lint/style/noRestrictedImports: build-time Node code, by the same rule as the app
import { directionOf } from '../../../libs/gi/i18n/src/siteLanguage'
import type { BetaContent } from '../vite-plugin-released.mts'
import { fontTags } from './fonts.mts'
import { drawingsFor } from './icons.mts'
import {
  alternates,
  ENGLISH,
  isInEveryLanguage,
  LANGUAGES,
  type Language,
  numberLinks,
} from './language.mts'
import { logo } from './logo.mts'
import { folderOf, GUIDES_PATH } from './paths'
import { esc } from './words'

export * from './paths'
export { esc, fmtInt, list, pct, stat } from './words'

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
  /** Where a namespace of the game's English texts is, from the site's root (see workerStart.ts) */
  englishTexts: string
  /** HTML injected at the end of every page's <body> (e.g. the analytics snippet) */
  bodyEndHtml?: string
  /**
   * juanlab: false for no pages in other languages (/fr/, /it/…, and the pages of numbers in them):
   * Juan-optimizer's home page is already in Italian, and it is served under /Juan-optimizer/, not
   * from the root
   */
  languagePages?: boolean
  /**
   * juanlab: another `/privacy/` page than Stellar's, which tells of its counting, its links and its
   * Feedback (Juan-optimizer has not, or has otherwise); false for none, and no Google Drive sync in
   * the FAQ. Either way the FAQ says what holds for Juan-optimizer
   */
  privacyPage?: false | ((opts: Options) => string)
  /**
   * juanlab: false for no `/terms/` page: Stellar's terms are for its own site, its connector and
   * its program for AI agents
   */
  termsPage?: boolean
  /**
   * juanlab: false for no `/mcp/` page and no links to it: Stellar's program and connector for AI
   * agents open their teams in Stellar Optimizer, not in this site
   */
  agentsPage?: boolean
  /**
   * juanlab: pages that send on from the addresses before v2.14 (`/<name>-optimizer/`) and v2.16
   * (`/optimizers/`) instead of Cloudflare's `_redirects`: GitHub Pages only serves files
   */
  forwardingPages?: boolean
  /** What is not released yet: the pages of these characters say so */
  beta?: Pick<
    BetaContent,
    'label' | 'characters' | 'kitUpdates' | 'kitRows' | 'setUpdates'
  >
  /**
   * keys left out entirely: characters get no page, weapons and artifact sets leave the rankings
   * (the released-only build, without what the beta changes of released characters either)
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
/** Something to copy: a command, settings, a rotation */
export const code = (text: string) => `<pre><code>${esc(text)}</code></pre>`

/** A style sheet of this folder, as it stands in a page's head */
export function styleTag(file: string) {
  const css = readFileSync(resolve(import.meta.dirname, file), 'utf8')
  const { code } = transformSync(css, { loader: 'css', minify: true })
  return `<style>${code.trim()}</style>`
}
const STYLE = styleTag('pages.css')
/** …and a script of this folder, as it stands at the end of a page's body */
export function scriptTag(file: string) {
  const js = readFileSync(resolve(import.meta.dirname, file), 'utf8')
  const { code } = transformSync(js, { format: 'esm', minify: true })
  return `<script type="module">${code.trim()}</script>`
}

const COPY = scriptTag('copy.js')
const GEAR = scriptTag('gear.js')
const [COUNT] = buildSync({
  entryPoints: [resolve(import.meta.dirname, 'count.ts')],
  ...{ bundle: true, minify: true, write: false },
}).outputFiles
/** Counts how the page at this path is used (libs/gi/usage/src/guides.ts): at the end of its body */
export const countTag = (path: string) =>
  `<script data-page="${path}">${COUNT!.text.trim()}</script>`

/**
 * The site's address has no www. A browser keeps data by address: who has some with www stays there,
 * and who has none, as search engines, goes on to the other.
 */
export const LEAVE_WWW = `<script>try{if(location.hostname.startsWith('www.')&&!localStorage.length){stop();let u=new URL(location.href.replace('//www.','//')),h=document.referrer&&new URL(document.referrer).host;if(h&&h!==location.host&&h!==u.host)u.search+=(u.search?'&':'?')+'came='+h;location.replace(u)}}catch{}</script>`

/**
 * The site whose link was followed here is kept in the tab for the app (`takeSource` in
 * libs/gi/usage), which a visitor may open from here. `came`: from `LEAVE_WWW`.
 */
export const KEEP_SOURCE = `<script>try{let l=location,m=/[?&]came=([\\w.:-]+)$/.exec(l.search),r=document.referrer,h=m?m[1]:r&&new URL(r).host;if(m)history.replaceState(history.state,'',l.pathname+l.search.slice(0,m.index)+l.hash);if(h&&h.replace(/^www\\./,'')!==l.host.replace(/^www\\./,'')&&!localStorage.getItem('stellar-notrack')&&!/[?&]notrack/.test(l.search))sessionStorage.setItem('stellar-from',JSON.stringify(h.replace(/^www\\./,'')))}catch{}</script>`

/**
 * In the header: a cap on the logo in the holidays (isHolidaySeason in libs/gi/theme), and the page's
 * own tab in the middle where they don't all fit
 */
// (juanlab: `?.`, the pages have no cap: our logo is not Stellar's)
const HEADER = `<script>{let d=new Date,m=d.getMonth(),q=s=>document.querySelector('.top '+s),a=q('[aria-current]'),b=a&&a.getBoundingClientRect();if(m==11||!m&&d.getDate()<7)q('.cap')?.removeAttribute('hidden');if(b)q('nav').scrollLeft+=b.left+b.width/2-innerWidth/2}</script>`

/** Search engines show about this much of a title */
export const MAX_TITLE = 62
/** Search engines show (and Bing checks) up to 160 characters of a meta description */
export const MAX_DESCRIPTION = 160
/** The first of the texts that is not longer than `most`, else the last */
export const fitting = (most: number, ...texts: string[]) =>
  texts.find(({ length }) => length <= most) ?? texts.at(-1)!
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

/** What fits beside the name in the header from 1360 px on (pages.css), in Latin letters */
const MAX_LETTERS = 108
/** Whether the header's links need a line of their own: Cyrillic letters are wider, Chinese ones twice as wide */
function isLong(texts: readonly string[]) {
  const letters = texts.join('')
  const count = (script: RegExp) => letters.match(script)?.length ?? 0
  return (
    letters.length +
      0.2 * count(/[\u0400-\u04ff]/g) +
      count(/[\u1100-\uffdc]/g) >
    MAX_LETTERS
  )
}

/** What a link to a page is shown with */
export const PREVIEW = { width: 1200, height: 630 }
const SITE_PICTURE = 'og-image.png?v=2'

/** With a space before small print, which has a line of its own here: many readers drop the tags */
const spaced = (body: string) => body.replace(/(\S)<small>/g, '$1 <small>')

export function page({
  opts,
  path: name,
  language = ENGLISH,
  title,
  description: fullDescription,
  body,
  picture,
  breadcrumb,
  index = true,
  dateModified,
  extraLd = [],
  head = '',
  tips,
  isAnywhere = false,
}: {
  opts: Options
  /** Of the page in English */
  path: string
  language?: Language
  title: string
  description: string
  body: string
  /** What a link to it is shown with, from the site's root (`PREVIEW` in art.mts). Most have the site's */
  picture?: { file: string; alt: string }
  breadcrumb: { name: string; path: string }[]
  /** false: `noindex, follow` (still crawlable for its links) */
  index?: boolean
  dateModified?: string
  extraLd?: object[]
  /** At the end of its <head> */
  head?: string
  /** Where what the tooltips of its weapons and artifact sets say is (gearTips.mts), from the page */
  tips?: string
  /** It is shown at any address: its links cannot start from there */
  isAnywhere?: boolean
}) {
  const { lang, folder, texts, html } = language
  const { shell } = texts
  const path = folder + name
  const url = opts.siteUrl + path
  if (!isPublic(opts)) index = false
  const description = fitDescription(fullDescription, path)
  const depth = path.split('/').filter(Boolean).length
  const up = isAnywhere ? '/' : '../'.repeat(depth)
  const home = up + folder
  // juanlab: without pages in other languages, no links to them
  const isTranslated = opts.languagePages !== false && isInEveryLanguage(name)
  const link = (to: string, words: string, attributes = '') =>
    `<a href="${isInEveryLanguage(to) ? home : up}${to}"${attributes}>${esc(words)}</a>`
  const [, section] = breadcrumb
  const nav = [
    [GUIDES_PATH, texts.builds.short] as const,
    ...numberLinks(texts).slice(1),
  ]
  const open = html(shell.open, { site: opts.siteName })
  const preview = opts.siteUrl + (picture?.file ?? SITE_PICTURE)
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
        ...(folder && { inLanguage: lang }),
        ...(picture && {
          primaryImageOfPage: {
            '@type': 'ImageObject',
            url: preview,
            width: PREVIEW.width,
            height: PREVIEW.height,
            caption: picture.alt,
          },
        }),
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
          item: opts.siteUrl + folder + b.path,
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
<html lang="${lang}" dir="${directionOf(lang)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
<meta name="robots" content="${index ? 'max-image-preview:large' : 'noindex, follow'}" />
<link rel="canonical" href="${url}" />
${isTranslated && index ? `${alternates(opts.siteUrl, name).join('\n')}\n` : ''}<meta name="theme-color" content="#08080a" />
<link rel="icon" type="image/png" href="${up}favicon-32x32.png" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="${esc(opts.siteName)}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${preview}" />
<meta property="og:image:width" content="${PREVIEW.width}" />
<meta property="og:image:height" content="${PREVIEW.height}" />
<meta property="og:image:alt" content="${esc(picture?.alt ?? opts.siteName)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="${preview}" />
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
${fontTags(lang, up)}${STYLE}
${isPublic(opts) ? `${LEAVE_WWW}\n` : ''}${KEEP_SOURCE}
${head}</head>
<body${tips ? ` data-tips="${tips}"` : ''}>
${drawingsFor(body)}<header class="top${isLong([...nav.map(([, words]) => words), open]) ? ' long' : ''}">
<div>${logo(opts.siteName, up, home, opts.exclude ? undefined : opts.beta?.label)}<a class="open" href="${home}">${open}</a></div>
<nav>${nav.map(([to, words]) => link(to, words, to === section?.path ? ` aria-current="${to === name ? 'page' : 'true'}"` : '')).join('')}</nav>
</header>${HEADER}
<main>
${
  breadcrumb.length > 2
    ? `<nav class="crumbs">${breadcrumb
        .slice(0, -1)
        .map(({ name: words, path: to }) => link(to, words))
        .join('')}<span>${esc(breadcrumb.at(-1)!.name)}</span></nav>\n`
    : ''
}${spaced(body)}
</main>
${language === ENGLISH && body.includes('<pre>') ? COPY : ''}${tips ? GEAR : ''}
<footer class="end"><div>
<ul>${[
    ...numberLinks(texts),
    // juanlab: only the pages this site has
    ...(opts.agentsPage === false ? [] : [['mcp/', 'MCP']]),
    ['faq/', shell.faq],
    ...(opts.privacyPage === false ? [] : [['privacy/', shell.privacy]]),
    ...(opts.termsPage === false ? [] : [['terms/', shell.terms]]),
  ]
    .map(([to, words]) => `<li>${link(to!, words!)}</li>`)
    .join('')}</ul>
${isTranslated ? `<ul class="languages">${LANGUAGES.map((known) => `<li>${known.lang === lang ? `<span aria-current="true">${known.name}</span>` : `<a href="${up}${folderOf(known.lang)}${name}" lang="${known.lang}" hreflang="${known.lang}">${known.name}</a>`}</li>`).join('')}</ul>\n` : ''}<p>${html(shell.notAffiliated, { site: opts.siteName })}</p>
</div></footer>
${opts.bodyEndHtml ?? ''}${countTag(name)}
</body>
</html>
`
}

export const isPublic = (opts: Options) =>
  !opts.publicSiteUrl || opts.publicSiteUrl === opts.siteUrl
export const publicUrl = (opts: Options) => opts.publicSiteUrl ?? opts.siteUrl
