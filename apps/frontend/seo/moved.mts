/**
 * Where pages were before: characters' had the address `/<name>-optimizer/` until v2.14, and some
 * have a second name; the guides together were at `/optimizers/` until v2.16. Cloudflare Pages sends
 * whoever comes there on (`_redirects`); GitHub Pages only serves files, so there a page does.
 */
import { ALIASES, type Character, characterPath } from './characters.mts'
import type { Language } from './language.mts'
import { esc, GUIDES_PATH, isPublic, type Options, slugify } from './shell.mts'

const before = (path: string) => path.replace('/', '-optimizer/')
const GUIDES_BEFORE = 'optimizers/'

interface Moved {
  from: string
  to: string
  name: string
}

function movedCharacters(characters: readonly Character[]): Moved[] {
  return characters.flatMap(({ key, name }) => {
    const to = characterPath({ key })
    const other = `${slugify(key)}/`
    const isCalledOtherwise = ALIASES[key] && other !== to
    return [
      before(to),
      ...(isCalledOtherwise ? [before(other), other] : []),
    ].map((from) => ({ from, to, name }))
  })
}

const movedGuides = (languages: readonly Language[]): Moved[] =>
  languages.map(({ folder, texts }) => ({
    from: folder + GUIDES_BEFORE,
    to: folder + GUIDES_PATH,
    name: texts.shell.builds,
  }))

function forwardingPage(
  { siteUrl, siteName }: Options,
  { from, to, name }: Moved
) {
  const address = '../'.repeat(from.split('/').length - 1) + to
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(name)} | ${esc(siteName)}</title>
<link rel="canonical" href="${siteUrl}${to}" />
<meta name="robots" content="noindex, follow" />
<meta http-equiv="refresh" content="0; url=${address}" />
</head>
<body><p><a href="${address}">${esc(name)}</a></p></body>
</html>
`
}

/** By path, for the site this build is for */
export function movedFiles(
  opts: Options,
  characters: readonly Character[],
  languages: readonly Language[]
): [string, string][] {
  const moved = [...movedCharacters(characters), ...movedGuides(languages)]
  // juanlab: GitHub Pages reads no `_redirects` (and the site is not at the domain's root)
  if (!isPublic(opts) || opts.forwardingPages)
    return moved.map((each) => [
      `${each.from}index.html`,
      forwardingPage(opts, each),
    ])
  const lines = moved.flatMap(({ from, to }) =>
    [from, from.replace(/\/$/, '')].map((each) => `/${each} /${to} 301`)
  )
  return [['_redirects', `${lines.join('\n')}\n`]]
}
