// viteStaticCopy contains some `require`, so we need to have our config as .mts instead of .ts.
// https://vitejs.dev/guide/troubleshooting.html#this-package-is-esm-only

import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin'
/// <reference types="vitest" />
import react from '@vitejs/plugin-react'
import { defineConfig, minifySync, normalizePath, type Plugin } from 'vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'
// biome-ignore lint/style/noRestrictedImports: the build plugin below must run the exact derivation used at runtime
import { deriveCoreStats } from '../../engine/packages/data/stats/src/coreStats/derive'
import { testTier } from '../../engine/tools/testTier.mjs'
// biome-ignore lint/style/noRestrictedImports: put into the page as text
import { siteLanguage } from '../../libs/gi/i18n/src/siteLanguage'
// biome-ignore lint/style/noRestrictedImports: as above
import * as changelog from '../../libs/gi/ui/src/changelog/types'
// biome-ignore lint/style/noRestrictedImports: put into the page as text
import * as early from '../../libs/gi/usage/src/early'
import pkg from '../../package.json' with { type: 'json' }
import { missingLocales } from './locales-missing.mts'
import { countTag } from './seo/shell.mts'
import { NAMESPACE } from './src/app/agent/workerStart'
import { importHelpers } from './src/app/importAgain'
import { artListPlugin } from './vite-plugin-art-list.mts'
import { chatCardPlugin } from './vite-plugin-chat-card.mts'
import {
  betaKeys,
  betaKeyTest,
  dropLinesNaming,
  readBetaContent,
  releasedOnlyPlugin,
  stripBetaKeys,
} from './vite-plugin-released.mts'
import { seoPagesPlugin } from './vite-plugin-seo-pages.mts'
import { sharedWorkers } from './vite-plugin-shared-workers.mts'
import { webpAssets } from './vite-plugin-webp.mts'

/**
 * Workers use game data without rendering its sheets. Discard artwork and styles so the bundle
 * neither duplicates the page's images nor tries to inject CSS into a worker's missing DOM.
 */
const noWorkerPresentation = (): Plugin => ({
  name: 'no-worker-presentation',
  enforce: 'pre',
  load(id) {
    if (/\.css(?:\?.*)?$/i.test(id)) return ''
    if (/\.(png|jpe?g|webp|gif|svg|avif)(\?.*)?$/i.test(id))
      return 'export default ""'
    return undefined
  },
})

/** Unreleased content: on the beta site only (see beta-content.json) */
const beta = readBetaContent(resolve(__dirname, 'beta-content.json'))
/**
 * GO_RELEASED=1: the released-only build, for stellaroptimizer.com (into dist/apps/frontend-released).
 * The default build is the beta site (gi-beta73.github.io), with everything.
 */
const released = process.env.GO_RELEASED === '1'

const workerPlugins = () => [
  noWorkerPresentation(),
  released && releasedOnlyPlugin(beta, { locales: false }),
  nxViteTsPaths(),
]
const webp = webpAssets({
  cacheDir: resolve(__dirname, '../../node_modules/.cache/go-webp'),
})
const workers = sharedWorkers(
  ['../../engine/packages', '../../libs', 'src'].map((dir) =>
    resolve(__dirname, dir)
  ),
  workerPlugins
)

/**
 * Loading/validating the database needs ~50 kB of the ~1 MB game data file (allStat_gen.json).
 * In production builds, replace `coreStats/data.ts` (which derives that subset from the full file
 * at runtime) with the precomputed subset, so the full file is only downloaded by the pages that
 * use it. Same function, same input: the values are identical to the runtime derivation.
 */
