/**
 * The page for addresses that don't exist (GitHub Pages and Cloudflare Pages both serve 404.html;
 * without one, Cloudflare answers every unknown address with the app's home page)
 */
import {
  CALCULATOR_PATH,
  esc,
  GUIDES_PATH,
  type Options,
  page,
  TEAMS_PATH,
} from './shell.mts'

export function notFoundPage(opts: Options) {
  const name = esc(opts.siteName)
  return page({
    opts,
    path: '404.html',
    title: `Page not found | ${opts.siteName}`,
    description: `There's no page at this address of ${opts.siteName}.`,
    index: false,
    isAnywhere: true,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'Page not found', path: '404.html' },
    ],
    body: `<section class="opening plain">
<h1>Page not found</h1>
<p class="lead">There's no page at this address. Maybe you were looking for one of these.</p>
<p class="go"><a class="cta" href="/">Open ${name}</a> <a class="cta quiet" href="/${GUIDES_PATH}">Builds of every character</a> <a class="cta quiet" href="/${TEAMS_PATH}">DPS of known teams</a> <a class="cta quiet" href="/${CALCULATOR_PATH}">Team DPS calculator</a></p>
</section>`,
  })
}
