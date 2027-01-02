/**
 * Static, crawlable pages for search engines and AI crawlers (neither runs the app's JavaScript).
 *
 * The app is a single page with hash routes (`/#/characters/…`), which search engines treat as one
 * URL. At build time this emits plain HTML pages at real paths instead:
 * - `/<name>/` for every playable character (seo/characterPage.mts). Those in a computed team
 *   (seo-numbers/, made by tools/seo-builds) get what they do and wear in it, for each of their
 *   roles, and are indexed. The others are useful entry points into the app but too similar to each
 *   other to index (Google's doorway/scaled-content policies), so they are `noindex, follow` and
 *   left out of the sitemap until they get computed numbers.
 * - `/teams/` and `/teams/<members>/`: known teams with their DPS (seo/teams.mts)
 * - `/genshin-dps-calculator/`: any team's DPS, calculated in the browser (seo/calculator.mts)
 * - `/mcp/`: how AI agents calculate with the engine, and files for them (seo/agents.mts)
 * - `/guides/`, all characters' best builds side by side (seo/hub.mts), `/genshin-dps-ranking/`
 *   and `/genshin-energy-recharge/` (seo/rankings.mts)
 * - `/faq/`, `/privacy/` and `/terms/` (seo/legal.mts)
 * - `/fr/`, `/es/`…: the app's home page in other languages (hreflang-linked with `/`), and the
 *   pages of numbers in them (seo/numberPages.mts, texts in seo/texts/)
 * - `/data/team-dps.json` and `.csv`: the teams' numbers for others to use (seo/data.mts), and
 *   `/data/index.json` with a file for each team and character, for programs (seo/facts.ts)
 * - `sitemap.xml` (indexed pages only), `robots.txt` and `llms.txt`
 * A page has its numbers for the usual fight, and those for the others in a file beside it
 * (seo/switched.mts).
 * The sitemap's lastmod dates are set when publishing (tools/site/seo-publish.mjs), from what
 * actually changed since the deployed version.
 */
import type { Plugin } from 'vite'
import { agentsPage, downloadFiles, readDownloads } from './seo/agents.mts'
import { createArt, type OriginalsOf } from './seo/art.mts'
import { calculatorFiles, engineIn } from './seo/calculatorFiles.mts'
import { characterPage, isWorthIndexing } from './seo/characterPage.mts'
import {
  type Character,
  characterPath,
  loadCharacters,
  loadFights,
  siteCharacter,
} from './seo/characters.mts'
import { dataFiles } from './seo/data.mts'
import { factFiles } from './seo/factFiles.mts'
import { faqPage } from './seo/faq.mts'
import { fontFiles } from './seo/fonts.mts'
import { createGearTips } from './seo/gearTips.mts'
import { landingPages, linkLanguages } from './seo/landings.mts'
import { ENGLISH, otherLanguages, PAGES } from './seo/language.mts'
import { privacyPage, termsPage } from './seo/legal.mts'
import { llmsTxt } from './seo/llms.mts'
import { logoFiles } from './seo/logo.mts'
import { movedFiles } from './seo/moved.mts'
import { notFoundPage } from './seo/notFound.mts'
import { numberPages } from './seo/numberPages.mts'
import type { Site } from './seo/parts.mts'
import { USUAL } from './seo/settings'
import {
  isPublic,
  KEEP_SOURCE,
  LEAVE_WWW,
  type Options,
  publicUrl,
} from './seo/shell.mts'
import { NUMBERS_FILE, type SwitchedPage } from './seo/switched.mts'
import { teamPage } from './seo/teamPages.mts'
import { teamPath } from './seo/teams.mts'

/** Addresses of pages that are not a character's: no character can be called like one of them */
function checkAddresses(
  characters: readonly Character[],
  files: readonly string[]
) {
  const taken = new Set(files.map((file) => file.split('/', 1)[0]))
  for (const character of characters) {
    const path = characterPath(character)
    if (taken.has(path.slice(0, -1)))
      throw new Error(`[seo-pages] /${path} is not free for ${character.name}`)
  }
}

