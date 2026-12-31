import { packKqmRun, unpackKqmRun } from '@genshin-optimizer/gi/db'
import type { TeamLink, TeamLinkJson } from '@genshin-optimizer/gi/team-link'
import {
  decodeTeamLink,
  encodeTeamLink,
  readTeamLink,
} from '@genshin-optimizer/gi/team-link'

/*
 * A team shared from here: a team link's data that any reader of the format knows (its members,
 * builds and rotation in brief), with the whole team beside it (`extensions.stellarOptimizer`), and
 * the results of its KQM run after a `~`.
 */
const LIMITS = { payload: 200_000, json: 1_500_000 }
const RESULTS_LIMITS = { payload: 200_000, json: 12_000_000 }
const BETWEEN = '~'

export type SharedTab = 'optimize' | 'kqm'
/** The whole team, as it was exported (`database.teams.export`) */
export interface OwnTeam {
  team: object
  /** The tab it was shared from */
  tab: SharedTab
  /** The KQM run shown there: its result, and how long it took (seconds) */
  results?: { result: Record<string, unknown>; seconds: number }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A shared team as one text */
export function packSharedTeam(
  link: TeamLinkJson,
  { team, tab, results }: OwnTeam
): string {
  const [brief] = link.teams
  const data = encodeTeamLink({
    ...link,
    teams: [{ ...brief, extensions: { stellarOptimizer: { tab, team } } }],
  })
  if (!results) return data
  const packed = encodeTeamLink(
    packKqmRun({ ...results }) as unknown as TeamLinkJson
  )
  const whole = `${data}${BETWEEN}${packed}`
  return whole.length > LIMITS.payload ? data : whole
}

/** A short link's data read: what is in it, and its team as a whole when that came with it */
export function readSharedTeam(data: string): {
  /** The data without the results: what a team link carries */
  payload: string
  link: TeamLink
  own?: OwnTeam
} {
  const [payload, packed] = data.trim().split(BETWEEN)
  const raw = decodeTeamLink(payload, LIMITS)
  const link = readTeamLink(raw)
  const teams = isObject(raw) && Array.isArray(raw['teams']) ? raw['teams'] : []
  const whole = teams[0]?.extensions?.stellarOptimizer
  if (!isObject(whole) || !isObject(whole['team'])) return { payload, link }
  const results = packed ? readResults(packed) : undefined
  return {
    payload,
    link,
    own: {
      team: whole['team'],
      tab: whole['tab'] === 'kqm' ? 'kqm' : 'optimize',
      ...(results && { results }),
    },
  }
}

function readResults(packed: string): OwnTeam['results'] {
  const run = decodeTeamLink(packed, RESULTS_LIMITS)
  try {
    const { result, seconds } = unpackKqmRun(
      run as Parameters<typeof unpackKqmRun>[0]
    )
    return isObject(result) && isObject(result['builds'])
      ? { result, seconds: typeof seconds === 'number' ? seconds : 0 }
      : undefined
  } catch {
    return undefined
  }
}