function coreStatsPlugin(): Plugin {
  const statsDir = resolve(__dirname, '../../engine/packages/data/stats/src')
  const dataModule = normalizePath(resolve(statsDir, 'coreStats/data.ts'))
  return {
    name: 'go-core-stats',
    apply: 'build',
    enforce: 'pre',
    load(id) {
      if (normalizePath(id) !== dataModule) return null
      const jsonFile = resolve(statsDir, 'allStat_gen.json')
      this.addWatchFile(jsonFile)
      const data = JSON.parse(readFileSync(jsonFile, 'utf8'))
      if (released) stripBetaKeys(data, betaKeyTest(beta))
      const core = deriveCoreStats(data)
      return `export const coreStats = JSON.parse(${JSON.stringify(JSON.stringify(core))})`
    },
  }
}

const changelogDir = resolve(__dirname, '../../libs/gi/ui/src/changelog')
const changelogFile = resolve(changelogDir, 'changelog.json')
/** The releases, without the lines about beta content in the released-only build */
function readReleases(): changelog.Release[] {
  const releases = JSON.parse(readFileSync(changelogFile, 'utf8'))
  if (released) {
    stripBetaKeys(releases, betaKeyTest(beta))
    dropLinesNaming(releases, [
      ...beta.characters,
      ...beta.leakNames,
      ...(beta.otherNames ?? []),
    ])
  }
  return releases
}

/**
 * The footer and home page only need the latest release version and the newest notes, not the full
 * ~125 kB changelog history: they are in the page (`pageGlobals`), and `changelog.json` is only
 * downloaded when a user actually opens the Changelog dialog. The dialog itself gets its releases a
 * page at a time: the first inlined, each later page its own chunk.
 */
function changelogSummaryPlugin(): Plugin {
  const summaryModule = normalizePath(resolve(changelogDir, 'summary.ts'))
  const pagesModule = normalizePath(resolve(changelogDir, 'pages.ts'))
  const pageId = 'virtual:changelog-page-'
  const PAGE_SIZE = 10
  const page = (releases: changelog.Release[], i: number) =>
    releases
      .filter(changelog.hasNotes)
      .slice(i * PAGE_SIZE, (i + 1) * PAGE_SIZE)
  return {
    name: 'go-changelog-summary',
    apply: 'build',
    enforce: 'pre',
    resolveId(id) {
      return id.startsWith(pageId) ? `\0${id}` : null
    },
    load(id) {
      const path = normalizePath(id)
      const isPage = id.startsWith(`\0${pageId}`)
      if (path !== summaryModule && path !== pagesModule && !isPage) return null
      if (path === summaryModule)
        return `export const { currentRelease, whatsNew, hasEarlierReleases } = ${PAGE_GLOBAL}`
      this.addWatchFile(changelogFile)
      const data = readReleases()
      if (isPage) {
        const i = Number(id.slice(`\0${pageId}`.length))
        return `export default JSON.parse(${JSON.stringify(JSON.stringify(page(data, i)))})`
      }
      const count = Math.ceil(
        data.filter(changelog.hasNotes).length / PAGE_SIZE
      )
      const loaders = Array.from({ length: count }, (_, i) =>
        i === 0
          ? 'async () => firstPage'
          : `() => import(${JSON.stringify(`${pageId}${i}`)}).then((m) => m.default)`
      )
      return [
        `export const PAGE_SIZE = ${PAGE_SIZE}`,
        `export const firstPage = ${JSON.stringify(page(data, 0))}`,
        `export const pageCount = ${count}`,
        `const loaders = [${loaders.join(', ')}]`,
        'export const loadPage = (page) => loaders[page]()',
      ].join('\n')
    },
  }
}

/**
 * Inline tiny entry stylesheets (<= 4 kB) directly into `index.html` so the boot splash screen
 * paints immediately at TTFB with zero render-blocking external CSS requests.
 */
