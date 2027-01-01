/**
 * Where pages were before: characters' had the address `/<name>-optimizer/` until v2.14, and some
 * have a second name. Cloudflare Pages sends whoever comes there on (`_redirects`); GitHub Pages
 * only serves files, so there a page does.
 */
import { ALIASES, type Character, characterPath } from './characters.mts'
import { esc, isPublic, type Options, slugify } from './shell.mts'

const before = (slug: string) => `${slug}-optimizer/`

interface Moved {
  from: string
  to: Character
}

function movedPages(characters: readonly Character[]): Moved[] {
  return characters.flatMap((to) => {
    const other = slugify(to.key)
    const isCalledOtherwise = ALIASES[to.key] && other !== to.slug
    return [
      { from: before(to.slug), to },
      ...(isCalledOtherwise
        ? [
            { from: before(other), to },
            { from: `${other}/`, to },
          ]
        : []),
    ]
  })
}

function forwardingPage({ siteUrl, siteName }: Options, to: Character) {
  const path = characterPath(to)
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(to.name)} | ${esc(siteName)}</title>
<link rel="canonical" href="${siteUrl}${path}" />
<meta name="robots" content="noindex, follow" />
<meta http-equiv="refresh" content="0; url=../${path}" />
</head>
<body><p><a href="../${path}">${esc(to.name)}</a></p></body>
</html>
`
}

/** By path, for the site this build is for */
export function movedFiles(
  opts: Options,
  characters: readonly Character[]
): [string, string][] {
  const moved = movedPages(characters)
  // juanlab: GitHub Pages reads no `_redirects` (and the site is not at the domain's root)
  if (!isPublic(opts) || opts.forwardingPages)
    return moved.map(({ from, to }) => [
      `${from}index.html`,
      forwardingPage(opts, to),
    ])
  const lines = moved.flatMap(({ from, to }) =>
    [from, from.replace(/\/$/, '')].map(
      (each) => `/${each} /${characterPath(to)} 301`
    )
  )
  return [['_redirects', `${lines.join('\n')}\n`]]
}
