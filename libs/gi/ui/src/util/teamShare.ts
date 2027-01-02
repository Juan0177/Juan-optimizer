/*
 * Short links to teams: the site's Worker (tools/share-worker) keeps a team link's data and gives it
 * out again by a short id. The same data always has the same id.
 *
 * A guide's team has such a link too, with its page's address for an id: its data are on the site.
 */

/** The route a short link opens: `/t/<id>` */
export const TEAM_SHARE_PATH = '/t'

const WORKER = /^(localhost|127\.0\.0\.1)$/.test(
  globalThis.location?.hostname ?? 'localhost'
)
  ? 'http://localhost:8795/api/share'
  : // juanlab: no short links of our own yet, and nothing goes to Stellar Optimizer's Worker
    undefined
const ID = '[1-9A-HJ-NP-Za-km-z]{7,12}'
/** "hu-tao-yelan-xingqiu-zhongli": `teams/<it>/` is its page, `data/teams/<it>.json` what that says */
const GUIDE_TEAM = '[a-z]+(?:-[a-z]+)+'
export const isGuideTeam = (id: string) =>
  new RegExp(`^${GUIDE_TEAM}$`).test(id)
/** "…-stygian-casual": as it is played in that fight (apps/frontend/seo/settings.ts), in the same file */
const GUIDE_FIGHT = /^(.+)-((?:abyss|stygian)-(?:pro|normal|casual))$/
/** How long to wait for the Worker */
const TIMEOUT = 20_000

/** `busy`: too many links in a short time; `gone`: no team has that id (any more) */
export type TeamShareProblem = 'busy' | 'gone' | 'failed'
export class TeamShareError extends Error {
  constructor(readonly why: TeamShareProblem) {
    super(`Team link: ${why}`)
  }
}

async function ask(url: string | undefined, init?: RequestInit) {
  // juanlab: no Worker of ours for the short links (WORKER undefined)
  if (!url) throw new TeamShareError('failed')
  const answer = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(TIMEOUT),
  }).catch(() => undefined)
  if (answer?.ok) return answer
  throw new TeamShareError(
    answer?.status === 429 ? 'busy' : answer?.status === 404 ? 'gone' : 'failed'
  )
}

/** Keeps a team link's data; its short link */
export async function shareTeamData(data: string): Promise<string> {
  const answer = await ask(WORKER, { method: 'POST', body: data })
  const { url } = (await answer.json()) as { url: string }
  return url
}

/** What a guide's file says that matters here (apps/frontend/seo/facts.ts) */
interface GuideFacts {
  link: string
  fights?: Record<string, { link: string }>
}

/** The data a short link stands for */
export async function sharedTeamData(id: string): Promise<string> {
  if (!isGuideTeam(id))
    return (await ask(WORKER && `${WORKER}/${encodeURIComponent(id)}`)).text()
  const [, team = id, fight = ''] = GUIDE_FIGHT.exec(id) ?? []
  const answer = await ask(`data/teams/${team}.json`)
  const facts = (await answer.json()) as GuideFacts
  const { link } = facts.fights?.[fight] ?? facts
  return link.split('data=')[1]!
}

/** What a pasted link to a shared team has after `/t/`: an id, or the team itself. Undefined when it is none */
export const teamShareIdOf = (text: string): string | undefined =>
  new RegExp(
    `^(?:https?://)?[^\\s/]+/(?:#/)?t/(${ID}|${GUIDE_TEAM}|[jz]\\.[\\w-]+)/?$`
  ).exec(text.trim())?.[1]
