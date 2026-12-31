// biome-ignore-all lint/style/noRestrictedImports: parts of the same tool
// How many short links to teams there are, from the share Worker's database (tools/share-worker).
import { isOf } from './numbers.mjs'

const DAY = 86_400_000

/** `made`: in days since 1970. Never which teams they are of */
export const LINKS =
  'SELECT site, made, COUNT(*) AS links FROM team GROUP BY site, made'

const sum = (rows) => rows.reduce((all, { links }) => all + links, 0)

/**
 * The links there are, by the site they were made on, the most first. `made`: those of the last
 * `days` alone; of `hours`, or of all days, there is none.
 */
export function linkNumbers(rows, { site, days, hours }, now = Date.now()) {
  const from = !hours && days ? Math.floor(now / DAY) - days + 1 : undefined
  const count = (its) => ({
    links: sum(its),
    made:
      from === undefined ? undefined : sum(its.filter((x) => x.made >= from)),
  })
  const wanted = rows.filter(isOf(site))
  return {
    ...count(wanted),
    sites: [...Map.groupBy(wanted, (row) => row.site)]
      .map(([site, its]) => ({ site, ...count(its) }))
      .sort((a, b) => b.links - a.links),
  }
}
