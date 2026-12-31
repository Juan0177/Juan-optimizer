/*
 * Short links to teams: the site's Worker (tools/share-worker) keeps a team link's data and gives it
 * out again by a short id. The same data always has the same id.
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
/** How long to wait for the Worker */
const TIMEOUT = 20_000

/** `busy`: too many links in a short time; `gone`: no team has that id (any more) */
export type TeamShareProblem = 'busy' | 'gone' | 'failed'
export class TeamShareError extends Error {
  constructor(readonly why: TeamShareProblem) {
    super(`Team link: ${why}`)
  }
}

async function ask(path = '', init?: RequestInit) {
  if (!WORKER) throw new TeamShareError('failed')
  const answer = await fetch(`${WORKER}${path}`, {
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
  const answer = await ask('', { method: 'POST', body: data })
  const { url } = (await answer.json()) as { url: string }
  return url
}

/** The data a short link stands for */
export const sharedTeamData = async (id: string): Promise<string> =>
  (await ask(`/${encodeURIComponent(id)}`)).text()

/** The id in a short link pasted whole; undefined when the text is none */
export const teamShareIdOf = (text: string): string | undefined =>
  new RegExp(`^(?:https?://)?[^\\s/]+/(?:#/)?t/(${ID})/?$`).exec(
    text.trim()
  )?.[1]
