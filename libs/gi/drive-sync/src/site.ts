/*
 * What a site can read: its release (`2.1.0`), with `+beta` on the beta site, which has characters
 * and gear the released one doesn't. A site that can't read all of a version keeps what it can't
 * (`withChanges`).
 */

declare const __GO_BETA_KITS__: boolean
const isBeta = typeof __GO_BETA_KITS__ === 'undefined' ? true : __GO_BETA_KITS__

/** This site, of `release` */
export const thisSite = (release: string) => siteOf(release, isBeta)

function siteOf(release: string, beta: boolean) {
  return beta ? `${release}+beta` : release
}
export const isBetaSite = (site: string) => site.endsWith('+beta')
const releaseOf = (site: string) => site.split('+')[0].split('.').map(Number)
function isAsNew(a: string, b: string) {
  const [first, second] = [releaseOf(a), releaseOf(b)]
  const i = first.findIndex((n, i) => n !== (second[i] ?? 0))
  return i < 0 || first[i] > (second[i] ?? 0)
}

/** Whether `site` can read all that `other` can */
export const readsAllOf = (site: string, other: string) =>
  isAsNew(site, other) && (isBetaSite(site) || !isBetaSite(other))

/** The site that can read what either can */
export const siteForBoth = (a: string, b: string) =>
  siteOf((isAsNew(a, b) ? a : b).split('+')[0], isBetaSite(a) || isBetaSite(b))