function inlineSmallCssPlugin(maxBytes = 4096): Plugin {
  return {
    name: 'go-inline-small-css',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const bundle = ctx.bundle
        if (!bundle) return html
        const referencedByChunk = new Set<string>()
        for (const item of Object.values(bundle)) {
          if (item.type !== 'chunk') continue
          for (const cssFile of item.viteMetadata?.importedCss ?? [])
            referencedByChunk.add(cssFile)
        }
        return html.replace(
          /<link\s+rel="stylesheet"[^>]*href="(?:\.\/)?([^"]+\.css)"[^>]*>/g,
          (tag, href: string) => {
            const asset = bundle[href]
            if (asset?.type !== 'asset') return tag
            const css =
              typeof asset.source === 'string'
                ? asset.source
                : Buffer.from(asset.source).toString('utf8')
            if (Buffer.byteLength(css, 'utf8') > maxBytes) return tag
            if (!referencedByChunk.has(href)) delete bundle[href]
            return `<style>${css}</style>`
          }
        )
      },
    },
  }
}

/**
 * Precompute the tiny English `ui` and `page_home` locale bundle once at build time so `i18n.ts`
 * initializes synchronously for English visitors without duplicating the JSON via `define`.
 */
function bootLocalesPlugin(): Plugin {
  const bootModule = normalizePath(
    resolve(__dirname, '../../libs/gi/i18n/src/bootLocales.ts')
  )
  const base = resolve(
    __dirname,
    '../../libs/gi/localization/assets/locales/en'
  )
  return {
    name: 'go-boot-locales',
    apply: 'build',
    enforce: 'pre',
    load(id) {
      if (normalizePath(id) !== bootModule) return null
      const out: Record<string, unknown> = {}
      for (const ns of ['ui', 'page_home']) {
        const file = resolve(base, `${ns}.json`)
        this.addWatchFile(file)
        const data = JSON.parse(readFileSync(file, 'utf8'))
        if (released) stripBetaKeys(data, betaKeyTest(beta))
        out[ns] = data
      }
      return `export const bootEnLocales = JSON.parse(${JSON.stringify(JSON.stringify(out))})`
    },
  }
}

/** The locale folders copied to `assets/locales` (unhashed file names, loaded by i18next). */
/**
 * Cloudflare Web Analytics: cookieless visit counts for the published sites (no consent banner
 * needed). Production builds only, and only on the real hosts, so local runs (dev server, smoke
 * tests of dist) are never counted. Each host has its own Web Analytics site, so the beta and the
 * released site are counted apart; the tokens are the public site tags from the Cloudflare
 * dashboard (Web Analytics → the site → Manage site), not secrets. gi-beta73.github.io's site is
 * in another Cloudflare account than stellaroptimizer.com's (set up as "JS Snippet installation",
 * so Cloudflare injects nothing itself).
 * Opening a site once with `?notrack` stops counting that browser there (for the site's own
 * team); `?notrack=off` counts it again.
 */
const CF_WEB_ANALYTICS_TOKENS: Record<string, string> = {
  'gi-beta73.github.io': 'ec971696b247424ca782ce28157bc5af',
  'stellaroptimizer.com': 'cb9d851f67d541428fdf3ef910d61702',
}
/** The site search engines show (canonical links, sitemap): the released one, not the beta */
const PUBLIC_HOST = 'stellaroptimizer.com'
const BETA_HOST = 'gi-beta73.github.io'
const siteHost = released ? PUBLIC_HOST : BETA_HOST
// the beacon finds its config by the data-cf-beacon attribute when inserted this way
const cfBeacon = (host: string) => `(() => {
  try {
    const q = new URLSearchParams(location.search)
    if (q.get('notrack') === 'off') localStorage.removeItem('stellar-notrack')
    else if (q.has('notrack')) localStorage.setItem('stellar-notrack', '1')
    if (localStorage.getItem('stellar-notrack')) return
  } catch {}
  if (location.hostname.replace(/^www[.]/, '') !== ${JSON.stringify(host)}) return
  const s = document.createElement('script')
  s.type = 'module'
  s.src = 'https://static.cloudflareinsights.com/beacon.min.js'
  s.dataset.cfBeacon = JSON.stringify({ token: ${JSON.stringify(CF_WEB_ANALYTICS_TOKENS[host])} })
  document.head.appendChild(s)
})()`
function cloudflareWebAnalyticsPlugin(host: string): Plugin {
  return {
    name: 'cf-web-analytics',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'script', children: cfBeacon(host), injectTo: 'body' },
    ],
  }
}