export function seoPagesPlugin(
  opts: Options,
  originalsOf: OriginalsOf
): Plugin {
  return {
    name: 'seo-pages',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => {
        const page = isPublic(opts)
          ? html.replace(
              '<head>',
              (head) => `${head}\n    ${LEAVE_WWW}\n    ${KEEP_SOURCE}`
            )
          : html
        // juanlab: no versions in other languages to link to
        return opts.languagePages === false
          ? page
          : linkLanguages(page, opts, publicUrl(opts))
      },
    },
    // (after Vite's own, which puts the built index.html in the bundle)
    generateBundle: {
      order: 'post',
      async handler(_output, bundle) {
        const chars = loadCharacters(opts)
        const { art, files: artFiles } = createArt(bundle, originalsOf)
        const characters = chars.map(siteCharacter)
        // juanlab: with languagePages false the pages of numbers (and the gear tips) are in English only
        const languages = [
          ENGLISH,
          ...(opts.languagePages === false ? [] : otherLanguages(characters)),
        ]
        const tips = createGearTips(opts, art, languages)
        const fights = loadFights(chars, opts)
        const data = fights[USUAL]
        const site: Site = {
          opts,
          data,
          fights,
          characters,
          art,
          tips: ({ lang }) => tips.get(lang)!.file,
        }
        const emitted: string[] = []
        const emit = (fileName: string, source: string | Uint8Array) => {
          emitted.push(fileName)
          this.emitFile({ type: 'asset', fileName, source })
        }
        const emitPage = (
          path: string,
          { html, numbers }: Partial<SwitchedPage> & { html: string }
        ) => {
          emit(`${path}index.html`, html)
          if (numbers) emit(path + NUMBERS_FILE, numbers)
        }
        const calculator = calculatorFiles(site, chars, bundle)
        for (const language of languages)
          for (const [path, page] of Object.entries(
            numberPages(site, calculator, language)
          ))
            emitPage(language.folder + path, page)
        for (const team of data.teams)
          emitPage(teamPath(team), teamPage(site, team))
        for (const [file, text] of Object.entries({
          ...dataFiles(site),
          ...factFiles(site, characters, calculator.data, engineIn(bundle)),
        }))
          emit(file, text)
        const downloads = readDownloads()
        // juanlab: no /mcp/ page (agentsPage false), no Privacy or Terms of Stellar's
        if (opts.agentsPage !== false)
          emit('mcp/index.html', agentsPage(opts, data, downloads))
        if (downloads && opts.agentsPage !== false)
          for (const [file, source] of Object.entries(
            downloadFiles(opts, downloads)
          ))
            emit(file, source)
        emit('faq/index.html', faqPage(site, chars))
        if (opts.privacyPage !== false)
          emit('privacy/index.html', (opts.privacyPage ?? privacyPage)(opts))
        if (opts.termsPage !== false) emit('terms/index.html', termsPage(opts))
        emit('llms.txt', llmsTxt(site, chars))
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
        if (opts.languagePages !== false)
          for (const [file, text] of landingPages(html, opts)) emit(file, text)
        checkAddresses(chars, [...emitted, ...Object.keys(bundle)])
        for (const c of chars)
          emitPage(characterPath(c), characterPage(site, c, chars))
        for (const [file, text] of movedFiles(opts, chars, languages))
          emit(file, text)
        for (const { file, content } of tips.values()) emit(file, content)
        for (const [file, source] of [...fontFiles(), ...logoFiles])
          emit(file, source)
        for (const [file, picture] of await artFiles()) emit(file, picture)
        // indexed pages only; tools/site/seo-publish.mjs sets each lastmod from real changes
        const today = new Date().toISOString().slice(0, 10)
        const urls = isPublic(opts)
          ? [
              ...languages.flatMap(({ folder }) =>
                PAGES.map((path) => folder + path)
              ),
              ...(opts.agentsPage === false ? [] : ['mcp/']),
              'import-spec/',
              'faq/',
              ...(opts.privacyPage === false ? [] : ['privacy/']),
              ...(opts.termsPage === false ? [] : ['terms/']),
              ...chars
                .filter((c) => isWorthIndexing(c, data))
                .map(characterPath),
              ...data.teams.map(teamPath),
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
          // (search engines, AI answers and AI training may all use it: https://contentsignals.org)
          `User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=yes\nAllow: /\n${isPublic(opts) ? `\nSitemap: ${opts.siteUrl}sitemap.xml\n` : ''}`
        )
      },
    },
  }
}