/** What it says to the visitor, in each language: the page has it before any text is loaded */
function startWords() {
  const base = resolve(__dirname, '../../libs/gi/localization/assets/locales')
  const words: Record<string, early.StartWords> = {}
  for (const language of readdirSync(base)) {
    const file = resolve(base, language, 'page_error.json')
    const { start, refresh } = JSON.parse(readFileSync(file, 'utf8'))
    words[language] = { ...start, again: refresh }
  }
  return JSON.stringify(words).replaceAll('<', '\\u003c')
}
/** The page's first script: it tells of an app that never starts (see libs/gi/usage/src/early.ts) */
function earlyWatchPlugin(): Plugin {
  const { code } = minifySync(
    'early.js',
    `(${early.replaceBlockedStorage})();(${early.watchStart})(${startWords()}, ${siteLanguage}, ${early.usageUrl})`
  )
  return {
    name: 'go-early-watch',
    apply: 'build',
    transformIndexHtml: (html) =>
      // (after the charset, which has to be in the page's first 1024 bytes)
      html.replace(
        '<meta charset="utf-8" />',
        (meta) => `${meta}<script>${code}</script>`
      ),
  }
}

/** A script that did not arrive is asked for again (see src/app/importAgain.ts) */
function importAgainPlugin(): Plugin {
  // (main.tsx reloads the page: until it is gone, the import would come back as `undefined`)
  const unlessReloaded =
    '(error) => { handlePreloadError(error); return new Promise(() => {}) }'
  const address = '(file) => import.meta.resolve?.(file)'
  const once = 'baseModule().catch(handlePreloadError)'
  const isSeen = 'if (dep in seen) return;'
  let isIn = false
  return {
    name: 'go-import-again',
    apply: 'build',
    transform: {
      filter: { id: /vite\/preload-helper/ },
      handler(code) {
        isIn = code.includes(once) && code.includes(isSeen)
        return [
          code
            .replace(
              once,
              `importAgain(baseModule, ${address}).catch(${unlessReloaded})`
            )
            // (the page has all styles in it: inlineSmallCssPlugin)
            .replace(
              isSeen,
              `if (dep.endsWith('.css')) return; if (arrives(dep)) return arrives(dep); ${isSeen}`
            ),
          importHelpers,
        ].join('\n')
      },
    },
    generateBundle() {
      if (!isIn) this.error('Vite imports scripts another way: see importAgain')
    },
    writeBundle(_, bundle) {
      const files = Object.values(bundle)
      const textOf = (name: string) => {
        const file = bundle[name]
        return file?.type === 'asset' ? file.source.toString() : ''
      }
      const page = textOf('index.html')
      if (
        !files.some(
          (file) =>
            file.type === 'chunk' && file.code.includes('__vite__mapDeps([')
        )
      )
        this.error('No import preloads the scripts it needs')
      for (const { fileName } of files)
        if (fileName.endsWith('.css'))
          if (!page.includes(textOf(fileName)) && !page.includes(fileName))
            this.error(`Nothing loads ${fileName}: see importAgainPlugin`)
    },
  }
}

const localeDirs = [
  '../../libs/common/localization/assets/locales',
  '../../libs/gi/localization/assets/locales',
  '../../libs/gi/dm-localization/assets/locales',
].map((dir) => normalizePath(resolve(__dirname, dir)))

/**
 * Content hash of every locale file. i18n.ts adds it to the locale URLs as `?v=`: the service worker
 * serves those unhashed files stale-while-revalidate, so without it the first visit after a deploy
 * gets the previous deploy's text (new items show as raw keys). Text that did not change keeps the
 * same hash, and so its cache.
 */
function hashLocales() {
  const hash = createHash('sha1')
  for (const dir of localeDirs)
    for (const file of readdirSync(dir, {
      recursive: true,
      encoding: 'utf8',
    }).sort()) {
      if (!file.endsWith('.json')) continue
      hash.update(file).update(readFileSync(resolve(dir, file)))
    }
  return hash.digest('hex').slice(0, 10)
}

/**
 * This build's id: in the app (__GO_BUILD_ID__), in version.json (what the live site serves, never
 * cached) and in sw.js (a new id makes a new service worker, which takes over when the update
 * notice's Reload asks for it or once the open pages are closed; it also gets the list of the
 * build's scripts, to know which cached ones are still used). See src/app/updateCheck.ts.
 */
const buildId = Date.now().toString(36)
/**
 * What every deploy changes is in the page, not in the scripts, so a script nobody changed keeps
 * its file name (and stays in the visitors' caches) from one deploy to the next.
 */
const PAGE_GLOBAL = 'globalThis.__GO_BUILD__'
function pageGlobals() {
  const releases = readReleases()
  const { version, date } = releases[0]
  return {
    id: buildId,
    locales: hashLocales(),
    currentRelease: { version, date },
    whatsNew: changelog.newestNotes(releases),
    hasEarlierReleases: releases.filter(changelog.hasNotes).length > 1,
    // (what a run's workers are made of: see src/app/runFiles.ts)
    runFiles: workers.files,
  }
}
/**
 * stellaroptimizer.com (Cloudflare Pages): files with a content hash in their name never change, so
 * neither Cloudflare nor the browser asks for them again. Not the rest of assets/ (texts, sounds).
 */
const CLOUDFLARE_HEADERS = [
  ...['js', 'css', 'webp', 'png', 'svg'].map(
    (ext) =>
      `/assets/*.${ext}\n  Cache-Control: public, max-age=31536000, immutable\n`
  ),
  // (what AI agents can use here, for those that look at the headers)
  '/\n  Link: </llms.txt>; rel="describedby"; type="text/markdown", </mcp/>; rel="service-doc"; type="text/html"\n',
  // (Google reads there that the connector is ours, tools/mcp-worker/listing: a file without a type)
  '/.well-known/google-connected-apps\n  Content-Type: application/json\n',
  // (the site has these addresses as well: search engines are to show its own)
  ...[
    'https://:project.pages.dev/*',
    'https://:version.:project.pages.dev/*',
  ].map((copy) => `${copy}\n  X-Robots-Tag: noindex\n`),
].join('')
function buildVersionPlugin(): Plugin {
  return {
    name: 'go-build-version',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'script',
        children: `${PAGE_GLOBAL}=${JSON.stringify(pageGlobals()).replaceAll('<', '\\u003c')}`,
        injectTo: 'head',
      },
    ],
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({
          build: buildId,
          version: readReleases()[0].version,
        }),
      })
      if (released)
        this.emitFile({
          type: 'asset',
          fileName: '_headers',
          source: CLOUDFLARE_HEADERS,
        })
    },
    writeBundle(options, bundle) {
      const sw = resolve(options.dir ?? '', 'sw.js')
      if (!existsSync(sw)) return
      const code = Object.keys(bundle)
        .filter((file) => /^assets\/[^/]+\.(js|css)$/.test(file))
        .map((file) => file.slice('assets/'.length))
      writeFileSync(
        sw,
        readFileSync(sw, 'utf8')
          .replaceAll('__GO_BUILD_ID__', buildId)
          .replaceAll('__GO_LOCALES_VERSION__', hashLocales())
          .replaceAll('__GO_CODE_FILES__', code.join(' '))
      )
    },
  }
}

export default defineConfig(({ command }) => ({
  base: './',
  root: __dirname,
  cacheDir: '../../node_modules/.vite/apps/frontend',

  server: {
    port: 4200,
    host: 'localhost',
  },

  preview: {
    port: 4300,
    host: 'localhost',
  },

  plugins: [
    // the released-only build leaves the beta content out (see vite-plugin-released.mts)
    released && releasedOnlyPlugin(beta),
    workers.plugin,
    // Production builds ship large PNG art as WebP (see vite-plugin-webp.mts).
    webp,
    artListPlugin(webp.originalsOf),
    coreStatsPlugin(),
    changelogSummaryPlugin(),
    bootLocalesPlugin(),
    inlineSmallCssPlugin(),
    buildVersionPlugin(),
    earlyWatchPlugin(),
    importAgainPlugin(),
    cloudflareWebAnalyticsPlugin(siteHost),
    // static landing pages (/<character>/, /guides/), sitemap.xml and robots.txt
    seoPagesPlugin(
      {
        siteUrl: `https://${siteHost}/`,
        publicSiteUrl: `https://${PUBLIC_HOST}/`,
        siteName: 'Stellar Optimizer',
        englishTexts: `assets/locales/en/${NAMESPACE}.json?v=${hashLocales()}`,
        bodyEndHtml: `<script>${cfBeacon(siteHost)}</script>`,
        beta,
        // the released-only build: no beta characters' pages, no beta weapons or sets in rankings
        exclude: released
          ? new Set([...beta.characters, ...beta.weapons, ...beta.artifactSets])
          : undefined,
      },
      webp.originalsOf
    ),
    // the card with a team's DPS that ChatGPT and Claude show
    chatCardPlugin(),
    react(),
    nxViteTsPaths(),
    // Nx executor for vite does not support `assets` prop for copying files.
    // So we need to do it with this plugin. This works for both `build` and `serve`.
    viteStaticCopy({
      targets: [
        ...localeDirs.map((src) => ({ src, dest: 'assets' })),
        {
          src: normalizePath(resolve('../../apps/frontend/assets/*')),
          dest: 'assets',
        },
        // the team link format, for other sites' "Open in Stellar Optimizer" buttons: /import-spec/
        {
          src: normalizePath(resolve('../../docs/import-spec.html')),
          dest: 'import-spec',
          rename: 'index.html',
          transform: (html: string) =>
            html
              // (nothing on the released site names the beta one)
              .replace(/<!--beta-->.*<!--\/beta-->/s, released ? '' : '$&')
              .replace('</body>', (end) => countTag('import-spec/') + end),
        },
      ],
      // Force page to reload if we change any of the above files
      watch: {
        reloadPageOnChange: true,
      },
    }),
  ],

  define: {
    // 7.4 beta kit updates to live characters (Enlightenment): off in the released-only build
    __GO_BETA_KITS__: JSON.stringify(!released),
    // Experimental KQM: local development only by default. Explicit 1/0 enables/disables it.
    __GO_KQM_THEORYCRAFTING__: JSON.stringify(
      process.env.GO_KQM_THEORYCRAFTING === undefined
        ? command === 'serve'
        : process.env.GO_KQM_THEORYCRAFTING === '1'
    ),
    // Only expose the app's own NX_* settings (+ NODE_ENV). Passing the whole `process.env`
    // embeds the build machine's environment (user name, paths, session tokens) in the bundle.
    'process.env': Object.fromEntries(
      Object.entries(process.env).filter(
        ([k]) =>
          (k.startsWith('NX_URL') ||
            k === 'NODE_ENV' ||
            k === 'NX_URLS_GUIDES') &&
          !/PATREON|PAYPAL|TWITCH|TWITTER/.test(k)
      )
    ),
    __VERSION__: `"${pkg.version}"`,
    __GO_LOCALES_VERSION__:
      command === 'build'
        ? `${PAGE_GLOBAL}?.locales`
        : JSON.stringify(hashLocales()),
    __GO_LOCALES_MISSING__: JSON.stringify(
      missingLocales(localeDirs, released ? betaKeyTest(beta) : undefined)
    ),
    __GO_BUILD_ID__:
      command === 'build' ? `${PAGE_GLOBAL}?.id` : JSON.stringify(buildId),
    __GO_RUN_FILES__:
      command === 'build' ? `${PAGE_GLOBAL}?.runFiles` : 'undefined',
    // unreleased content's keys and the beta's name, for the mark on share pictures that show it
    // (neither on the released site: no names)
    __GO_BETA_KEYS__: JSON.stringify(released ? [] : betaKeys(beta)),
    __GO_BETA_LABEL__: JSON.stringify(released ? '' : (beta.label ?? 'Beta')),
  },

  // (one that `sharedWorkers` does not know)
  worker: { plugins: workerPlugins },

  build: {
    outDir: released
      ? '../../dist/apps/frontend-released'
      : '../../dist/apps/frontend',
    // Scripts import each other by names that stay the same, and the page's import map says which
    // file each one is: a changed script no longer renames every script that uses it.
    chunkImportMap: true,
    // GO_SOURCEMAPS=1: a deploy's, which tools/site/keep-source-maps.mjs moves out of the build to read
    // the errors players run into with; the scripts do not name them
    sourcemap: process.env.GO_SOURCEMAPS === '1' ? 'hidden' : false,
    reportCompressedSize: true,
    // The bundled npm packages' licences (they ask for their notices to travel with the
    // code). Not linked from the UI; next to LICENSE.txt (public/) at the site root.
    license: { fileName: 'THIRD-PARTY-LICENSES.md' },
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    // The asset maps in libs/gi/assets reference every icon of every character. Inlining the small
    // ones as base64 put ~600 kB of images into the startup JS; emit them as files instead.
    assetsInlineLimit: (file: string) =>
      file.includes('/libs/gi/assets/') ? false : undefined,
    rolldownOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        // `/genshin-dps-calculator/`: seoPagesPlugin makes its page
        calculator: resolve(__dirname, 'src/calculator/main.ts'),
      },
      // (Vite lists the scripts to preload with an import by this one's base, '/' when unset: with
      // ours it found none of them)
      experimental: { chunkImportMap: { baseUrl: './' } },
      output: {
        // Keep the initial boot graph compact (a couple of well-sized chunks instead of 25+ tiny
        // micro-chunks that amplify CDN cold-miss tail latency on first load).
        codeSplitting: {
          groups: [
            {
              name: 'vendor',
              test: /node_modules/,
              tags: ['$initial'],
              priority: 20,
            },
            {
              name: 'app-core',
              test: /[\\/](libs|engine)[\\/]/,
              tags: ['$initial'],
              priority: 10,
            },
          ],
        },
      },
      treeshake: {
        // Workspace libraries are imported through barrel files (`export * from ...`). Declaring
        // them side-effect free lets the bundler drop re-exports a chunk does not use, so the
        // entry chunk no longer carries every sheet, the OCR scanner, etc.
        // Exceptions: modules that are imported only for their effect — stylesheets, the i18n
        // bootstrap, and gi/ui's index (it imports the global App.scss). Keep this list in sync
        // when adding a bare `import './x'` to a lib.
        moduleSideEffects: (id: string, external: boolean) => {
          if (external || (!id.includes('/libs/') && !id.includes('/engine/')))
            return undefined
          if (/\.(css|scss|sass)(\?|$)/.test(id)) return true
          if (/\/libs\/gi\/i18n\/src\/(index|i18n)\.tsx?$/.test(id)) return true
          if (id.endsWith('/libs/gi/ui/src/index.ts')) return true
          return false
        },
      },
    },
  },

  test: {
    watch: false,
    globals: true,
    environment: 'jsdom',
    ...testTier('{seo,src}/**/*', 'ts,tsx'),
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../coverage/apps/frontend',
      provider: 'v8',
    },
  },
}))
